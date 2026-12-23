import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { AccountError, Accounts } from './accounts';
import { Client } from './client';
import { openDb } from './db';
import { Lobby } from './lobby';
import { RateLimit } from './rateLimit';
import { staticFiles } from './static';

const PORT = Number(process.env.PORT ?? 3000);
const PRODUCTION = process.env.NODE_ENV === 'production';
const COOKIE = 'lmao_session';

const accounts = new Accounts(await openDb());
const lobby = new Lobby(accounts);
const serveStatic = staticFiles(fileURLToPath(new URL('./client', import.meta.url)));
/** Slows down password guessing and mass sign-ups. */
const authAttempts = new RateLimit(20, 10 * 60_000);

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  // Models are unpacked by a small WebAssembly decoder.
  'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'",
};

const sessionToken = (req: IncomingMessage) => /(?:^|;\s*)lmao_session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
const cookie = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${PRODUCTION ? '; Secure' : ''}`;
/** Render sits behind Cloudflare, which overwrites this header; it cannot be forged from outside. */
const addressOf = (req: IncomingMessage) => String((PRODUCTION && req.headers['cf-connecting-ip']) || req.socket.remoteAddress);

/** Browsers always send Origin on cross-site requests, so this blocks other sites from acting as the user. */
function sameOrigin(req: IncomingMessage) {
  const { origin } = req.headers;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function readPath(req: IncomingMessage) {
  try { return decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { return null; }
}

async function readJson(req: IncomingMessage): Promise<any> {
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 4096) throw new AccountError('Request too large.'); }
  try { return JSON.parse(body) ?? {}; } catch { throw new AccountError('Malformed request.'); }
}

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  const reply = (status: number, data: unknown, headers: Record<string, string> = {}) =>
    void res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }).end(JSON.stringify(data));
  if (req.method === 'POST' && !sameOrigin(req)) return reply(403, { error: 'Cross-site request refused.' });

  switch (`${req.method} ${path}`) {
    case 'POST /api/register': case 'POST /api/login': {
      if (!authAttempts.allow(addressOf(req))) return reply(429, { error: 'Too many attempts. Wait a few minutes.' });
      const { name, password } = await readJson(req);
      const user = path === '/api/login' ? await accounts.login(name, password) : await accounts.register(name, password);
      const { token, maxAge } = await accounts.createSession(user.id);
      return reply(200, { user, playing: lobby.isPlaying(user.id) }, { 'set-cookie': cookie(token, maxAge) });
    }
    case 'POST /api/logout':
      await accounts.endSession(sessionToken(req));
      return reply(200, {}, { 'set-cookie': cookie('', 0) });
    case 'GET /api/me': {
      const user = await accounts.userForSession(sessionToken(req));
      return reply(200, { user, playing: !!user && lobby.isPlaying(user.id), online: lobby.online });
    }
    case 'GET /api/history': {
      const user = await accounts.userForSession(sessionToken(req));
      return user ? reply(200, await accounts.history(user.id)) : reply(401, { error: 'Sign in first.' });
    }
    case 'GET /api/leaderboard': return reply(200, await accounts.leaderboard());
    default: return reply(404, { error: 'Not found' });
  }
}

const server = createServer(async (req, res) => {
  try {
    const path = readPath(req);
    if (path === null) return void res.writeHead(400).end('Bad request');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    if (path === '/healthz') { res.end(JSON.stringify({ ok: true, matches: lobby.ticker.count, online: lobby.online, tickMs: Number(lobby.ticker.load.toFixed(3)) })); return; }
    if (path.startsWith('/api/')) return await api(req, res, path);
    serveStatic(req, res, path);
  } catch (error) {
    const known = error instanceof AccountError;
    if (!known) console.error(error);
    if (!res.headersSent) res.writeHead(known ? 400 : 500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: known ? error.message : 'Something went wrong.' }));
  }
});

const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
server.on('upgrade', async (req, socket, head) => {
  socket.on('error', () => socket.destroy());
  const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  if (req.url !== '/ws' || !sameOrigin(req)) return refuse('403 Forbidden');
  const user = await accounts.userForSession(sessionToken(req)).catch(() => null);
  if (!user) return refuse('401 Unauthorized');
  sockets.handleUpgrade(req, socket, head, (ws) => lobby.join(new Client(ws, user)));
});

server.listen(PORT, () => console.log(`LMAO is listening on http://localhost:${PORT}`));
