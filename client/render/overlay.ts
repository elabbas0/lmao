import * as THREE from 'three';
import { FLAG } from '../../game/protocol';
import type { Entity, World } from '../world';
import { SCALE } from './terrain';

const HEIGHT: Record<string, number> = { champion: 2.5, minion: 1.35, tower: 4.9, beacon: 7.8, monster: 1.7 };
const HP_ALLY = '#4fc3d0', HP_ENEMY = '#e4562f', HP_SELF = '#6fd36b', HP_NEUTRAL = '#d9b25a';
const DAMAGE_COLORS = { physical: '#ffb27a', magic: '#c7b0ff', true: '#ffffff', heal: '#8df29a' };
interface FloatingText { text: string; x: number; y: number; z: number; color: string; size: number; age: number; drift: number }

/** Health bars, names and numbers on one 2D canvas: far cheaper than a DOM element per unit. */
export class Overlay {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private texts: FloatingText[] = [];
  private point = new THREE.Vector3();
  private ratio = 1;

  constructor() { this.canvas.className = 'overlay'; this.resize(); addEventListener('resize', this.resize); }
  dispose() { removeEventListener('resize', this.resize); this.canvas.remove(); }
  private resize = () => {
    this.ratio = Math.min(2, devicePixelRatio);
    this.canvas.width = innerWidth * this.ratio; this.canvas.height = innerHeight * this.ratio;
  };

  addNumber(e: Entity, amount: number, type: keyof typeof DAMAGE_COLORS, crit?: boolean) {
    this.addText(`${type === 'heal' ? '+' : ''}${Math.round(amount)}${crit ? '!' : ''}`, e.x, e.y, HEIGHT[e.kind] * 0.75, DAMAGE_COLORS[type], crit ? 25 : Math.min(23, 14 + amount / 40));
  }
  addText(text: string, x: number, y: number, z: number, color: string, size = 16) {
    if (this.texts.length < 80) this.texts.push({ text, x: x * SCALE, y: z, z: y * SCALE, color, size, age: 0, drift: (Math.random() - 0.5) * 60 });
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
    for (const e of world.entities.values()) {
      if (e.flags & FLAG.dead) continue;
      if (e.kind !== 'champion' && e.kind !== 'minion' && e.flags & FLAG.invulnerable) continue;
      const height = e.model === 'bellwether' ? 3.2 : HEIGHT[e.kind];
      const p = this.project(camera, e.x * SCALE, height, e.y * SCALE);
      if (!p.visible) continue;
      const color = e.id === world.you ? HP_SELF : e.team === 2 ? HP_NEUTRAL : e.team === world.team ? HP_ALLY : HP_ENEMY;
      if (e.kind === 'champion') this.championBar(e, p.x, p.y, color);
      else this.simpleBar(e, p.x, p.y, color);
    }
    this.drawTexts(camera, dt);
  }

  private simpleBar(e: Entity, x: number, y: number, color: string) {
    const { g } = this, big = e.kind !== 'minion', w = big ? 110 : 52, h = big ? 9 : 5;
    if (e.kind === 'minion' && e.hp >= e.maxHp) return;
    g.fillStyle = 'rgba(8,20,26,.85)'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    g.fillStyle = color; g.fillRect(x - w / 2, y, (w * e.hp) / e.maxHp, h);
  }

  private championBar(e: Entity, cx: number, y: number, color: string) {
    const { g } = this, w = 104, h = 11, x = cx - w / 2 + 10, total = Math.max(e.maxHp, e.hp + e.shield);
    g.fillStyle = 'rgba(8,20,26,.9)'; g.fillRect(x - 24, y - 2, w + 26, h + 8);
    g.fillStyle = '#f1e6cf'; g.font = '700 13px "Alegreya Sans"'; g.fillText(String(e.level), x - 12, y + 6);
    const hp = (w * e.hp) / total;
    g.fillStyle = color; g.fillRect(x, y, hp, h);
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x, y, hp, 3);
    if (e.shield) { g.fillStyle = '#efe9da'; g.fillRect(x + hp, y, (w * e.shield) / total, h); }
    g.fillStyle = 'rgba(8,20,26,.6)';
    for (let v = 100; v < total; v += 100) g.fillRect(x + (w * v) / total, y, v % 1000 ? 1 : 2, v % 1000 ? h * 0.55 : h);
    g.fillStyle = '#5b8fe0'; g.fillRect(x, y + h + 1, e.maxMana ? (w * e.mana) / e.maxMana : 0, 3);
    this.outlined(e.name, cx, y - 12, '600 14px "Alegreya Sans"', '#f6eedc');
    const status = e.flags & FLAG.stunned ? 'Stunned' : e.flags & FLAG.rooted ? 'Rooted' : e.flags & FLAG.silenced ? 'Silenced' : e.flags & FLAG.recalling ? 'Recalling' : '';
    if (status) this.outlined(status, cx, y - 28, '700 14px "Alegreya Sans"', '#ffd27a');
  }

  private outlined(text: string, x: number, y: number, font: string, color: string) {
    const { g } = this;
    g.font = font; g.lineWidth = 3; g.strokeStyle = 'rgba(8,20,26,.85)';
    g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y);
  }

  private drawTexts(camera: THREE.Camera, dt: number) {
    const { g } = this;
    this.texts = this.texts.filter((t) => (t.age += dt) < 0.9);
    for (const t of this.texts) {
      const p = this.project(camera, t.x, t.y, t.z), k = t.age / 0.9;
      g.globalAlpha = Math.min(1, (1 - k) * 2.5);
      this.outlined(t.text, p.x + t.drift * k, p.y - 46 * (1 - (1 - k) ** 2), `700 ${t.size * (1 + Math.max(0, 0.15 - k) * 3)}px "Alegreya Sans"`, t.color);
    }
    g.globalAlpha = 1;
  }
}
