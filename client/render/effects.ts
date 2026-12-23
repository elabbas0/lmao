import * as THREE from 'three';
import type { FxKind, GameEvent, MissileLook } from '../../game/protocol';
import type { Missile, World } from '../world';
import { ball, box, cone, createFactory, glow, hoop, tube, type Shape } from './models/kit';
import { SCALE } from './terrain';

const MAX_PARTICLES = 1400;

/** All particles in one draw call. */
class Particles {
  readonly points: THREE.Points;
  private position = new Float32Array(MAX_PARTICLES * 3);
  private color = new Float32Array(MAX_PARTICLES * 4);
  private size = new Float32Array(MAX_PARTICLES);
  private velocity = new Float32Array(MAX_PARTICLES * 3);
  private life = new Float32Array(MAX_PARTICLES);
  private span = new Float32Array(MAX_PARTICLES).fill(1);
  private gravity = new Float32Array(MAX_PARTICLES);
  private cursor = 0;
  private tint = new THREE.Color();

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.color, 4));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aColor; attribute float aSize; varying vec4 vColor;
        void main() { vColor = aColor; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * 900.0 / -p.z; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec4 vColor; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(vColor.rgb, vColor.a * a * a); }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, size: number, life: number, gravity = 0) {
    const i = this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    this.position.set([x, y, z], i * 3); this.velocity.set([vx, vy, vz], i * 3);
    this.tint.set(color); this.color.set([this.tint.r, this.tint.g, this.tint.b, 1], i * 4);
    this.size[i] = size; this.life[i] = this.span[i] = life; this.gravity[i] = gravity;
  }

  burst(x: number, y: number, z: number, color: number, count: number, speed: number, size = 0.22, life = 0.5, gravity = 5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283, s = speed * (0.3 + Math.random() * 0.7);
      this.spawn(x, y, z, Math.cos(a) * s, Math.random() * speed * 0.9, Math.sin(a) * s, color, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), gravity);
    }
  }

  update(dt: number) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.velocity[i * 3 + 1] -= this.gravity[i] * dt;
      for (let k = 0; k < 3; k++) this.position[i * 3 + k] += this.velocity[i * 3 + k] * dt;
      this.color[i * 4 + 3] = Math.max(0, this.life[i] / this.span[i]);
    }
    for (const name of ['position', 'aColor', 'aSize']) this.points.geometry.attributes[name].needsUpdate = true;
  }
}

/** Flat shapes drawn on the ground by one shader. `mode` picks the shape. */
const DECAL_MODES: Partial<Record<FxKind, number>> = { ring: 0, zone: 1, warn: 2, cone: 3, blast: 4, slash: 5, blink: 0, heal: 0 };
const decalMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide,
  uniforms: { uColor: { value: new THREE.Color() }, uT: { value: 0 }, uMode: { value: 0 }, uAge: { value: 0 } },
  vertexShader: `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 uColor; uniform float uT, uMode, uAge; varying vec2 vP;
    float line(float d, float at, float w) { return smoothstep(w, 0.0, abs(d - at)); }
    void main() {
      float d = length(vP), a = 0.0, angle = atan(vP.y, vP.x); vec3 c = uColor;
      if (d > 1.0) discard;
      if (uMode < 0.5) { float r = 1.0 - pow(1.0 - uT, 3.0); a = (line(d, r * 0.95, 0.12) + 0.35 * smoothstep(r, r - 0.5, d) * step(d, r)) * (1.0 - uT); }
      else if (uMode < 1.5) {
        float swirl = 0.5 + 0.5 * sin(angle * 7.0 + d * 14.0 - uAge * 3.0);
        a = (line(d, 0.96, 0.05) * 0.9 + 0.24 + 0.16 * swirl) * smoothstep(0.0, 0.08, uT) * smoothstep(1.0, 0.9, uT);
      }
      else if (uMode < 2.5) { a = line(d, 0.97, 0.04) + 0.16 + 0.3 * step(d, uT); }
      else if (uMode < 3.5) { float r = min(1.0, uT * 2.5); a = step(abs(angle), 0.6) * step(d, r) * (0.35 + 0.65 * smoothstep(r - 0.35, r, d)) * (1.0 - uT); }
      else if (uMode < 4.5) { a = (0.75 * smoothstep(1.0, 0.2, d) + line(d, min(0.96, 0.4 + uT * 1.6), 0.12)) * pow(1.0 - uT, 1.5); c = mix(c, vec3(1.0), 0.45 * (1.0 - uT)); }
      else { float sweep = uT * 5.0 - 2.5; a = line(d, 0.75, 0.24) * smoothstep(1.4, 0.0, abs(angle - sweep)) * (1.0 - uT); c = mix(c, vec3(1.0), 0.4); }
      gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
      #include <colorspace_fragment>
    }`,
});
const decalGeometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
interface Decal { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; age: number; duration: number }

/** Missile bodies fly along +z. */
const LOOKS: Record<MissileLook, (color: number) => Shape[]> = {
  bolt: (c) => glow({ ...ball(0.13, c, undefined, [0.8, 0.8, 1.9]) }, ball(0.07, 0xffffff, [0, 0, 0.08])),
  shard: (c) => [...glow(box(0.5, 0.05, 0.75, c, undefined, [0, Math.PI / 4, 0.3])), ...glow(box(0.24, 0.07, 0.4, 0xffffff, undefined, [0, Math.PI / 4, 0.3]))],
  spear: (c) => [tube(0.035, 0.035, 1.3, 0x6e4a2e, [0, 0, -0.3], [Math.PI / 2, 0, 0]), ...glow(cone(0.11, 0.5, c, [0, 0, 0.55], [Math.PI / 2, 0, 0], 4))],
  flare: (c) => glow({ ...ball(0.22, c, undefined, [0.7, 0.7, 2.6]) }, ball(0.14, 0xfff3d0, [0, 0, 0.25])),
  rocket: (c) => [tube(0.17, 0.17, 0.8, 0xb5482f, undefined, [Math.PI / 2, 0, 0]), cone(0.19, 0.35, 0xd9a441, [0, 0, 0.55], [Math.PI / 2, 0, 0]), box(0.6, 0.04, 0.25, 0xece2cb, [0, 0, -0.35]), box(0.04, 0.6, 0.25, 0xece2cb, [0, 0, -0.35]), ...glow(ball(0.2, c, [0, 0, -0.5]))],
  wave: (c) => [
    ...[-3, -2, -1, 0, 1, 2, 3].map((i) => ball(0.42, i % 2 ? c : 0x3fa3ba, [i * 0.52, 0.1, -Math.abs(i) * 0.16], [1, 1.5 - Math.abs(i) * 0.15, 0.9])),
    ...glow(...[-3, -2, -1, 0, 1, 2, 3].map((i) => ball(0.17, 0xe8fbf6, [i * 0.52, 0.65 - Math.abs(i) * 0.08, 0.22 - Math.abs(i) * 0.16], [1.5, 0.6, 1]))),
  ],
  stone: (c) => glow(ball(0.24, c), ball(0.14, 0xffffff)),
  note: (c) => glow(hoop(0.42, 0.07, c), hoop(0.24, 0.04, 0xffffff)),
};
const missileFactories = new Map<string, ReturnType<typeof createFactory>>();
function missileModel(look: MissileLook, color: number) {
  const key = look + color;
  let factory = missileFactories.get(key);
  if (!factory) missileFactories.set(key, factory = createFactory({ body: { pivot: [0, 0, 0], shapes: LOOKS[look](color) } }));
  return factory().root;
}

export class Effects {
  readonly group = new THREE.Group();
  readonly particles = new Particles();
  private decals: Decal[] = [];
  private spare: Decal['mesh'][] = [];
  private missiles = new Map<number, THREE.Object3D>();

  constructor() { this.group.add(this.particles.points); }

  handle(event: GameEvent, world: World) {
    if (event.k === 'fx') this.play(event);
    if (event.k === 'missileEnd') {
      const m = world.missiles.get(event.id);
      if (m) this.particles.burst(m.x * SCALE, 0.8, m.y * SCALE, m.color, m.look === 'bolt' ? 5 : 12, m.look === 'bolt' ? 1.6 : 3, 0.2, 0.35);
    }
    if (event.k === 'levelUp') {
      const e = world.entities.get(event.id);
      if (!e) return;
      this.decal('ring', e.x, e.y, 130, 0.7, 0xffe08a);
      for (let i = 0; i < 24; i++) { const a = i * 0.262; this.particles.spawn(e.x * SCALE + Math.cos(a) * 0.7, 0.1, e.y * SCALE + Math.sin(a) * 0.7, 0, 2.6 + Math.random(), 0, 0xffe08a, 0.24, 0.8); }
    }
  }

  private play({ fx, x, y, r, dur, color, dx = 1, dy = 0 }: Extract<GameEvent, { k: 'fx' }>) {
    if (DECAL_MODES[fx] !== undefined) this.decal(fx, x, y, r, dur, color, Math.atan2(dy, dx));
    const wx = x * SCALE, wz = y * SCALE, wr = r * SCALE;
    if (fx === 'blast' || fx === 'burst') this.particles.burst(wx, 0.4, wz, color, Math.min(40, 10 + r * 0.1), 1.5 + wr * 1.3, 0.3, 0.6);
    if (fx === 'blink') this.particles.burst(wx, 0.9, wz, color, 18, 2.4, 0.22, 0.45, 0);
    if (fx === 'heal') for (let i = 0; i < 14; i++) this.particles.spawn(wx + (Math.random() - 0.5) * wr * 1.6, Math.random() * 0.6, wz + (Math.random() - 0.5) * wr * 1.6, 0, 1.4 + Math.random(), 0, color, 0.24, 0.8);
    if (fx === 'cone') for (let i = 0; i < 22; i++) {
      const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.2, s = 4 + Math.random() * 7;
      this.particles.spawn(wx, 0.2, wz, Math.cos(a) * s, 1 + Math.random() * 2.5, Math.sin(a) * s, color, 0.26, 0.45, 7);
    }
  }

  private decal(fx: FxKind, x: number, y: number, r: number, duration: number, color: number, angle = 0) {
    const mesh = this.spare.pop() ?? new THREE.Mesh(decalGeometry, decalMaterial.clone());
    mesh.position.set(x * SCALE, 0.05 + this.decals.length * 0.001, y * SCALE);
    mesh.rotation.y = -angle;
    mesh.scale.set(r * SCALE, 1, r * SCALE);
    mesh.renderOrder = 2;
    mesh.material.uniforms.uColor.value.set(color);
    mesh.material.uniforms.uMode.value = DECAL_MODES[fx]!;
    this.group.add(mesh);
    this.decals.push({ mesh, age: 0, duration });
  }

  update(world: World, dt: number) {
    this.decals = this.decals.filter((d) => {
      d.age += dt;
      if (d.age >= d.duration) { this.group.remove(d.mesh); this.spare.push(d.mesh); return false; }
      d.mesh.material.uniforms.uT.value = d.age / d.duration;
      d.mesh.material.uniforms.uAge.value = d.age;
      return true;
    });
    this.updateMissiles(world);
    this.particles.update(dt);
  }

  private updateMissiles(world: World) {
    for (const [id, model] of this.missiles) if (!world.missiles.has(id)) { this.group.remove(model); this.missiles.delete(id); }
    for (const m of world.missiles.values()) {
      let model = this.missiles.get(m.id);
      if (!model) { this.missiles.set(m.id, model = missileModel(m.look, m.color)); this.group.add(model); }
      const target = m.target !== undefined ? world.entities.get(m.target) : undefined;
      const rise = target?.kind === 'tower' || target?.kind === 'beacon' ? 1.6 : 0.95;
      model.position.set(m.x * SCALE, m.look === 'wave' ? 0.35 : m.look === 'stone' ? Math.max(rise, 3.2 - m.age * 5) : rise, m.y * SCALE);
      model.rotation.y = Math.PI / 2 - Math.atan2(m.dy ?? 0, m.dx ?? 1);
      if (m.look === 'shard') model.rotation.z = m.age * 14;
      this.trail(m, model.position);
    }
  }
  private trail(m: Missile, at: THREE.Vector3) {
    const spread = m.look === 'wave' ? 3.4 : 0.12;
    const chance = m.look === 'bolt' ? 0.35 : 0.9;
    if (Math.random() > chance) return;
    const side = (Math.random() - 0.5) * spread;
    this.particles.spawn(at.x - (m.dy ?? 0) * side, at.y + (Math.random() - 0.5) * 0.12, at.z + (m.dx ?? 0) * side, 0, m.look === 'wave' ? 1.6 : 0.2, 0, m.color, m.look === 'rocket' ? 0.5 : 0.22, 0.4);
  }
}
