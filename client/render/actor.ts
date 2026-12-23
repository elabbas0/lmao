import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { FLAG } from '../../game/protocol';
import type { Entity } from '../world';
import { clip, model, texture, type ModelName } from './assets';
import { type Look, type Move, TEAM_COLOR, TEAM_LIGHT } from './looks';
import { dress, repaint, type Finish } from './materials';

const materials = new Map<string, THREE.Material>();
/** One shared material per source material and finish. */
function painted(source: THREE.Material, finish: Finish & { metal?: number }) {
  const key = source.uuid + JSON.stringify(finish);
  let m = materials.get(key);
  if (!m) materials.set(key, m = repaint(source, finish));
  return m;
}
/** A copy of a static model with our materials. */
export function prop(name: ModelName, finish: Finish & { metal?: number } = {}, size = 1) {
  const root = model(name).clone();
  root.traverse((o) => { if (o instanceof THREE.Mesh) { o.material = painted(o.material, finish); o.castShadow = o.receiveShadow = true; } });
  root.scale.setScalar(size);
  return root;
}

// ---------------------------------------------------------------- clips
type Part = 'full' | 'upper' | 'lower';
const UPPER = /^(spine|neck|Head|clavicle|upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)/;
const REST_HIPS = 0.917;
const cut = new Map<string, THREE.AnimationClip>();
/** A clip fitted to one model: hips scaled to its leg length, bones it lacks removed, optionally half a body. */
function fitted(name: string, body: ModelName, hips: number, bones: Set<string>, part: Part) {
  const key = `${name}|${body}|${part}`;
  let c = cut.get(key);
  if (c) return c;
  const source = clip(name), tracks: THREE.KeyframeTrack[] = [];
  for (const t of source.tracks) {
    const [bone, property] = t.name.split('.');
    if (!bones.has(bone) || (part !== 'full' && UPPER.test(bone) !== (part === 'upper'))) continue;
    if (property !== 'position') { tracks.push(t); continue; }
    // Hips keep their bounce, but the simulation decides where the character is.
    const scaled = t.clone(), k = hips / REST_HIPS;
    for (let i = 0; i < scaled.values.length; i += 3) { scaled.values[i] *= k; scaled.values[i + 1] *= k; scaled.values[i + 2] *= k; }
    tracks.push(scaled);
  }
  cut.set(key, c = new THREE.AnimationClip(key, source.duration, tracks));
  return c;
}

interface Layer { name: string; part: Part; action: THREE.AnimationAction; weight: number }
const HAND_GRIP = new THREE.Vector3(-0.028, 0.088, 0.004);
const approach = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

/** One animated character: body, gear, and the clips that express what its entity is doing. */
export class Actor {
  readonly root = new THREE.Group();
  readonly height: number;
  private body: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private bones = new Set<string>();
  private hips: number;
  private layers = new Map<string, Layer>();
  private overlay: { layer: Layer; move: Move; startedAt: number; length: number; upper: boolean } | null = null;
  private heading: number;
  private seen = { attackAt: -9, castAt: -9, swings: 0 };
  private outline: THREE.Group | null = null;
  private flash: { value: number }[] = [];

  constructor(readonly look: Look, options: { team?: number; facing?: number; solo?: boolean; lit?: boolean } = {}) {
    this.heading = options.facing ?? 0;
    this.height = look.bar;
    this.body = clone(model(look.model));
    this.body.scale.setScalar(look.scale ?? 1);
    this.root.add(this.body);
    const minion = look.model === 'melee' || look.model === 'caster', team = options.team ?? 0, cloth = minion && team === 0 ? 'blue' as const : undefined;
    const finish = { rim: minion ? TEAM_LIGHT[team] : look.rim, tint: minion ? TEAM_LIGHT[team] : undefined, rimStrength: 0.8, metal: look.metal, team: cloth, glow: options.lit ? 0.05 : 0.22, lit: options.lit };
    this.body.traverse((o) => {
      this.bones.add(o.name);
      if (!(o instanceof THREE.SkinnedMesh)) return;
      // Champions get their own copy so they can flash when hit.
      o.material = options.solo ? repaint(o.material as THREE.Material, finish) : painted(o.material as THREE.Material, finish);
      if (options.solo) this.flash.push(o.material.userData.uniforms.uFlash);
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    });
    this.hips = this.bone('pelvis')!.position.y || this.bone('pelvis')!.position.z;
    this.hips = Math.max(this.hips, this.bone('pelvis')!.position.length());
    for (const held of look.held ?? []) this.hold(held, options.lit);
    this.mixer = new THREE.AnimationMixer(this.body);
    this.play(look.idle, 1);
    this.mixer.setTime(Math.random() * 2);
  }

  bone(name: string) { return this.body.getObjectByName(name); }

  private hold({ model: name, hand, grip, size, twist = 0, aim, flip, dye, glow }: NonNullable<Look['held']>[number], lit?: boolean) {
    const bone = this.bone(`hand_${hand}`), knuckle = this.bone(`middle_01_${hand}`);
    if (!bone) return;
    const gear = prop(name, { rim: this.look.rim, rimStrength: 0.5, dye, glow, lit }), mount = new THREE.Group();
    const box = new THREE.Box3().setFromObject(gear), length = box.max.y - box.min.y, k = (size ?? length) / length;
    gear.scale.setScalar(k);
    if (flip) gear.rotation.x = Math.PI;
    gear.position.y = -grip * length * k;
    mount.add(gear);
    // The hand bone runs along +Y and the thumb side is +Z, so a gripped shaft follows Z and a gun follows Y.
    mount.rotation.set(aim ? Math.PI : Math.PI / 2, twist, 0, 'XYZ');
    const reach = knuckle ? knuckle.position.length() / 0.124 : 0.9;
    mount.position.copy(HAND_GRIP).multiplyScalar(reach);
    if (hand === 'l') mount.position.x *= -1;
    // Undo the body scale so gear keeps its own size.
    mount.scale.setScalar(1 / (this.look.scale ?? 1));
    bone.add(mount);
  }

  private layer(name: string, part: Part): Layer {
    const key = `${name}|${part}`;
    let layer = this.layers.get(key);
    if (!layer) {
      const action = this.mixer.clipAction(fitted(name, this.look.model, this.hips, this.bones, part));
      action.play(); action.setEffectiveWeight(0);
      this.layers.set(key, layer = { name, part, action, weight: 0 });
    }
    return layer;
  }
  private play(name: string, weight: number) { for (const part of ['upper', 'lower'] as const) { const l = this.layer(name, part); l.weight = weight; l.action.setEffectiveWeight(weight); } }

  /** Start a one-off move so its hit lands `windup` seconds from now. */
  private strike(move: Move, windup: number, now: number, upper: boolean) {
    const layer = this.layer(move.clip, upper ? 'upper' : 'full'), from = move.from ?? 0;
    if (this.overlay && this.overlay.layer !== layer) this.overlay.layer.action.setEffectiveWeight(0);
    layer.action.reset().play();
    layer.action.loop = THREE.LoopOnce; layer.action.clampWhenFinished = true;
    layer.action.time = from;
    layer.action.timeScale = Math.min(4, Math.max(0.35, (move.hit - from) / Math.max(0.05, windup)));
    layer.weight = 0;
    this.overlay = { layer, move, startedAt: now, length: windup, upper };
  }

  update(e: Entity, time: number, dt: number) {
    const { look } = this, dead = e.diedAt >= 0;
    let turn = Math.PI / 2 - e.facing - this.heading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (!dead) this.heading += turn * Math.min(1, dt * 16);
    this.root.rotation.y = this.heading;

    // What the whole body is doing.
    const moving = e.path.length > 0 && !e.dashing, stunned = !!(e.flags & FLAG.stunned);
    const fighting = time - e.attackAt < 3 || time - e.hurtAt < 3;
    const base = dead ? 'death' : stunned ? 'stunned' : e.flags & FLAG.recalling ? 'channel' : e.dashing && look.dash ? look.dash : moving ? look.run : fighting && look.ready ? look.ready : look.idle;

    if (dead) this.overlay = this.fade(this.overlay);
    else {
      if (e.castAt > this.seen.castAt) {
        this.seen.castAt = e.castAt;
        const move = look.casts?.[e.castSlot];
        if (move && !(e.dashing && look.dash === move.clip)) this.strike(move, e.castLength, time, moving);
      }
      if (e.attackAt > this.seen.attackAt) {
        this.seen.attackAt = e.attackAt;
        this.strike(look.attacks[this.seen.swings++ % look.attacks.length], e.attackLength, time, false);
      }
    }
    this.updateOverlay(time, dt, moving);

    const cover = this.overlay ? this.overlay.layer.weight : 0;
    for (const l of this.layers.values()) {
      if (l === this.overlay?.layer) { l.action.setEffectiveWeight(l.weight); continue; }
      const active = l.name === base && l.part !== 'full';
      l.weight = approach(l.weight, active ? 1 : 0, dead ? 18 : 12, dt);
      if (l.weight < 0.005) l.weight = 0;
      const hidden = l.part === 'upper' || (l.part === 'lower' && !this.overlay?.upper) ? cover : 0;
      l.action.setEffectiveWeight(l.weight * (1 - hidden));
      if (active && l.action.paused && base !== 'death') l.action.reset().play();
      if (active && l.name === look.run) l.action.timeScale = Math.min(2.2, Math.max(0.5, (e.speed * 0.01) / look.stride));
      if (l.name === 'death') { l.action.loop = THREE.LoopOnce; l.action.clampWhenFinished = true; l.action.timeScale = 1.6; if (active && !this.diedOnce) l.action.reset().play(); }
      if (l.name === 'stunned') l.action.timeScale = 0.5;
    }
    if (dead) this.diedOnce = true;
    this.mixer.update(dt);

    // Bodies sink away after a while; hits flash.
    const since = dead ? time - e.diedAt : 0;
    this.body.position.y = since > 2.2 ? -(since - 2.2) * 1.1 : 0;
    this.root.visible = since < 3.4;
    const flash = Math.max(0, 1 - (time - e.hurtAt) / 0.16) * 0.55;
    for (const f of this.flash) f.value = flash;
  }
  private diedOnce = false;

  private fade(o: Actor['overlay']) { if (o) { o.layer.weight = 0; o.layer.action.setEffectiveWeight(0); } return null; }
  private updateOverlay(time: number, dt: number, moving: boolean) {
    const o = this.overlay;
    if (!o) return;
    const at = time - o.startedAt, after = at - o.length, { action } = o.layer;
    if (after >= 0) action.timeScale = Math.max(action.timeScale > 1 ? 1 : action.timeScale, o.move.after ?? 1);
    const rest = (o.layer.action.getClip().duration - o.move.hit) / (o.move.after ?? 1);
    // Follow through after the hit, but give the legs back the moment the player moves on.
    const leaving = after > Math.min(0.55, rest * 0.75) || (moving && after > 0.04 && !o.upper);
    o.layer.weight = approach(o.layer.weight, leaving ? 0 : 1, leaving ? 14 : 26, dt);
    if (leaving && o.layer.weight < 0.02) this.overlay = this.fade(o);
  }

  /** A coloured shell around the character, shown while the cursor is on it. */
  setOutline(color: number | null) {
    if (color === null) { if (this.outline) this.outline.visible = false; return; }
    if (!this.outline) {
      this.outline = new THREE.Group();
      this.body.traverse((o) => {
        if (!(o instanceof THREE.SkinnedMesh)) return;
        const shell = new THREE.SkinnedMesh(o.geometry, outlineMaterial(color));
        shell.bind(o.skeleton, o.bindMatrix);
        shell.position.copy(o.position); shell.quaternion.copy(o.quaternion); shell.scale.copy(o.scale);
        shell.frustumCulled = false;
        this.outline!.add(shell);
      });
      this.body.add(this.outline);
    }
    this.outline.visible = true;
  }

  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.body); }
}

const outlines = new Map<number, THREE.Material>();
function outlineMaterial(color: number) {
  let m = outlines.get(color);
  if (m) return m;
  m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 outer = projectionMatrix * modelViewMatrix * vec4(transformed + objectNormal * 0.02, 1.0);
      vec2 push = normalize(outer.xy / outer.w - gl_Position.xy / gl_Position.w + 1e-6);
      gl_Position.xy += push * 0.0045 * gl_Position.w;`)
      .replace('#include <beginnormal_vertex>', '').replace('#include <begin_vertex>', '#include <begin_vertex>\n#include <beginnormal_vertex>\n#include <skinnormal_vertex>');
  };
  outlines.set(color, m);
  return m;
}

// ---------------------------------------------------------------- things without a skeleton
export interface Building { root: THREE.Object3D; animate(time: number): void }

export function createTower(team: number): Building {
  const root = new THREE.Group(), body = prop('tower', { team: team === 1 ? 'red' : undefined, rim: TEAM_LIGHT[team], rimStrength: 0.35 }, 0.95);
  body.rotation.y = team === 1 ? -Math.PI / 2 : Math.PI / 2;
  const gem = prop('crystal', { dye: TEAM_COLOR[team], glow: 0.9 }, 0.2);
  gem.position.y = 5.7;
  root.add(body, gem);
  return { root, animate(time) { gem.rotation.y = time * 1.2; gem.position.y = 5.75 + Math.sin(time * 1.6) * 0.08; } };
}

/** The Heart Crystal: a floating shard above a ring of pillars. */
export function createHeart(team: number): Building {
  const root = new THREE.Group(), heart = prop('crystal', { dye: TEAM_COLOR[team], glow: 0.75, rim: 0xffffff, rimStrength: 0.8 }, 0.82);
  // Three worn steps in the same stone as the plaza.
  const stone = dress(new THREE.MeshStandardMaterial({ map: texture('slabs'), normalMap: texture('slabs-normal'), color: 0xc9cede, roughness: 0.9 }), { rim: TEAM_LIGHT[team], rimStrength: 0.3 });
  const steps = [[2.9, 0.2], [2.3, 0.42], [1.65, 0.68]].map(([r, top]) => { const step = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.06, r, 0.26, 40), stone); step.position.y = top - 0.13; step.castShadow = step.receiveShadow = true; return step; });
  root.add(...steps, heart);
  const orbit = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, shard = prop('crystals', { dye: TEAM_COLOR[team], glow: 0.7 }, 0.45), post = prop('pillar', { rim: TEAM_LIGHT[team], rimStrength: 0.3 }, 0.62);
    shard.position.set(Math.cos(a) * 1.65, 2.2, Math.sin(a) * 1.65); shard.rotation.set(0.3, a, 0);
    post.position.set(Math.cos(a + 0.6) * 2.55, 0.2, Math.sin(a + 0.6) * 2.55);
    orbit.add(shard); root.add(post);
  }
  root.add(orbit);
  return { root, animate(time) { heart.rotation.y = time * 0.5; heart.position.y = 0.9 + Math.sin(time * 1.1) * 0.14; orbit.rotation.y = -time * 0.35; orbit.position.y = Math.sin(time * 1.4) * 0.12; } };
}

export function createRubble(size: number) {
  const root = new THREE.Group();
  for (let i = 0; i < 3; i++) { const heap = prop('ruins', {}, size * (0.75 + i * 0.12)); heap.rotation.y = i * 2.1; heap.position.set(Math.cos(i * 2.1) * 0.4 * size, 0, Math.sin(i * 2.1) * 0.4 * size); root.add(heap); }
  return root;
}

/** The siege engine: a ballista on a wheeled carriage. */
export function createBallista(team: number): Building & { drive(e: Entity, time: number, dt: number): void } {
  const root = new THREE.Group(), tilt = new THREE.Group(), engine = prop('ballista', { rim: TEAM_LIGHT[team], rimStrength: 0.5 });
  const wood = dress(new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.9 }), {}), iron = dress(new THREE.MeshStandardMaterial({ color: TEAM_COLOR[team], roughness: 0.6, metalness: 0.3 }), {});
  engine.position.y = 0.2; tilt.add(engine);
  const wheels = [-1, 1].flatMap((side) => [-0.42, 0.42].map((z) => {
    const wheel = new THREE.Group(), rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 18), wood), hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 8).rotateX(Math.PI / 2), iron);
    for (let i = 0; i < 4; i++) { const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.04), wood); spoke.rotation.z = (i * Math.PI) / 4; wheel.add(spoke); }
    wheel.add(rim, hub); wheel.position.set(side * 0.48, 0.32, z); wheel.rotation.y = Math.PI / 2;
    tilt.add(wheel);
    return wheel;
  }));
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 1.15), wood); deck.position.y = 0.34; tilt.add(deck);
  root.add(tilt);
  root.traverse((o) => { o.castShadow = true; });
  let heading: number | null = null, rolled = 0;
  return {
    root, animate() {},
    drive(e, time, dt) {
      const want = Math.PI / 2 - e.facing;
      heading ??= want;
      heading += Math.atan2(Math.sin(want - heading), Math.cos(want - heading)) * Math.min(1, dt * 7);
      root.rotation.y = heading;
      if (e.path.length) rolled += (dt * e.speed * 0.01) / 0.32;
      for (const w of wheels) w.children.forEach(() => { w.rotation.set(0, Math.PI / 2, 0); w.rotateZ(-rolled); });
      const kick = Math.max(0, 1 - Math.abs(time - e.attackAt - e.attackLength) / 0.18), dead = e.diedAt >= 0 ? time - e.diedAt : 0;
      tilt.position.z = -kick * 0.18; tilt.rotation.x = -kick * 0.08;
      tilt.rotation.z = Math.min(0.9, dead * 3); root.position.y -= Math.max(0, dead - 1.6) * 0.8;
      root.visible = dead < 2.6;
    },
  };
}
