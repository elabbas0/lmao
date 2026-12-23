/** Writes a Brotli copy next to each large file in dist/client, so the server never spends its small CPU on it. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress } from 'node:zlib';

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.glb']);
const compress = promisify(brotliCompress);
let before = 0, after = 0;
await Promise.all(readdirSync('dist/client', { recursive: true, withFileTypes: true }).map(async (file) => {
  if (!file.isFile() || !COMPRESSIBLE.has(extname(file.name))) return;
  const path = join(file.parentPath, file.name), raw = readFileSync(path), small = await compress(raw);
  // Keep the original when compressing barely helps.
  if (small.length > raw.length * 0.95) return;
  writeFileSync(`${path}.br`, small);
  before += raw.length; after += small.length;
}));
console.log(`compressed ${(before / 1e6).toFixed(1)} MB to ${(after / 1e6).toFixed(1)} MB`);
