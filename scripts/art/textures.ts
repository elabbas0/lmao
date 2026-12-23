import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

/** Ground layers: photo scans turned into brush strokes so they sit with the painted models. */
const LAYERS: Record<string, { source: string; strokes: number; saturation: number; brightness: number; normal?: boolean }> = {
  grass: { source: 'rocky_terrain_02', strokes: 5, saturation: 0.95, brightness: 1.35 },
  dirt: { source: 'brown_mud_leaves_01', strokes: 5, saturation: 0.85, brightness: 1.15 },
  cobble: { source: 'cobblestone_floor_04', strokes: 4, saturation: 0.9, brightness: 1, normal: true },
  slabs: { source: 'stone_pathway', strokes: 4, saturation: 0.75, brightness: 1.15, normal: true },
  cliff: { source: 'aerial_rocks_02', strokes: 5, saturation: 0.7, brightness: 1.05, normal: true },
};
const SIZE = 512, OUT = 'client/public/textures';

export async function buildTextures(sources: string) {
  mkdirSync(OUT, { recursive: true });
  for (const [name, layer] of Object.entries(LAYERS)) {
    const file = (kind: string) => join(sources, 'textures', `${layer.source}_${kind}.jpg`);
    const { data } = await sharp(file('diff')).resize(SIZE, SIZE).modulate({ saturation: layer.saturation, brightness: layer.brightness }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    await sharp(paint(data, layer.strokes), { raw: { width: SIZE, height: SIZE, channels: 3 } }).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`);
    if (layer.normal) await sharp(file('nor_gl')).resize(SIZE, SIZE).blur(0.8).webp({ quality: 80 }).toFile(`${OUT}/${name}-normal.webp`);
    console.log('texture', name);
  }
}

/** Kuwahara filter: each pixel takes the mean of its calmest neighbouring quadrant. Wraps at the edges. */
function paint(source: Buffer, r: number) {
  const out = Buffer.alloc(source.length), n = SIZE, wrap = (v: number) => (v + n) % n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let best = Infinity, colour = [0, 0, 0];
    for (const [qx, qy] of [[-r, -r], [0, -r], [-r, 0], [0, 0]]) {
      let red = 0, green = 0, blue = 0, light = 0, square = 0, count = 0;
      for (let j = 0; j <= r; j++) for (let i = 0; i <= r; i++) {
        const k = (wrap(y + qy + j) * n + wrap(x + qx + i)) * 3, a = source[k], b = source[k + 1], c = source[k + 2], l = a * 0.3 + b * 0.6 + c * 0.1;
        red += a; green += b; blue += c; light += l; square += l * l; count++;
      }
      const spread = square / count - (light / count) ** 2;
      if (spread < best) { best = spread; colour = [red / count, green / count, blue / count]; }
    }
    out.set(colour.map(Math.round), (y * n + x) * 3);
  }
  return out;
}
