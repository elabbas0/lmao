/**
 * Renders every item and ability icon.
 *   npx tsx scripts/art/icons.ts <folder with sources> [id...]
 * Items are photographed from real 3D models; abilities are lit silhouettes from game-icons.net.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ITEM_LIST } from '../../game/items';

/** Backdrop colours: glow, dark. */
const EMBER = ['#ff8a3c', '#3a0f0a'], BLOOD = ['#ff4a4a', '#30070f'], GOLD = ['#ffd06a', '#3a2408'], ARCANE = ['#8c7bff', '#150f3a'], VOID = ['#d06bff', '#21093a'], FROST = ['#7fdcff', '#08263f'], MOSS = ['#a6e86a', '#12290f'], STEEL = ['#b9c8d8', '#1a222c'];
interface Shot { model: string; glow: string[]; yaw?: number; pitch?: number; /** Clockwise tilt; weapons default to a diagonal. */ roll?: number; zoom?: number; hue?: number; saturate?: number; brightness?: number; drop?: string; /** Moves the subject, as a share of the icon. */ shift?: [number, number]; /** Dyes the subject this colour. */ dye?: string }

const SHOTS: Record<string, Shot> = {
  redVial: { model: 'health-potion-f35ce76c', glow: BLOOD, roll: 0.3, brightness: 1.2 }, blueFlask: { model: 'potion-b-ac91e19b', glow: FROST, roll: 0.2, brightness: 1.5 },
  squireBlade: { model: 'chevalier-sword-b2662f26', glow: STEEL }, squireShield: { model: 'shield-9626b822', glow: STEEL, yaw: -0.4, roll: 0 }, apprenticeRing: { model: 'magic-ring-e21a9ec7', glow: ARCANE, yaw: 0.5, roll: 0.1, pitch: 0.2 },
  dagger: { model: 'dagger-low-poly-01db689d', glow: STEEL }, longsword: { model: 'long-sword-17c5c889', glow: STEEL, zoom: 1.15 }, fightersAxe: { model: 'stylized-axe-2f2a7440', glow: STEEL }, greatsword: { model: 'sword-test-ef52c640', glow: STEEL, roll: 0 },
  luckyRing: { model: 'high-detailed-ring-type-1871cd11', glow: GOLD, yaw: 0.45, roll: 0.15, pitch: 0.2 }, tome: { model: 'old-book-73db3178', glow: ARCANE, yaw: 0.5, roll: 0.15 }, wand: { model: 'wizards-staff-5f68edbd', glow: ARCANE, roll: 3.86, zoom: 2.6, shift: [-0.4, 0.36] }, greatStaff: { model: 'stylized-wood-staff-be964c8b', glow: MOSS, zoom: 1.25 },
  azureShard: { model: 'crystal-5d4a5bbd', glow: FROST, roll: 0, brightness: 1.5 }, crimsonShard: { model: 'stylized-crystal-700b552e', glow: BLOOD, roll: 0.3 }, jerkin: { model: 'leather-armor-0693e6cb', glow: GOLD, yaw: 0.3, roll: 0, zoom: 1.7 },
  wardedCloak: { model: 'the-king-3ddecember-day5-a94271ec', glow: ARCANE, yaw: 0.6, roll: 0, zoom: 1.5, hue: 220, shift: [0, -0.12] }, mossPhial: { model: 'stylized-potion-78d411a5', glow: MOSS, roll: 0.2, hue: 60 }, boots: { model: 'kirza-boots-fac9f274', glow: GOLD, yaw: 0.7, roll: 0, brightness: 1.5, dye: '#b98a5a' },
  thirstingKris: { model: 'dagger-e084e701', glow: BLOOD, brightness: 1.5 }, raidersHatchet: { model: 'common-vikinglike-axe-ccc09c5d', glow: EMBER, brightness: 1.3 }, duelistsKnife: { model: 'fantasy-sword-9e393e02', glow: GOLD }, boneSpike: { model: 'bonesword-d9790fe5', glow: BLOOD },
  huntersBow: { model: 'bow-and-arrow-rigged-free-download-75978e5d', glow: MOSS }, runedCodex: { model: 'book-f593ec0e', glow: FROST, yaw: 0.5, roll: 0.1 }, emeraldBand: { model: 'decorated-ring-b2a6277f', glow: MOSS, yaw: 0.2, roll: 0.2, pitch: 0.5, hue: 110 }, fleshbound: { model: 'evil-book-a05beddd', glow: BLOOD, yaw: 0.4, roll: 0, pitch: 0.4 },
  voidCluster: { model: 'crystal-bundle-e61b1eaa', glow: VOID, roll: 0, drop: 'pPlane' }, wingedHelm: { model: 'knight-s-helm-bdde181a', glow: GOLD, yaw: -0.6, roll: 0 }, chainCuirass: { model: 'armor-6a7bec36', glow: GOLD, yaw: 0.2, roll: 0 }, spiritHelm: { model: 'barbuta-helmet-69c05f5b', glow: FROST, yaw: -0.4, roll: 0 },
  giantHeart: { model: 'blue-crystals-2a7c720e', glow: BLOOD, roll: 0, hue: 140 }, frostShield: { model: 'viking-shield-65eb7bec', glow: FROST, yaw: -0.4, roll: 0, hue: 190 }, kindlestone: { model: 'glowing-crystals-cb97c1da', glow: FROST, roll: 0, zoom: 1.1 },
  swiftBoots: { model: 'kirza-boots-fac9f274', glow: BLOOD, yaw: 0.7, roll: 0, brightness: 1.5, dye: '#e0503a' }, mageBoots: { model: 'kirza-boots-fac9f274', glow: VOID, yaw: 0.7, roll: 0, brightness: 1.5, dye: '#a35cff' }, platedBoots: { model: 'kirza-boots-fac9f274', glow: STEEL, yaw: 0.7, roll: 0, brightness: 1.9, saturate: 0.2 }, wardedBoots: { model: 'kirza-boots-fac9f274', glow: FROST, yaw: 0.7, roll: 0, brightness: 1.5, dye: '#3fb8e0' }, lucidBoots: { model: 'kirza-boots-fac9f274', glow: MOSS, yaw: 0.7, roll: 0, brightness: 1.5, dye: '#7fd05a' },
  worldsplitter: { model: 'great-sword-of-frozen-night-f12a0a05', glow: FROST, roll: 0 }, crimsonThirst: { model: 'sword-7e9f1130', glow: BLOOD, zoom: 1.5 }, galewind: { model: 'crossbow-29266724', glow: FROST, zoom: 1.1 }, kingsbane: { model: 'magic-sword-3f52be67', glow: GOLD }, ravager: { model: 'hand-painted-war-axe-d265fe8e', glow: BLOOD, zoom: 1.2 },
  nightedge: { model: 'ancient-sword-of-the-abyssal-queen-61983db0', glow: VOID }, emberhammer: { model: 'lava-hammer-2c232b05', glow: EMBER, zoom: 1.2 },
  archcrown: { model: 'golden-crown-5689a952', glow: GOLD, roll: 0, pitch: 0.25 }, tempestTome: { model: 'magic-book-of-eden-5115ffc6', glow: FROST, yaw: 0.6, roll: 0, pitch: 0.55 }, voidstaff: { model: 'wizards-staff-5f68edbd', glow: VOID, roll: 3.86, zoom: 2.6, hue: 80, saturate: 1.6, shift: [-0.4, 0.36] }, cinderGrimoire: { model: 'evil-book-a05beddd', glow: EMBER, yaw: 0.9, roll: 0, pitch: 0.5, hue: 25, saturate: 1.5 },
  frostglass: { model: 'stylized-crystal-0a0c75da', glow: FROST, roll: 0, hue: 250 }, wraithblade: { model: 'cool-sword-0197e8d3', glow: MOSS, roll: 0 }, hornOfDawn: { model: 'viking-horn-01f6a98d', glow: GOLD, roll: 0.2 },
  thornwall: { model: 'viking-shield-65eb7bec', glow: MOSS, yaw: 0.45, roll: 0, hue: 90, brightness: 0.95 }, aegis: { model: 'gold-armor-718e5680', glow: GOLD, yaw: 0.3, roll: 0 }, mountainHeart: { model: 'stylized-crystal-0a0c75da', glow: EMBER, roll: 0 }, emberhelm: { model: 'roman-helmet-fe4dc3a4', glow: EMBER, yaw: 0.5, roll: 0 },
  spiritCrown: { model: 'iron-fantasy-crown-fe2d3ec3', glow: FROST, yaw: 0.5, roll: 0, brightness: 1.8 }, wintersGrip: { model: 'iron-glove-a5bc047b', glow: FROST, roll: 0.5 },
};

/** Ability id -> [silhouette, colour, second colour]. */
const GLYPHS: Record<string, [string, string, string]> = {
  'odrun.p': ['lorc/shoulder-scales', '#8fc7ff', '#1b3f78'], 'odrun.0': ['lorc/hammer-drop', '#ffcf7a', '#6b3a12'], 'odrun.1': ['lorc/rune-stone', '#8fd4ff', '#123f7a'], 'odrun.2': ['lorc/bull-horns', '#ff9a5c', '#6e1e14'], 'odrun.3': ['lorc/earth-crack', '#ffb84d', '#5e2408'],
  'sefa.p': ['lorc/cracked-glass', '#d9b8ff', '#3c1c78'], 'sefa.0': ['lorc/shard-sword', '#c79bff', '#3a1a8c'], 'sefa.1': ['lorc/eruption', '#ff9358', '#6e1732'], 'sefa.2': ['lorc/mirror-mirror', '#a8d8ff', '#33308a'], 'sefa.3': ['lorc/crystal-growth', '#f0a8ff', '#4d1480'],
  'wick.p': ['lorc/fire-bomb', '#ffb650', '#6e2408'], 'wick.0': ['lorc/flaming-arrow', '#ffa23d', '#7a1c0a'], 'wick.1': ['lorc/fire-bottle', '#c9a2ff', '#35204f'], 'wick.2': ['lorc/sprint', '#b9f07a', '#1e5230'], 'wick.3': ['lorc/hawk-emblem', '#ffd45c', '#8c2208'],
  'nerrin.p': ['lorc/bleeding-eye', '#ff5a72', '#4d0a26'], 'nerrin.0': ['lorc/diving-dagger', '#c08aff', '#2c0f5e'], 'nerrin.1': ['lorc/spinning-blades', '#b27aff', '#36125e'], 'nerrin.2': ['lorc/barbed-arrow', '#d86bff', '#3f0e5c'], 'nerrin.3': ['lorc/grasping-claws', '#ff4a6a', '#360a2e'],
  'iola.p': ['lorc/vine-leaf', '#b8f06a', '#1d5220'], 'iola.0': ['lorc/spiral-bloom', '#ffb8e0', '#6e2458'], 'iola.1': ['lorc/spotted-mushroom', '#7ff0c8', '#0f4a4a'], 'iola.2': ['lorc/leaf-swirl', '#d8f27a', '#2c6420'], 'iola.3': ['delapouite/tree-roots', '#e8c06a', '#3f4a12'],
  tech0: ['lorc/teleport', '#ffe08a', '#7a5a0c'], tech1: ['delapouite/healing', '#8affa8', '#0f5a34'],
};
/** Flat interface glyphs, inlined into the client. */
const INTERFACE: Record<string, string> = {
  gold: 'lorc/crown-coin', gear: 'lorc/cog', attack: 'lorc/broadsword', power: 'lorc/magic-swirl', armor: 'lorc/breastplate', ward: 'lorc/bolt-shield', attackSpeed: 'lorc/quick-slash', haste: 'lorc/hourglass', crit: 'lorc/crosshair-arrow', speed: 'lorc/walking-boot', shop: 'delapouite/shop', kills: 'lorc/crossed-swords', minions: 'lorc/minions', tower: 'delapouite/tower-flag', recall: 'lorc/magic-portal', trophy: 'lorc/trophy', skull: 'sbed/death-skull', person: 'delapouite/person', health: 'delapouite/health-capsule', mana: 'lorc/crystal-shine', pierce: 'lorc/broken-shield', lifesteal: 'skoll/blood', search: 'lorc/magnifying-glass',
};

const [sources, ...only] = process.argv.slice(2), OUT = 'client/public/icons', wanted = (id: string) => !only.length || only.includes(id);
for (const i of ITEM_LIST) if (!SHOTS[i.id]) throw new Error(`No icon recipe for item ${i.id}`);
mkdirSync(`${OUT}/items`, { recursive: true }); mkdirSync(`${OUT}/abilities`, { recursive: true });
const path = (name: string) => { const all = [...readFileSync(join(sources, 'game-icons', `${name}.svg`), 'utf8').matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]); return all.length > 1 ? all.slice(1).join('') : all[0]; };
writeFileSync('client/ui/glyphs.ts', `/** Interface glyphs from game-icons.net (CC BY 3.0, see CREDITS.md). Generated by scripts/art/icons.ts. */\nexport const GLYPHS: Record<string, string> = {\n${Object.entries(INTERFACE).map(([k, v]) => `  ${k}: '${path(v)}',`).join('\n')}\n};\n`);

const work = {
  shots: ITEM_LIST.filter((i) => wanted(i.id)).map((i) => ({ id: i.id, frame: i.tier, ...SHOTS[i.id] })),
  glyphs: Object.entries(GLYPHS).filter(([id]) => wanted(id)).map(([id, [name, light, dark]]) => ({ id, d: path(name), light, dark })),
};
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module" src="/page.js"></script>`;
const types: Record<string, string> = { js: 'text/javascript', html: 'text/html' };
const server = createServer((req, res) => {
  const url = decodeURIComponent(req.url!);
  try {
    const body = url === '/' ? page : url === '/work' ? JSON.stringify(work) : readFileSync(url === '/page.js' ? 'scripts/art/icon-page.js' : url.startsWith('/three/') ? `node_modules${url}` : join(sources, 'models', url));
    res.writeHead(200, { 'content-type': url === '/' ? types.html : types[url.split('.').pop()!] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, async () => {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const tab = await browser.newPage();
  tab.on('pageerror', (e: Error) => console.error(e.message)); tab.on('console', (m: any) => m.type() === 'error' && console.error(m.text()));
  await tab.exposeFunction('save', (file: string, data: string) => writeFileSync(`${OUT}/${file}.webp`, Buffer.from(data.split(',')[1], 'base64')));
  await tab.goto(`http://localhost:${(server.address() as any).port}/`);
  await tab.waitForFunction(() => document.title === 'done', undefined, { timeout: 110000 });
  await browser.close(); server.close();
  console.log(`${work.shots.length} item icons, ${work.glyphs.length} ability icons`);
});
