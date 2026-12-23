import { FLAG } from '../../game/protocol';
import type { Entity } from '../world';
import type { Model } from './models/kit';

export interface Pose { walkPhase: number; heading: number }
const ease = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Poses a model from its entity's state. No keyframes: everything is a function of time. */
export function animate({ root, parts }: Model, pose: Pose, e: Entity, time: number, dt: number) {
  if (e.kind === 'tower' || e.kind === 'beacon') { parts.lamp?.rotation.set(0, time * 0.6, 0); return; }
  const { hips, torso, head, armL, armR, legL, legR, inner } = parts;

  // Turn towards the facing direction along the shortest way round.
  let turn = Math.PI / 2 - e.facing - pose.heading;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  pose.heading += turn * Math.min(1, dt * 18);
  root.rotation.y = pose.heading;

  const moving = e.path.length > 0 && !e.dashing;
  if (moving) pose.walkPhase += dt * e.speed * 0.033;
  const swing = moving ? Math.sin(pose.walkPhase) : 0;
  const breath = Math.sin(time * 2 + e.id) * 0.02;

  hips.userData.y ??= hips.position.y;
  hips.position.y = hips.userData.y + (moving ? Math.abs(Math.cos(pose.walkPhase)) * 0.07 : breath * 0.5);
  if (legL) legL.rotation.x = swing * 0.85;
  if (legR) legR.rotation.x = -swing * 0.85;
  if (parts.wheelF) { parts.wheelF.rotation.x = pose.walkPhase; parts.wheelB.rotation.x = pose.walkPhase; }
  let lean = moving ? 0.12 : 0, twist = swing * 0.12, right = -swing * 0.45, left = swing * 0.6, leftOut = 0.12;

  // Attack: draw back during the windup, snap through, then settle.
  const attack = time - e.attackAt, recover = 0.3;
  if (attack >= 0 && attack < e.attackLength + recover) {
    const draw = ease(clamp01(attack / e.attackLength)), strike = ease(clamp01((attack - e.attackLength * 0.8) / 0.12)), settle = 1 - ease(clamp01((attack - e.attackLength) / recover));
    const ranged = e.range > 250;
    right = ranged ? -1.25 * settle : (0.7 * draw - 2.3 * strike) * settle;
    twist = (ranged ? 0.1 : 0.55 * draw - 1.1 * strike) * settle;
    lean += (ranged ? -0.12 * strike : 0.25 * strike) * settle;
  }
  // Casts: both arms sweep up and forward.
  const cast = time - e.castAt, castTotal = e.castLength + 0.3;
  if (cast >= 0 && cast < castTotal) {
    const up = ease(clamp01(cast / e.castLength)), down = 1 - ease(clamp01((cast - e.castLength) / 0.3)), k = up * down;
    right = -1.7 * k; left = -1.5 * k; leftOut = 0.12 + 0.5 * k; lean -= 0.12 * k; twist *= 1 - k;
  }
  if (e.dashing) { lean = 0.5; right = -1; left = 0.8; }
  if (e.flags & FLAG.stunned) { twist = Math.sin(time * 6) * 0.2; lean = 0.25; right = left = 0.15; }
  if (e.flags & FLAG.recalling) { right = left = -2.4; leftOut = 0.35; }

  if (torso) { torso.rotation.set(lean, twist, 0); torso.scale.y = 1 + breath * 0.6; }
  else hips.rotation.x = lean * 0.5;
  if (head) head.rotation.set(torso ? -lean * 0.6 : (attack < e.attackLength + recover && attack >= 0 ? Math.sin(attack * 9) * 0.35 : breath), -twist * 0.7, 0);
  if (armR) armR.rotation.set(right, 0, -0.1);
  if (armL) armL.rotation.set(left, 0, leftOut);

  // Death: topple, then sink away. A quick squash also sells each hit taken.
  const dead = e.diedAt >= 0 ? time - e.diedAt : 0;
  inner.rotation.x = -ease(clamp01(dead / 0.5)) * 1.45;
  inner.position.y = dead > 1.6 ? -(dead - 1.6) * 0.8 : 0;
  root.visible = dead < 2.8;
  const hit = Math.max(0, 1 - (time - e.hurtAt) / 0.14);
  inner.scale.y = inner.scale.x * (1 - hit * 0.05);
}
