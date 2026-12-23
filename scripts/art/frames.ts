import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import sharp from 'sharp';

/**
 * Renders the interface frames (HUD console, panel borders, buttons, slots) from bevelled 3D metal.
 *   npx tsx scripts/art/frames.ts <sources>
 * Shapes and positions live in `frame-page.js`; `client/style.css` places live content over the console.
 */
const [sources] = process.argv.slice(2), out = 'client/public/ui';
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module" src="/page.js"></script>`;
const server = createServer((req, res) => {
  const url = decodeURIComponent(req.url!);
  try {
    const body = url === '/' ? page : readFileSync(url === '/page.js' ? 'scripts/art/frame-page.js' : url.startsWith('/three/') ? `node_modules${url}` : join(sources, 'metal', url));
    res.setHeader('content-type', url === '/' ? 'text/html' : url.endsWith('.js') ? 'text/javascript' : 'image/jpeg').end(body);
  } catch { res.writeHead(404).end(); }
});
server.listen(0, async () => {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const tab = await browser.newPage();
  tab.on('pageerror', (e: Error) => console.error(e.message));
  await tab.goto(`http://localhost:${(server.address() as AddressInfo).port}/`);
  await tab.waitForFunction(() => 'frames' in window, null, { timeout: 60000 });
  mkdirSync(out, { recursive: true });
  const frames: Record<string, string> = await tab.evaluate(() => (window as any).frames);
  for (const [name, data] of Object.entries(frames)) await sharp(Buffer.from(data.split(',')[1], 'base64')).webp({ quality: 88, alphaQuality: 95 }).toFile(`${out}/${name}.webp`);
  console.log(Object.keys(frames).join(', '));
  await browser.close(); server.close();
});
