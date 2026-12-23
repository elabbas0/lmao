import * as THREE from 'three';
import { MAP } from '../../game/map';
import { MINIONS, STRUCTURES } from '../../game/sim/units';
import type { World } from '../world';
import { SCALE } from './terrain';

const SIGHT: Record<string, number> = { ...Object.fromEntries(Object.entries({ ...MINIONS, ...STRUCTURES }).map(([k, d]) => [k, d.sight])) };
const CHAMPION_SIGHT = 1200, RES = 0.02;

/** Darkens ground our team cannot see. The canvas is tiny; bilinear filtering makes it soft. */
export class Fog {
  readonly canvas = document.createElement('canvas');
  readonly mesh: THREE.Mesh;
  private context: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private nextAt = 0;

  constructor() {
    this.canvas.width = MAP.width * RES; this.canvas.height = MAP.height * RES;
    this.context = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    const w = MAP.width * SCALE, h = MAP.height * SCALE, pad = 30;
    const geometry = new THREE.PlaneGeometry(w + pad * 2, h + pad * 2).rotateX(-Math.PI / 2).translate(w / 2, 0.02, h / 2);
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / w, 1 - position.getZ(i) / h);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = 1;
  }

  update(world: World) {
    if (world.time < this.nextAt) return;
    this.nextAt = world.time + 0.1;
    const g = this.context;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.fillStyle = 'rgba(6,18,26,.56)';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.globalCompositeOperation = 'destination-out';
    for (const e of world.entities.values()) {
      if (e.team !== world.team || e.flags & 1) continue;
      const r = (e.kind === 'champion' ? CHAMPION_SIGHT : SIGHT[e.model] ?? 900) * RES, x = e.x * RES, y = e.y * RES;
      const fade = g.createRadialGradient(x, y, r * 0.75, x, y, r);
      fade.addColorStop(0, '#000'); fade.addColorStop(1, 'transparent');
      g.fillStyle = fade;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    this.texture.needsUpdate = true;
  }
}
