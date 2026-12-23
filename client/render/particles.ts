import * as THREE from 'three';

const MAX = 2600;
/** Sprite shapes, drawn by the shader. Streaks stretch along their velocity. */
export const SPRITE = { glow: 0, smoke: 1, spark: 2, streak: 3, leaf: 4 } as const;
export type Sprite = keyof typeof SPRITE;
export interface Spawn {
  color: number; size?: number; life?: number; sprite?: Sprite;
  gravity?: number; drag?: number;
  /** Size at the end of its life, as a multiple of the start. */
  grow?: number;
  /** 0 adds light, 1 covers what is behind it. */
  solid?: number;
}

/** Every particle in one draw call. Premultiplied colour lets fire and smoke share a blend mode. */
export class Particles {
  readonly points: THREE.Points;
  private position = new Float32Array(MAX * 3); private velocity = new Float32Array(MAX * 3); private color = new Float32Array(MAX * 4); private shape = new Float32Array(MAX * 4);
  private life = new Float32Array(MAX); private span = new Float32Array(MAX).fill(1); private physics = new Float32Array(MAX * 2); private base = new Float32Array(MAX * 2);
  private cursor = 0; private tint = new THREE.Color();

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    geometry.setAttribute('aVelocity', new THREE.BufferAttribute(this.velocity, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.color, 4));
    geometry.setAttribute('aShape', new THREE.BufferAttribute(this.shape, 4));
    this.points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        attribute vec4 aColor, aShape; attribute vec3 aVelocity; varying vec4 vColor; varying vec4 vShape; varying vec2 vTurn;
        void main() {
          vColor = aColor; vShape = aShape;
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = aColor.a <= 0.0 ? 0.0 : aShape.x * 1000.0 / -p.z;
          vec2 dir = (modelViewMatrix * vec4(aVelocity, 0.0)).xy;
          float a = aShape.y > 2.5 && aShape.y < 3.5 ? atan(-dir.y, dir.x) : aShape.w * 6.283 + (1.0 - aColor.a) * (aShape.w - 0.5) * 3.0;
          vTurn = vec2(cos(a), sin(a));
        }`,
      fragmentShader: `
        varying vec4 vColor; varying vec4 vShape; varying vec2 vTurn;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float value(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
        void main() {
          vec2 q = (gl_PointCoord - 0.5) * 2.0; q = vec2(q.x * vTurn.x + q.y * vTurn.y, -q.x * vTurn.y + q.y * vTurn.x);
          float d = length(q), a = 0.0; vec3 c = vColor.rgb; float kind = vShape.y;
          if (kind < 0.5) { a = pow(max(0.0, 1.0 - d), 2.2); c = mix(c, vec3(1.0), a * a * 0.5); }
          else if (kind < 1.5) { float n = value(q * 2.2 + vShape.w * 40.0) * 0.6 + value(q * 5.0 + vShape.w * 90.0) * 0.4; a = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.9) * 0.75; c *= 0.6 + n * 0.8; }
          else if (kind < 2.5) { a = max(0.0, 1.0 - d) * (0.05 / (abs(q.x * q.y) * 14.0 + 0.05)); c = mix(c, vec3(1.0), a * 0.6); }
          else if (kind < 3.5) { a = smoothstep(1.0, 0.0, abs(q.x)) * smoothstep(0.13, 0.0, abs(q.y)); c = mix(c, vec3(1.0), a * 0.55); }
          else { float w = 0.42 * (1.0 - q.x * q.x); a = smoothstep(0.02, -0.06, abs(q.y) - w); c *= 0.75 + 0.5 * step(0.0, q.y); }
          float fade = min(1.0, vColor.a * 2.2); a *= fade;
          if (a < 0.004) discard;
          gl_FragColor = vec4(c * a, a * vShape.z);
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, { color, size = 0.24, life = 0.5, sprite = 'glow', gravity = 0, drag = 0, grow = 1, solid = sprite === 'smoke' || sprite === 'leaf' ? 1 : 0 }: Spawn) {
    const i = this.cursor = (this.cursor + 1) % MAX;
    this.position.set([x, y, z], i * 3); this.velocity.set([vx, vy, vz], i * 3);
    this.tint.set(color); this.color.set([this.tint.r, this.tint.g, this.tint.b, 1], i * 4);
    this.shape.set([size, SPRITE[sprite], solid, Math.random()], i * 4);
    this.base.set([size, grow], i * 2); this.physics.set([gravity, drag], i * 2);
    this.life[i] = this.span[i] = life;
  }

  /** Throw particles outwards from a point. */
  burst(x: number, y: number, z: number, count: number, speed: number, options: Spawn & { up?: number; spread?: number }) {
    const { up = 0.8, spread = 0, size = 0.24, life = 0.5 } = options;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283, s = speed * (0.3 + Math.random() * 0.7), r = Math.sqrt(Math.random()) * spread;
      this.spawn(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * s, Math.random() * speed * up, Math.sin(a) * s, { ...options, size: size * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.6) });
    }
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { if (this.color[i * 4 + 3]) this.color[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      const slow = Math.exp(-this.physics[i * 2 + 1] * dt), left = Math.max(0, this.life[i] / this.span[i]);
      this.velocity[i * 3 + 1] -= this.physics[i * 2] * dt;
      for (let k = 0; k < 3; k++) { this.velocity[i * 3 + k] *= slow; this.position[i * 3 + k] += this.velocity[i * 3 + k] * dt; }
      if (this.position[i * 3 + 1] < 0.04 && this.physics[i * 2] > 0) { this.position[i * 3 + 1] = 0.04; this.velocity[i * 3 + 1] *= -0.35; }
      this.color[i * 4 + 3] = left;
      this.shape[i * 4] = this.base[i * 2] * (1 + (this.base[i * 2 + 1] - 1) * (1 - left));
    }
    for (const name of ['position', 'aVelocity', 'aColor', 'aShape']) this.points.geometry.attributes[name].needsUpdate = true;
  }
}
