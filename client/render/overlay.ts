import * as THREE from 'three';
import { FLAG } from '../../game/protocol';
import type { Entity, World } from '../world';
import { BAR_HEIGHT, CHAMPION_LOOKS, UNIT_LOOKS } from './looks';
import { SCALE } from './materials';

/** Top and bottom shades of each health bar. */
const HP = { self: ['#7df06a', '#2f9e2c'], ally: ['#6cc4ff', '#1f6fc0'], enemy: ['#ff7a62', '#b3241b'], neutral: ['#ffcf6b', '#b0741c'] };
const DAMAGE_COLORS = { physical: '#ff9d5c', magic: '#9fb4ff', true: '#ffffff', heal: '#7df06a' };
const FONT = '"Alegreya Sans", sans-serif';
interface FloatingText { text: string; x: number; y: number; z: number; color: string; size: number; age: number; drift: number }

export const barHeight = (e: Entity) => (CHAMPION_LOOKS[e.model] ?? UNIT_LOOKS[e.model])?.bar ?? BAR_HEIGHT[e.model] ?? 2;

/** Health bars, names and numbers on one 2D canvas: far cheaper than a DOM element per unit. */
export class Overlay {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private texts: FloatingText[] = [];
  private point = new THREE.Vector3();
  private ratio = 1;
  /** Health a champion had a moment ago, so lost health lingers before draining. */
  private lag = new Map<number, number>();

  constructor() { this.canvas.className = 'overlay'; this.resize(); addEventListener('resize', this.resize); }
  dispose() { removeEventListener('resize', this.resize); this.canvas.remove(); }
  private resize = () => {
    this.ratio = Math.min(2, devicePixelRatio);
    this.canvas.width = innerWidth * this.ratio; this.canvas.height = innerHeight * this.ratio;
  };

  addNumber(e: Entity, amount: number, type: keyof typeof DAMAGE_COLORS, crit?: boolean) {
    this.addText(`${type === 'heal' ? '+' : ''}${Math.round(amount)}`, e.x, e.y, barHeight(e) * 0.72, crit ? '#ffd23c' : DAMAGE_COLORS[type], crit ? 32 : Math.min(27, 17 + amount / 40));
  }
  addText(text: string, x: number, y: number, z: number, color: string, size = 18) {
    if (this.texts.length < 80) this.texts.push({ text, x: x * SCALE, y: z, z: y * SCALE, color, size, age: 0, drift: (Math.random() - 0.5) * 70 });
  }

  project(camera: THREE.Camera, x: number, y: number, z: number) {
    this.point.set(x, y, z).project(camera);
    return { x: (this.point.x + 1) * 0.5 * innerWidth, y: (1 - this.point.y) * 0.5 * innerHeight, visible: this.point.z < 1 && Math.abs(this.point.x) < 1.1 && Math.abs(this.point.y) < 1.2 };
  }

  draw(world: World, camera: THREE.Camera, dt: number) {
    const { g } = this;
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const units = [...world.entities.values()].filter((e) => !(e.flags & FLAG.dead)).sort((a, b) => Number(a.kind === 'champion') - Number(b.kind === 'champion') || a.y - b.y);
    for (const e of units) {
      if (e.kind !== 'champion' && e.kind !== 'minion' && e.flags & FLAG.invulnerable) continue;
      const p = this.project(camera, e.x * SCALE, barHeight(e), e.y * SCALE);
      if (!p.visible) continue;
      const x = Math.round(p.x), y = Math.round(p.y), shade = e.id === world.you ? HP.self : e.team === 2 ? HP.neutral : e.team === world.team ? HP.ally : HP.enemy;
      if (e.kind === 'champion') this.championBar(e, x, y, shade, dt);
      else this.simpleBar(e, x, y, shade);
    }
    this.drawTexts(camera, dt);
  }

  private fill(x: number, y: number, w: number, h: number, [top, bottom]: string[]) {
    const { g } = this, shade = g.createLinearGradient(0, y, 0, y + h);
    shade.addColorStop(0, top); shade.addColorStop(1, bottom);
    g.fillStyle = shade; g.fillRect(x, y, w, h);
  }

  private simpleBar(e: Entity, x: number, y: number, shade: string[]) {
    const { g } = this, w = e.kind === 'minion' ? 46 : e.kind === 'monster' ? (e.model === 'ogre' ? 150 : 92) : 128, h = e.kind === 'minion' ? 4 : 9, left = x - w / 2;
    g.fillStyle = '#07090b'; g.fillRect(left - 1.5, y - 1.5, w + 3, h + 3);
    if (e.kind !== 'minion') { g.strokeStyle = '#8a7650'; g.lineWidth = 1; g.strokeRect(left - 2.5, y - 2.5, w + 5, h + 5); }
    this.fill(left, y, (w * e.hp) / e.maxHp, h, shade);
  }

  private championBar(e: Entity, cx: number, y: number, shade: string[], dt: number) {
    const { g } = this, w = 106, h = 12, x = cx - w / 2 + 11, total = Math.max(e.maxHp, e.hp + e.shield), hp = (w * e.hp) / total;
    const lag = Math.max(e.hp, (this.lag.get(e.id) ?? e.hp) - dt * e.maxHp * 0.35);
    this.lag.set(e.id, lag);
    // Frame, level plate.
    g.fillStyle = '#07090b'; g.fillRect(x - 25, y - 3, w + 28, h + 10);
    g.strokeStyle = e.team === 0 ? '#5c7f9c' : '#9c5f52'; g.lineWidth = 1; g.strokeRect(x - 25.5, y - 3.5, w + 29, h + 11);
    this.fill(x - 23, y - 1, 20, h + 6, ['#2c3036', '#14171b']);
    g.fillStyle = '#f3e2b8'; g.font = `800 14px ${FONT}`; g.fillText(String(e.level), x - 13, y + 8);
    // Health, recent damage, shield, a notch every hundred.
    g.fillStyle = '#d8d2c2'; g.fillRect(x, y, (w * Math.min(lag, total)) / total, h);
    this.fill(x, y, hp, h, shade);
    if (e.shield) this.fill(x + hp, y, (w * e.shield) / total, h, ['#ffffff', '#b9c0c8']);
    g.fillStyle = 'rgba(4,8,10,.62)';
    for (let v = 100; v < total; v += 100) { const major = v % 1000 === 0; g.fillRect(Math.round(x + (w * v) / total), y, major ? 2 : 1, major ? h : h * 0.55); }
    if (e.maxMana) this.fill(x, y + h + 1.5, (w * e.mana) / e.maxMana, 3.5, ['#7aa8ff', '#2d5bc4']);
    this.outlined(e.name, cx, y - 14, `700 14px ${FONT}`, '#f2eee2');
    const status = e.flags & FLAG.stunned ? 'Stunned' : e.flags & FLAG.rooted ? 'Rooted' : e.flags & FLAG.silenced ? 'Silenced' : e.flags & FLAG.recalling ? 'Recalling' : e.flags & FLAG.slowed ? 'Slowed' : '';
    if (status) this.outlined(status, cx, y - 32, `800 15px ${FONT}`, '#ffd77a');
  }

  private outlined(text: string, x: number, y: number, font: string, color: string) {
    const { g } = this;
    g.font = font; g.lineWidth = 3.5; g.strokeStyle = 'rgba(5,7,9,.9)';
    g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y);
  }

  private drawTexts(camera: THREE.Camera, dt: number) {
    const { g } = this;
    this.texts = this.texts.filter((t) => (t.age += dt) < 0.9);
    for (const t of this.texts) {
      const p = this.project(camera, t.x, t.y, t.z), k = t.age / 0.9;
      g.globalAlpha = Math.min(1, (1 - k) * 2.5);
      this.outlined(t.text, p.x + t.drift * k, p.y - 60 * Math.sin(k * 2) + 30 * k * k, `800 ${t.size * (1 + Math.max(0, 0.14 - k) * 4)}px ${FONT}`, t.color);
    }
    g.globalAlpha = 1;
  }
}
