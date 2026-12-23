import { landDistance, MAP, REEDS } from '../../game/map';
import type { World } from '../world';
import { h } from './dom';

/** Painted map colours: dark forest, pale road, blue river, mossy jungle floor. */
function shade(x: number, y: number, d: number, lane: boolean) {
  const grain = Math.sin(x * 0.031 + Math.sin(y * 0.047) * 3) * 6 + Math.sin(x * 0.13 + y * 0.17) * 5, river = Math.abs(x - 5000 - Math.sin(y / 420) * 55) < 175;
  const base = Math.min(Math.hypot(Math.min(x, MAP.width - x) - 1000, y - MAP.laneY), 9999) < 640;
  const [r, g, b] = river ? [42, 108, 128] : d < 0 ? (d > -60 ? [62, 60, 54] : [30, 44, 32]) : base ? [138, 134, 128] : lane ? [148, 134, 106] : [98, 112, 62];
  return [r + grain, g + grain, b + grain * 0.7, 255];
}

const COLORS = ['#4db4ff', '#ff5140', '#e6be5a'];

export class Minimap {
  readonly canvas = h('canvas', { width: 480, height: 212, class: 'minimap' });
  onPoint: (x: number, y: number, button: number, ping: boolean) => void = () => {};
  private g = this.canvas.getContext('2d')!;
  private background = document.createElement('canvas');
  private pings: { x: number; y: number; at: number }[] = [];

  constructor(private fog: HTMLCanvasElement, private portraits: Record<string, HTMLImageElement>) {
    this.paintBackground();
    const point = (e: PointerEvent, held: boolean) => {
      const r = this.canvas.getBoundingClientRect();
      if (held) this.onPoint(((e.clientX - r.left) / r.width) * MAP.width, ((e.clientY - r.top) / r.height) * MAP.height, e.buttons & 2 ? 2 : 0, e.altKey);
    };
    this.canvas.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.canvas.setPointerCapture(e.pointerId); point(e, true); });
    this.canvas.addEventListener('pointermove', (e) => { if (!e.altKey) point(e, e.buttons > 0); });
  }

  ping(x: number, y: number, at: number) { this.pings.push({ x, y, at }); }

  private paintBackground() {
    const { width: w, height } = this.canvas, g = this.background.getContext('2d')!;
    this.background.width = w; this.background.height = height;
    const image = g.createImageData(w, height);
    for (let y = 0; y < height; y++) for (let x = 0; x < w; x++) {
      const p = { x: ((x + 0.5) / w) * MAP.width, y: ((y + 0.5) / height) * MAP.height }, d = landDistance(p);
      const lane = Math.abs(p.y - MAP.laneY) < 260 && p.x > 1000 && p.x < 9000;
      image.data.set(shade(p.x, p.y, d, lane), (y * w + x) * 4);
    }
    g.putImageData(image, 0, 0);
    g.fillStyle = '#3c5a2a';
    for (const r of REEDS) g.fillRect((r.x / MAP.width) * w, (r.y / MAP.height) * height, (r.w / MAP.width) * w, (r.h / MAP.height) * height);
  }

  draw(world: World, view: { x: number; y: number }[]) {
    const { g, canvas: { width: w, height } } = this, sx = w / MAP.width, sy = height / MAP.height;
    g.drawImage(this.background, 0, 0);
    g.globalAlpha = 0.38; g.drawImage(this.fog, 0, 0, w, height); g.globalAlpha = 1;
    for (const e of [...world.entities.values()].sort((a, b) => Number(a.kind === 'champion') - Number(b.kind === 'champion'))) {
      if (e.flags & 1) continue;
      const x = e.x * sx, y = e.y * sy, color = COLORS[e.team];
      g.fillStyle = color; g.strokeStyle = '#0a1a20'; g.lineWidth = 2;
      if (e.kind === 'champion') {
        const face = this.portraits[e.model], r = 13;
        g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.clip();
        if (face?.complete) g.drawImage(face, x - r, y - r, r * 2, r * 2);
        g.restore();
        g.lineWidth = 3; g.strokeStyle = e.id === world.you ? '#fff' : color; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
      } else if (e.kind === 'tower' || e.kind === 'beacon') { const s = e.kind === 'beacon' ? 11 : 7; g.beginPath(); if (e.kind === 'beacon') { g.moveTo(x, y - s * 1.3); g.lineTo(x + s, y); g.lineTo(x, y + s * 1.3); g.lineTo(x - s, y); } else { g.moveTo(x - s, y + s); g.lineTo(x - s * 0.7, y - s * 0.4); g.lineTo(x - s, y - s * 1.3); g.lineTo(x + s, y - s * 1.3); g.lineTo(x + s * 0.7, y - s * 0.4); g.lineTo(x + s, y + s); } g.closePath(); g.fill(); g.stroke(); }
      else { g.beginPath(); g.arc(x, y, e.kind === 'monster' ? 6 : 3.5, 0, 7); g.fill(); }
    }
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2;
    g.beginPath(); view.forEach((p, i) => (i ? g.lineTo(p.x * sx, p.y * sy) : g.moveTo(p.x * sx, p.y * sy))); g.closePath(); g.stroke();
    this.pings = this.pings.filter((p) => world.time - p.at < 2.5);
    for (const p of this.pings) { const k = ((world.time - p.at) * 1.5) % 1; g.globalAlpha = 1 - k; g.strokeStyle = '#ffe08a'; g.lineWidth = 4; g.beginPath(); g.arc(p.x * sx, p.y * sy, 5 + k * 26, 0, 7); g.stroke(); }
    g.globalAlpha = 1;
  }
}
