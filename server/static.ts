import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};
interface Asset { type: string; raw: Buffer; br?: Buffer; immutable: boolean; etag: string }

/** Serves the built client from memory. The build leaves a compressed `.br` next to files worth compressing. */
export function staticFiles(root: string) {
  const assets = new Map<string, Asset>();
  if (existsSync(root)) for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || file.name.endsWith('.br')) continue;
    const path = join(file.parentPath, file.name), ext = extname(file.name), raw = readFileSync(path);
    const url = path.slice(root.length).replaceAll('\\', '/');
    assets.set(url, { type: TYPES[ext] ?? 'application/octet-stream', raw, br: existsSync(`${path}.br`) ? readFileSync(`${path}.br`) : undefined, immutable: url.startsWith('/assets/'), etag: `"${createHash('sha1').update(raw).digest('base64url')}"` });
  }
  return (req: IncomingMessage, res: ServerResponse, path: string) => {
    const asset = assets.get(path === '/' ? '/index.html' : path);
    if (!asset) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
    // Models and icons keep their names between releases, so browsers ask whether their copy is still good.
    if (req.headers['if-none-match'] === asset.etag) { res.writeHead(304, { etag: asset.etag }).end(); return; }
    const small = asset.br && /\bbr\b/.test(String(req.headers['accept-encoding'] ?? '')) ? asset.br : null, body = small ?? asset.raw;
    res.writeHead(200, {
      'content-type': asset.type, 'content-length': body.length, vary: 'accept-encoding', etag: asset.etag,
      'cache-control': asset.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(small && { 'content-encoding': 'br' }),
    }).end(req.method === 'HEAD' ? undefined : body);
  };
}
