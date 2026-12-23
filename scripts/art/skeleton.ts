import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Document, Node } from '@gltf-transform/core';

/** The shared humanoid. Every character uses these joints, so every character can play every clip. */
export const FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb'];
const side = (s: 'l' | 'r'): [string, string][] => [
  [`clavicle_${s}`, 'spine_03'], [`upperarm_${s}`, `clavicle_${s}`], [`lowerarm_${s}`, `upperarm_${s}`], [`hand_${s}`, `lowerarm_${s}`],
  ...FINGERS.flatMap((f) => [1, 2, 3].map((n): [string, string] => [`${f}_0${n}_${s}`, n === 1 ? `hand_${s}` : `${f}_0${n - 1}_${s}`])),
  [`thigh_${s}`, 'pelvis'], [`calf_${s}`, `thigh_${s}`], [`foot_${s}`, `calf_${s}`], [`ball_${s}`, `foot_${s}`],
];
/** [joint, parent], parents first. */
export const JOINTS: [string, string | null][] = [
  ['root', null], ['pelvis', 'root'], ['spine_01', 'pelvis'], ['spine_02', 'spine_01'], ['spine_03', 'spine_02'], ['neck_01', 'spine_03'], ['Head', 'neck_01'],
  ...side('l'), ...side('r'),
];
export const PARENT = Object.fromEntries(JOINTS) as Record<string, string | null>;
/** The joint each bone points at, which fixes its direction when the skeleton is fitted to a new body. */
export const AIM: Record<string, string> = {
  pelvis: 'spine_01', spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', neck_01: 'Head',
  ...Object.fromEntries(['l', 'r'].flatMap((s) => [
    ['clavicle', 'upperarm'], ['upperarm', 'lowerarm'], ['lowerarm', 'hand'], ['hand', 'middle_01'], ['thigh', 'calf'], ['calf', 'foot'], ['foot', 'ball'],
    ...FINGERS.flatMap((f) => [[`${f}_01`, `${f}_02`], [`${f}_02`, `${f}_03`]]),
  ].map(([a, b]) => [`${a}_${s}`, `${b}_${s}`]))),
};

export type Pose = Record<string, { p: Vector3; q: Quaternion }>;

/** World position and rotation of every named node, for the nodes' current transforms. */
export function readPose(doc: Document, rename: (name: string) => string = (n) => n): Pose {
  const pose: Pose = {}, p = new Vector3(), q = new Quaternion(), s = new Vector3();
  const visit = (node: Node, parent: Matrix4) => {
    const m = new Matrix4().compose(new Vector3(...node.getTranslation()), new Quaternion(...node.getRotation()), new Vector3(...node.getScale())).premultiply(parent);
    m.decompose(p, q, s);
    pose[rename(node.getName())] = { p: p.clone(), q: q.clone() };
    node.listChildren().forEach((c) => visit(c, m));
  };
  doc.getRoot().listScenes()[0].listChildren().forEach((n) => visit(n, new Matrix4()));
  return pose;
}

/** Rigify-style names used by the first animation library, mapped onto the shared skeleton. */
export function fromRigify(name: string) {
  const n = name.replace(/^DEF-/, ''), s = n.endsWith('.L') ? '_l' : n.endsWith('.R') ? '_r' : '', base = s ? n.slice(0, -2) : n;
  const plain: Record<string, string> = { hips: 'pelvis', 'spine.001': 'spine_01', 'spine.002': 'spine_02', 'spine.003': 'spine_03', neck: 'neck_01', head: 'Head', shoulder: 'clavicle', upper_arm: 'upperarm', forearm: 'lowerarm', hand: 'hand', thigh: 'thigh', shin: 'calf', foot: 'foot', toe: 'ball' };
  if (plain[base]) return plain[base] + s;
  const finger = base.match(/^(?:f_)?(index|middle|ring|pinky|thumb)\.(0\d)$/);
  return finger ? `${finger[1]}_${finger[2]}${s}` : n;
}
