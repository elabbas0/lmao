import * as THREE from 'three';
import type { AbilityDef } from '../../game/champions/types';
import { SCALE } from './terrain';

const flat = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false });

/** Everything drawn on the ground for the player's own benefit: range, aim, clicks and selection rings. */
export class Aim {
  readonly group = new THREE.Group();
  private range = new THREE.Mesh(new THREE.RingGeometry(0.992, 1, 96).rotateX(-Math.PI / 2), flat(0xf4ecd6, 0.6));
  private line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0), flat(0xf4ecd6, 0.22));
  private circle = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), flat(0xf4ecd6, 0.24));
  private cone = new THREE.Mesh(new THREE.CircleGeometry(1, 24, -0.6, 1.2).rotateX(-Math.PI / 2), flat(0xf4ecd6, 0.26));
  private click = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 32).rotateX(-Math.PI / 2), flat(0x9ff0c0, 0.9));
  private hover = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2), flat(0xff5a3c, 0.85));
  private clickAge = 1;

  constructor() {
    for (const m of [this.range, this.line, this.circle, this.cone, this.click, this.hover]) { m.visible = false; m.renderOrder = 3; m.position.y = 0.06; this.group.add(m); }
  }

  showClick(x: number, y: number, attack: boolean) {
    this.clickAge = 0;
    this.click.position.set(x * SCALE, 0.06, y * SCALE);
    this.click.material.color.set(attack ? 0xff5a3c : 0x9ff0c0);
  }

  showHover(at: { x: number; y: number; radius: number } | null, enemy: boolean) {
    this.hover.visible = !!at;
    if (!at) return;
    this.hover.position.set(at.x * SCALE, 0.06, at.y * SCALE);
    this.hover.scale.setScalar(at.radius * SCALE * 1.25);
    this.hover.material.color.set(enemy ? 0xff5a3c : 0x9ff0c0);
  }

  showRange(from: { x: number; y: number }, range: number) {
    this.range.visible = true;
    this.range.position.set(from.x * SCALE, 0.06, from.y * SCALE);
    this.range.scale.setScalar(range * SCALE);
  }

  showAbility(def: AbilityDef, from: { x: number; y: number }, to: { x: number; y: number }) {
    this.hideAbility();
    const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1, angle = -Math.atan2(dy, dx);
    if (def.range && def.range < 3000) this.showRange(from, def.range);
    if (def.targeting === 'direction') {
      const isCone = (def.size ?? 0) > 200;
      const shape = isCone ? this.cone : this.line;
      shape.visible = true;
      shape.position.set(from.x * SCALE, 0.06, from.y * SCALE);
      shape.rotation.y = angle;
      shape.scale.set(Math.min(def.range, 3000) * SCALE, 1, (isCone ? def.range : (def.size ?? 60) * 2) * SCALE);
    }
    if ((def.targeting === 'point' || def.targeting === 'self') && (def.size || def.targeting === 'point')) {
      const reach = def.targeting === 'self' ? 0 : Math.min(d, def.range);
      this.circle.visible = true;
      this.circle.position.set((from.x + (dx / d) * reach) * SCALE, 0.06, (from.y + (dy / d) * reach) * SCALE);
      this.circle.scale.setScalar((def.size ?? 60) * SCALE);
    }
  }
  hideAbility() { this.range.visible = this.line.visible = this.circle.visible = this.cone.visible = false; }

  update(dt: number) {
    this.clickAge += dt;
    const t = this.clickAge / 0.35;
    this.click.visible = t < 1;
    if (t < 1) { this.click.scale.setScalar(0.45 * (1 - t) + 0.08); this.click.material.opacity = 1 - t * 0.5; }
  }
}
