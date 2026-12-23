import * as THREE from 'three';
import type { FxKind, GameEvent, MissileLook } from '../../game/protocol';
import type { Missile, World } from '../world';
import { prop } from './actor';
import { model } from './assets';
import { TEAM_LIGHT } from './looks';
import { repaint, SCALE } from './materials';
import { Particles } from './particles';

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float value(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }`;
const premultiplied = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

// ---------------------------------------------------------------- ground decals
/** Flat shapes drawn on the ground by one shader. `mode` picks the shape. */
const DECAL_MODES: Partial<Record<FxKind, number>> = { ring: 0, zone: 1, warn: 2, cone: 3, blast: 4, slash: 5, blink: 6, heal: 6 };
const decalMaterial = new THREE.ShaderMaterial({
  ...premultiplied,
  uniforms: { uColor: { value: new THREE.Color() }, uT: { value: 0 }, uMode: { value: 0 }, uAge: { value: 0 }, uSeed: { value: 0 } },
  vertexShader: `varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 uColor; uniform float uT, uMode, uAge, uSeed; varying vec2 vP; ${NOISE}
    float line(float d, float at, float w) { return smoothstep(w, 0.0, abs(d - at)); }
    void main() {
      float d = length(vP), angle = atan(vP.y, vP.x), light = 0.0, dark = 0.0;
      if (d > 1.0) discard;
      float n = value(vP * 5.0 + uSeed), fine = value(vP * 13.0 + uSeed), left = 1.0 - uT;
      if (uMode < 0.5) { // shockwave
        float r = 1.0 - pow(left, 3.0), rag = (n - 0.5) * 0.12;
        light = (line(d + rag, r * 0.93, 0.1) * 1.3 + 0.4 * smoothstep(r - 0.55, r, d + rag) * step(d, r)) * left;
      } else if (uMode < 1.5) { // lasting area
        vec2 q = vP * 3.2; float s = value(q + vec2(uAge * 0.5, -uAge * 0.35) + uSeed) * 0.6 + value(q * 2.3 - uAge * 0.7) * 0.4;
        float gate = smoothstep(0.0, 0.06, uT) * smoothstep(1.0, 0.9, uT);
        light = (line(d, 0.965 - (n - 0.5) * 0.03, 0.035) * 1.2 + smoothstep(0.45, 0.8, s) * 0.34 * smoothstep(1.0, 0.75, d) + smoothstep(0.7, 1.0, d) * 0.16) * gate;
        dark = 0.42 * smoothstep(1.0, 0.8, d) * gate;
      } else if (uMode < 2.5) { // about to land
        float ticks = step(0.5, fract(angle * 3.8197 + uAge * 0.25));
        light = line(d, 0.965, 0.03) * 1.3 + line(d, 0.86, 0.02) * ticks + line(d, uT * 0.95, 0.05) * 0.8 + 0.1 * step(d, uT * 0.95) * (0.5 + n);
        dark = 0.3;
      } else if (uMode < 3.5) { // ground split open in a wedge
        float r = min(1.0, uT * 3.5), inside = smoothstep(0.62, 0.56, abs(angle) + (n - 0.5) * 0.12) * step(d, r);
        float crack = smoothstep(0.07, 0.0, abs(value(vec2(angle * 9.0, d * 4.0) + uSeed) - 0.5)) + smoothstep(0.05, 0.0, abs(value(vec2(angle * 4.0, d * 9.0) - uSeed) - 0.5));
        light = inside * (crack * 0.9 + 0.7 * smoothstep(r - 0.3, r, d)) * pow(left, 1.4);
        dark = inside * (0.25 + crack * 0.5) * smoothstep(1.0, 0.6, uT);
      } else if (uMode < 4.5) { // explosion, leaves a scorch
        float r = min(0.95, 0.35 + uT * 2.0), rays = smoothstep(0.45, 0.9, value(vec2(angle * 5.0, uSeed + d))) * smoothstep(0.95, 0.2, d);
        light = (smoothstep(0.9, 0.0, d) * 1.5 + rays + line(d + (n - 0.5) * 0.14, r, 0.12) * 1.2) * pow(left, 2.2);
        dark = smoothstep(0.85, 0.15, d + (fine - 0.5) * 0.4) * 0.5 * smoothstep(1.0, 0.5, uT);
      } else if (uMode < 5.5) { // blade arc
        float sweep = uT * 4.4 - 2.0, behind = angle - sweep, body = smoothstep(0.45, 0.95, d) * smoothstep(1.0, 0.94, d);
        light = body * smoothstep(-1.7, -0.05, behind) * step(behind, 0.0) * (0.8 + fine * 0.5) * 1.7 * smoothstep(1.0, 0.6, uT);
      } else { // seal of light
        light = (line(d, 0.92, 0.04) + line(d, 0.7, 0.02) + step(0.72, d) * step(d, 0.9) * step(0.5, fract(angle * 2.546 + uAge)) * 0.6 + smoothstep(1.0, 0.0, d) * 0.5) * left;
      }
      vec3 hot = mix(uColor, vec3(1.0), clamp(light - 0.75, 0.0, 0.7));
      dark = clamp(dark, 0.0, 0.8);
      gl_FragColor = vec4(hot * light, clamp(dark + light * 0.25, 0.0, 1.0));
      #include <colorspace_fragment>
    }`,
});
const decalGeometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

// ---------------------------------------------------------------- columns of light
const pillarMaterial = new THREE.ShaderMaterial({
  ...premultiplied, uniforms: { uColor: { value: new THREE.Color() }, uT: { value: 0 }, uAge: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 uColor; uniform float uT, uAge; varying vec2 vUv; ${NOISE}
    void main() {
      float streaks = value(vec2(vUv.x * 26.0, vUv.y * 1.6 - uAge * 3.0)), a = pow(1.0 - vUv.y, 1.6) * (0.25 + streaks * 0.8) * smoothstep(0.0, 0.12, uT) * smoothstep(1.0, 0.5, uT);
      gl_FragColor = vec4(mix(uColor, vec3(1.0), streaks * 0.3) * a, a * 0.1);
      #include <colorspace_fragment>
    }`,
});
const pillarGeometry = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);

interface Timed { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; age: number; duration: number; pool: THREE.Mesh[] }

// ---------------------------------------------------------------- things that burst out of the ground
interface Spike { x: number; z: number; delay: number; height: number; tilt: number; turn: number }
interface Eruption { mesh: THREE.InstancedMesh; fit: THREE.Matrix4; spikes: Spike[]; age: number; duration: number }

/** A mesh from the asset library, with the matrix that stands it on the ground one metre tall. */
function sample(name: string): { mesh: THREE.Mesh; fit: THREE.Matrix4 } {
  const source = name === 'crystals' ? model('crystals') : model('forest').getObjectByName(name)!;
  source.updateMatrixWorld(true);
  let mesh: THREE.Mesh | undefined;
  source.traverse((o) => { if (!mesh && o instanceof THREE.Mesh) mesh = o; });
  const box = new THREE.Box3().setFromObject(source), k = 1 / (box.max.y - box.min.y);
  return { mesh: mesh!, fit: new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2)).multiply(mesh!.matrixWorld) };
}

// ---------------------------------------------------------------- missiles
/** A comet drawn on a flat quad: head at the front, tail behind. `wings` turns it into a bird of fire. */
const cometMaterial = new THREE.ShaderMaterial({
  ...premultiplied, uniforms: { uColor: { value: new THREE.Color() }, uAge: { value: 0 }, uWings: { value: 0 } },
  vertexShader: 'varying vec2 vP; void main() { vP = vec2(position.x, position.z) * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 uColor; uniform float uAge, uWings; varying vec2 vP; ${NOISE}
    void main() {
      float along = (vP.y + 1.0) * 0.5, n = value(vec2(vP.x * 4.0, vP.y * 3.0 + uAge * 16.0));
      float width = mix(0.04, 0.5, pow(along, 1.5)) * smoothstep(1.0, 0.8, along), side = abs(vP.x);
      float body = smoothstep(width, 0.0, side * (0.8 + n * 0.5)) * smoothstep(0.0, 0.5, along);
      float core = smoothstep(0.24, 0.0, length(vec2(vP.x, (vP.y - 0.62) * 0.7)));
      if (uWings > 0.5) {
        float flap = 0.12 * sin(uAge * 14.0), spine = 0.42 - side * side * (0.75 + flap) - side * 0.12;
        float wing = smoothstep(0.0, 0.05, vP.y - spine + 0.16 + 0.32 * side) * smoothstep(0.05, 0.0, vP.y - spine) * smoothstep(1.0, 0.82, side) * (0.55 + 0.6 * smoothstep(0.35, 0.7, fract(side * 7.0 + vP.y * 1.5)));
        body = max(body * smoothstep(0.24, 0.0, side), wing * (0.7 + n * 0.6));
      }
      float light = body * (0.8 + n * 0.5) + core * 1.6;
      gl_FragColor = vec4(mix(uColor, vec3(1.0), clamp(core + body * 0.35, 0.0, 0.92)) * light, min(1.0, light * 0.35));
      #include <colorspace_fragment>
    }`,
});
const cometGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
interface Flight { root: THREE.Object3D; comet?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; spin?: THREE.Object3D }

/** Width and length of the comet, and any solid body, for each missile look. Missiles fly along +z. */
const FLIGHTS: Record<MissileLook, { comet?: [number, number]; wings?: boolean; body?: (color: number) => THREE.Object3D }> = {
  bolt: { comet: [0.42, 1.25] },
  stone: { comet: [0.85, 2] },
  flare: { comet: [0.85, 3.1] },
  rocket: { comet: [3.6, 3.6], wings: true },
  note: { comet: [1.25, 1.9] },
  wave: {},
  shard: { comet: [0.7, 1.8], body: (color) => { const o = prop('crystal', { dye: color, glow: 1 }, 0.2); o.rotation.x = Math.PI / 2; return o; } },
  spear: { comet: [0.6, 2.4], body: (color) => { const o = prop('blade', { dye: color, glow: 0.5 }, 0.9); o.rotation.x = Math.PI / 2; return o; } },
};

export class Effects {
  readonly group = new THREE.Group();
  readonly particles = new Particles();
  private timed: Timed[] = [];
  private spareDecals: THREE.Mesh[] = []; private sparePillars: THREE.Mesh[] = [];
  private eruptions: Eruption[] = [];
  private later: { at: number; run: () => void }[] = [];
  private missiles = new Map<number, Flight>();
  private flash = new THREE.PointLight(0xffffff, 0, 9, 1.6);
  private samples = new Map<string, ReturnType<typeof sample> & { material: THREE.Material }>();
  private time = 0;

  constructor() { this.flash.position.y = 1.6; this.group.add(this.particles.points, this.flash); }

  handle(event: GameEvent, world: World) {
    const e = 'id' in event ? world.entities.get(event.id) : undefined, p = this.particles;
    switch (event.k) {
      case 'fx': this.play(event); break;
      case 'missileEnd': {
        const m = world.missiles.get(event.id);
        if (!m) break;
        const small = m.look === 'bolt';
        p.burst(m.x * SCALE, 0.9, m.y * SCALE, small ? 6 : 14, small ? 2.6 : 4.5, { color: m.color, sprite: 'streak', size: small ? 0.4 : 0.7, life: 0.3, drag: 3, up: 0.5 });
        p.spawn(m.x * SCALE, 0.95, m.y * SCALE, 0, 0, 0, { color: m.color, size: small ? 0.9 : 1.7, life: 0.2, sprite: 'spark' });
        break;
      }
      case 'attack':
        // Melee swings leave an arc of steel as they land.
        if (e?.kind === 'champion' && e.range < 250) this.later.push({ at: this.time + event.windup * 0.8, run: () => this.decal('slash', e.x, e.y, 170, 0.24, TEAM_LIGHT[e.team], e.facing, 1.05) });
        break;
      case 'damage':
        if (e && event.type === 'physical' && event.amount > 8 && Math.random() < (event.crit ? 1 : 0.6)) {
          p.burst(e.x * SCALE, e.kind === 'champion' ? 1.2 : 0.8, e.y * SCALE, event.crit ? 12 : 4, event.crit ? 5 : 3, { color: event.crit ? 0xffd27a : 0xffe2b8, sprite: 'streak', size: event.crit ? 0.6 : 0.32, life: 0.22, drag: 2 });
        }
        break;
      case 'levelUp':
        if (!e) break;
        this.decal('heal', e.x, e.y, 150, 1.1, 0xffd878); this.pillar(e.x, e.y, 0.95, 4.2, 1.2, 0xffd878);
        p.burst(e.x * SCALE, 0.2, e.y * SCALE, 26, 1.6, { color: 0xffe6a0, sprite: 'spark', size: 0.3, life: 1.1, gravity: -2, spread: 0.7 });
        break;
      case 'die':
        if (e?.kind === 'monster' || e?.kind === 'minion') p.burst(e.x * SCALE, 0.5, e.y * SCALE, e.kind === 'monster' ? 14 : 5, 1.2, { color: 0x6b6258, sprite: 'smoke', size: 0.8, life: 0.9, grow: 1.8, drag: 2, up: 0.4 });
        break;
    }
  }

  private play({ fx, x, y, r, dur, color, dx = 1, dy = 0 }: Extract<GameEvent, { k: 'fx' }>) {
    const p = this.particles, wx = x * SCALE, wz = y * SCALE, wr = r * SCALE, angle = Math.atan2(dy, dx);
    if (DECAL_MODES[fx] !== undefined) this.decal(fx, x, y, r * (fx === 'blast' ? 1.12 : 1), fx === 'blast' ? dur + 0.35 : dur, color, angle, fx === 'slash' ? 1 : undefined);
    switch (fx) {
      case 'burst': case 'blast': {
        const n = Math.min(26, 6 + r * 0.07);
        p.burst(wx, 0.5, wz, n, 2.5 + wr * 2, { color, sprite: 'streak', size: 0.5 + wr * 0.16, life: 0.4, drag: 2.6, gravity: 5 });
        p.burst(wx, 0.35, wz, n * 0.7, 1.2 + wr, { color, size: 0.8 + wr * 0.3, life: 0.45, drag: 2, grow: 0.4 });
        if (r > 120) p.burst(wx, 0.25, wz, n * 0.55, 0.9 + wr * 0.7, { color: 0x4a423c, sprite: 'smoke', size: 0.9 + wr * 0.3, life: 1.1, grow: 2, drag: 1.8, up: 0.7 });
        if (r > 100) this.light(wx, wz, color, 26 + wr * 14);
        break;
      }
      case 'ring': p.burst(wx, 0.15, wz, Math.min(22, r * 0.06), wr * 2.6, { color, size: 0.5, life: 0.45, drag: 2, up: 0.12 }); break;
      case 'blink':
        this.pillar(x, y, 0.55, 3, 0.45, color);
        p.burst(wx, 0.9, wz, 18, 3, { color, sprite: 'spark', size: 0.5, life: 0.5, drag: 2 });
        break;
      case 'heal':
        this.pillar(x, y, wr * 0.8, 2.6, Math.max(0.8, dur), color);
        for (let i = 0; i < 16; i++) p.spawn(wx + (Math.random() - 0.5) * wr * 1.6, Math.random() * 0.6, wz + (Math.random() - 0.5) * wr * 1.6, 0, 1.2 + Math.random(), 0, { color, sprite: i % 2 ? 'spark' : 'glow', size: 0.3, life: 0.9 });
        break;
      case 'cone': {
        const spikes: Spike[] = [];
        for (let i = 0; i < 13; i++) { const d = 0.22 + (i / 13) * 0.75, a = angle + (Math.random() - 0.5) * 0.95; spikes.push({ x: wx + Math.cos(a) * wr * d, z: wz + Math.sin(a) * wr * d, delay: d * 0.14, height: 0.55 + d * 0.65 + Math.random() * 0.3, tilt: 0.35, turn: a }); }
        this.erupt('Rock_Big_1', spikes, 1.1);
        for (let i = 0; i < 16; i++) { const a = angle + (Math.random() - 0.5) * 1.1, s = 3 + Math.random() * 7; p.spawn(wx, 0.2, wz, Math.cos(a) * s, 1 + Math.random() * 3, Math.sin(a) * s, { color: i % 3 ? 0x7d7264 : color, sprite: i % 3 ? 'smoke' : 'streak', size: i % 3 ? 0.7 : 0.5, life: 0.7, gravity: 6, drag: 1.6, grow: 1.6 }); }
        break;
      }
      case 'crystals': {
        const spikes: Spike[] = [];
        for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283; spikes.push({ x: wx + Math.cos(a) * wr * 0.97, z: wz + Math.sin(a) * wr * 0.97, delay: i * 0.012, height: 1.5 + (i % 3) * 0.55, tilt: 0.22, turn: a }); }
        for (let i = 0; i < 7; i++) { const a = i * 2.4, d = Math.sqrt(i / 7) * 0.7; spikes.push({ x: wx + Math.cos(a) * wr * d, z: wz + Math.sin(a) * wr * d, delay: 0.3 + i * 0.3, height: 0.8, tilt: 0.3, turn: a }); }
        this.erupt('crystals', spikes, dur, color);
        this.light(wx, wz, color, 60);
        break;
      }
      case 'roots': {
        const spikes: Spike[] = [];
        for (let i = 0; i < 26; i++) { const a = i * 2.4, d = Math.sqrt((i + 1) / 26); spikes.push({ x: wx + Math.cos(a) * wr * d * 0.92, z: wz + Math.sin(a) * wr * d * 0.92, delay: d * 0.18, height: 0.9 + Math.random() * 0.7, tilt: 0.4, turn: a }); }
        this.erupt('Plant_1', spikes, dur);
        p.burst(wx, 0.4, wz, 30, 3.5, { color: 0x9ad24e, sprite: 'leaf', size: 0.24, life: 1.3, gravity: 3, drag: 1.4, spread: wr * 0.8, up: 1.4 });
        break;
      }
    }
  }

  private light(x: number, z: number, color: number, power: number) { this.flash.position.set(x, 1.6, z); this.flash.color.set(color); this.flash.intensity = Math.max(this.flash.intensity, power); }

  private timedMesh(pool: THREE.Mesh[], geometry: THREE.BufferGeometry, material: THREE.ShaderMaterial, duration: number, color: number) {
    const mesh = (pool.pop() ?? new THREE.Mesh(geometry, material.clone())) as Timed['mesh'];
    mesh.renderOrder = 2;
    mesh.material.uniforms.uColor.value.set(color);
    this.group.add(mesh);
    this.timed.push({ mesh, age: 0, duration, pool });
    return mesh;
  }
  private decal(fx: FxKind, x: number, y: number, r: number, duration: number, color: number, angle = 0, height?: number) {
    const mesh = this.timedMesh(this.spareDecals, decalGeometry, decalMaterial, duration, color);
    mesh.position.set(x * SCALE, height ?? 0.05 + (this.timed.length % 20) * 0.002, y * SCALE);
    mesh.rotation.y = -angle;
    mesh.scale.set(r * SCALE, 1, r * SCALE);
    mesh.material.uniforms.uMode.value = DECAL_MODES[fx]!;
    mesh.material.uniforms.uSeed.value = Math.random() * 50;
  }
  private pillar(x: number, y: number, radius: number, height: number, duration: number, color: number) {
    const mesh = this.timedMesh(this.sparePillars, pillarGeometry, pillarMaterial, duration, color);
    mesh.position.set(x * SCALE, 0, y * SCALE); mesh.scale.set(radius, height, radius);
  }

  private erupt(name: string, spikes: Spike[], duration: number, dye?: number) {
    const key = name + dye;
    let s = this.samples.get(key);
    if (!s) { const found = sample(name); this.samples.set(key, s = { ...found, material: repaint(found.mesh.material as THREE.Material, { dye, glow: dye ? 0.7 : undefined, rim: dye ? 0xffffff : 0xbcd4e8, rimStrength: dye ? 0.7 : 0.2 }) }); }
    const mesh = new THREE.InstancedMesh(s.mesh.geometry, s.material, spikes.length);
    mesh.castShadow = true; mesh.frustumCulled = false;
    this.group.add(mesh);
    this.eruptions.push({ mesh, fit: s.fit, spikes, age: 0, duration });
  }

  update(world: World, dt: number) {
    this.time += dt;
    this.later = this.later.filter((l) => { if (l.at > this.time) return true; l.run(); return false; });
    this.timed = this.timed.filter((d) => {
      d.age += dt;
      if (d.age >= d.duration) { this.group.remove(d.mesh); d.pool.push(d.mesh); return false; }
      d.mesh.material.uniforms.uT.value = d.age / d.duration; d.mesh.material.uniforms.uAge.value = d.age;
      return true;
    });
    this.eruptions = this.eruptions.filter((e) => this.grow(e, dt));
    this.flash.intensity = Math.max(0, this.flash.intensity * Math.exp(-dt * 9) - dt * 4);
    this.updateMissiles(world, dt);
    this.particles.update(dt);
  }

  private spot = new THREE.Object3D(); private matrix = new THREE.Matrix4();
  private grow(e: Eruption, dt: number) {
    e.age += dt;
    if (e.age > e.duration) { this.group.remove(e.mesh); e.mesh.dispose(); return false; }
    e.spikes.forEach((s, i) => {
      const t = Math.max(0, e.age - s.delay), up = Math.min(1, t / 0.13), sink = Math.max(0, (e.age - e.duration + 0.35) / 0.35), rise = up * (1.12 - 0.12 * Math.min(1, t / 0.25)) - sink * 1.1;
      this.spot.position.set(s.x, (rise - 1) * s.height, s.z);
      this.spot.rotation.set(Math.sin(s.turn) * s.tilt, s.turn * 3, -Math.cos(s.turn) * s.tilt);
      this.spot.scale.setScalar(up ? s.height : 0.0001); this.spot.updateMatrix();
      e.mesh.setMatrixAt(i, this.matrix.multiplyMatrices(this.spot.matrix, e.fit));
    });
    e.mesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  private launch(m: Missile): Flight {
    const look = FLIGHTS[m.look], root = new THREE.Group(), flight: Flight = { root };
    if (look.comet) {
      const comet = flight.comet = new THREE.Mesh(cometGeometry, cometMaterial.clone());
      comet.material.uniforms.uColor.value.set(m.color); comet.material.uniforms.uWings.value = look.wings ? 1 : 0;
      comet.scale.set(look.comet[0], 1, look.comet[1]); comet.position.z = -look.comet[1] * 0.31; comet.renderOrder = 5;
      // Tip the quad towards the camera so it never looks flat.
      comet.rotation.x = 0;
      root.add(comet);
    }
    if (look.body) { flight.spin = new THREE.Group(); flight.spin.add(look.body(m.color)); root.add(flight.spin); }
    return flight;
  }

  private updateMissiles(world: World, dt: number) {
    for (const [id, f] of this.missiles) if (!world.missiles.has(id)) { this.group.remove(f.root); f.comet?.material.dispose(); this.missiles.delete(id); }
    for (const m of world.missiles.values()) {
      let f = this.missiles.get(m.id);
      if (!f) { this.missiles.set(m.id, f = this.launch(m)); this.group.add(f.root); }
      const target = m.target !== undefined ? world.entities.get(m.target) : undefined, rise = target?.kind === 'tower' || target?.kind === 'beacon' ? 2 : 1.05;
      f.root.position.set(m.x * SCALE, m.look === 'stone' ? Math.max(rise, 5.4 - m.age * 9) : rise, m.y * SCALE);
      f.root.rotation.y = Math.PI / 2 - Math.atan2(m.dy ?? 0, m.dx ?? 1);
      if (f.comet) f.comet.material.uniforms.uAge.value = m.age;
      if (f.spin && m.look === 'shard') f.spin.rotation.z = m.age * 14;
      this.trail(m, f.root.position, dt);
    }
  }

  private trail(m: Missile, at: THREE.Vector3, dt: number) {
    const p = this.particles, dx = m.dx ?? 1, dy = m.dy ?? 0;
    if (m.look === 'wave') { // the ground heaves up as it rolls forward
      if ((m.age % 0.05) < dt) {
        const spikes: Spike[] = [];
        for (let i = 0; i < 4; i++) { const side = (Math.random() - 0.5) * 3.4; spikes.push({ x: at.x - dy * side, z: at.z + dx * side, delay: Math.random() * 0.04, height: 0.7 + Math.random() * 0.9 - Math.abs(side) * 0.15, tilt: 0.4, turn: Math.atan2(dy, dx) }); }
        this.erupt('Rock_Big_1', spikes, 0.75);
      }
      for (let i = 0; i < 2; i++) { const side = (Math.random() - 0.5) * 3.6; p.spawn(at.x - dy * side, 0.3, at.z + dx * side, dx * 2, 1.2, dy * 2, { color: i ? 0x7d7264 : m.color, sprite: i ? 'smoke' : 'glow', size: 0.9, life: 0.7, grow: 1.8, drag: 1.5 }); }
      return;
    }
    if (Math.random() > (m.look === 'bolt' ? 0.4 : 0.95)) return;
    const side = (Math.random() - 0.5) * (m.look === 'rocket' ? 1.8 : 0.25), fire = m.look === 'flare' || m.look === 'rocket';
    p.spawn(at.x - dy * side - dx * 0.4, at.y + (Math.random() - 0.5) * 0.15, at.z + dx * side - dy * 0.4, -dx * 0.8, fire ? 0.7 : 0.2, -dy * 0.8, { color: m.color, sprite: m.look === 'note' ? 'leaf' : fire ? 'glow' : 'spark', size: m.look === 'rocket' ? 0.7 : fire ? 0.42 : 0.24, life: 0.45, grow: 0.3 });
  }
}
