import { readdirSync, readFileSync, existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.webmanifest']);
interface Asset { type: string; raw: Buffer; br?: Buffer; gzip?: Buffer; immutable: boolean }

/** Serves the built client from memory, compressed once at startup. */
export function staticFiles(root: string) {
  const assets = new Map<string, Asset>();
  if (existsSync(root)) for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const path = join(file.parentPath, file.name), ext = extname(file.name), raw = readFileSync(path);
    const url = path.slice(root.length).replaceAll('\\', '/');
    const asset: Asset = { type: TYPES[ext] ?? 'application/octet-stream', raw, immutable: url.startsWith('/assets/') };
    if (COMPRESSIBLE.has(ext)) { asset.br = brotliCompressSync(raw); asset.gzip = gzipSync(raw); }
    assets.set(url, asset);
  }
  return (req: IncomingMessage, res: ServerResponse, path: string) => {
    const asset = assets.get(path === '/' ? '/index.html' : path);
    if (!asset) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
    const accepts = String(req.headers['accept-encoding'] ?? '');
    const encoding = asset.br && /\bbr\b/.test(accepts) ? 'br' : asset.gzip && /\bgzip\b/.test(accepts) ? 'gzip' : null;
    const body = encoding ? asset[encoding]! : asset.raw;
    res.writeHead(200, {
      'content-type': asset.type, 'content-length': body.length, vary: 'accept-encoding',
      'cache-control': asset.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(encoding && { 'content-encoding': encoding }),
    }).end(req.method === 'HEAD' ? undefined : body);
  };
}
