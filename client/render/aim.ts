import * as THREE from 'three';
import type { AbilityDef } from '../../game/champions/types';
import { SCALE } from './materials';

const MODES = { ring: 0, line: 1, circle: 2, cone: 3, click: 4 } as const;
/** Ground markings share a shader so they all have the same soft, bright-edged look. */
function marking(mode: keyof typeof MODES, color: number) {
  return new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { uColor: { value: new THREE.Color(color) }, uMode: { value: MODES[mode] }, uSize: { value: new THREE.Vector2(1, 1) }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uColor; uniform float uMode, uT; uniform vec2 uSize; varying vec2 vP;
      void main() {
        float d = length(vP), a = 0.0, px = 1.0 / uSize.x;
        if (uMode < 0.5) a = smoothstep(0.035 * px * 2.0, 0.0, abs(d - 1.0 + 0.04 * px)) * 0.85 + smoothstep(1.0 - 0.6 * px, 1.0, d) * step(d, 1.0) * 0.22;
        else if (uMode < 1.5) {
          vec2 edge = (1.0 - abs(vP)) * uSize; float along = vP.x * 0.5 + 0.5;
          float head = smoothstep(0.0, 0.05, uSize.x * (1.0 - vP.x) - abs(vP.y) * uSize.y * 0.9);
          a = (0.16 + 0.22 * along + smoothstep(0.09, 0.0, edge.y) * 0.65) * smoothstep(0.0, 0.25, along) * head;
        }
        else if (uMode < 2.5) a = (smoothstep(0.07 * px, 0.0, abs(d - 1.0 + 0.05 * px)) * 0.95 + 0.12 + 0.18 * d * d) * step(d, 1.0);
        else if (uMode < 3.5) { float g = abs(atan(vP.y, vP.x)); a = (0.14 + 0.2 * d + smoothstep(0.05, 0.0, abs(g - 0.6) * d) * 0.6 + smoothstep(0.03, 0.0, abs(d - 0.98)) * 0.6) * step(g, 0.62) * step(d, 1.0) * smoothstep(0.05, 0.25, d); }
        else { float g = atan(vP.y, vP.x), r = 1.0 - uT * 0.75, tips = smoothstep(0.4, 0.0, abs(fract(g * 0.63662 + 0.5) - 0.5)); a = (smoothstep(0.1, 0.0, abs(d - r)) * 0.55 + tips * smoothstep(0.35, 0.0, abs(d - r - 0.05))) * (1.0 - uT) * step(d, 1.0); }
        gl_FragColor = vec4(uColor, min(1.0, a));
        #include <colorspace_fragment>
      }`,
  }));
}

/** Everything drawn on the ground for the player's own benefit: range, aim and clicks. */
export class Aim {
  readonly group = new THREE.Group();
  private range = marking('ring', 0x9fd4ff); private line = marking('line', 0x9fd4ff); private circle = marking('circle', 0x9fd4ff); private cone = marking('cone', 0x9fd4ff); private click = marking('click', 0x7dff9a);
  private clickAge = 1;

  constructor() { for (const m of [this.range, this.line, this.circle, this.cone, this.click]) { m.visible = false; m.renderOrder = 3; m.position.y = 0.06; this.group.add(m); } }

  private put(mesh: Aim['range'], x: number, y: number, w: number, h = w, turn = 0) {
    mesh.visible = true;
    mesh.position.set(x * SCALE, 0.06, y * SCALE); mesh.scale.set(w * SCALE, 1, h * SCALE); mesh.rotation.y = turn;
    mesh.material.uniforms.uSize.value.set(w * SCALE, h * SCALE);
  }

  showClick(x: number, y: number, attack: boolean) { this.clickAge = 0; this.put(this.click, x, y, 58); this.click.material.uniforms.uColor.value.set(attack ? 0xff5a3c : 0x7dff9a); }
  showRange(from: { x: number; y: number }, range: number) { this.put(this.range, from.x, from.y, range); }

  showAbility(def: AbilityDef, from: { x: number; y: number }, to: { x: number; y: number }) {
    this.hideAbility();
    const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1, turn = -Math.atan2(dy, dx), { range, size = 60, targeting } = def;
    if (range && range < 3000) this.showRange(from, range);
    if (targeting === 'direction') {
      if (size > 200) this.put(this.cone, from.x, from.y, range, range, turn);
      else { const half = Math.min(range, 3000) / 2; this.put(this.line, from.x + (dx / d) * half, from.y + (dy / d) * half, half, size, turn); }
    }
    if (targeting === 'point' || (targeting === 'self' && def.size)) {
      const reach = targeting === 'self' ? 0 : Math.min(d, range);
      this.put(this.circle, from.x + (dx / d) * reach, from.y + (dy / d) * reach, size);
    }
  }
  hideAbility() { this.range.visible = this.line.visible = this.circle.visible = this.cone.visible = false; }

  update(dt: number) {
    this.clickAge += dt;
    this.click.visible = this.clickAge < 0.4;
    this.click.material.uniforms.uT.value = Math.min(1, this.clickAge / 0.4);
  }
}
