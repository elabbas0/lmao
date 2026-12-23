import type { RigOptions } from './rig';

/** Source file, size and joint positions for every humanoid. See `npm run art`. */
export interface CastEntry extends RigOptions { source: string; triangles: number; texture: number }

const sided = (map: Record<string, string>, pattern: RegExp) => (name: string) => {
  const m = name.match(pattern);
  if (!m) return null;
  const { part, l, r } = m.groups as Record<string, string | undefined>, key = part ? map[part] : undefined;
  return key ? (l ? `${key}_l` : r ? `${key}_r` : key) : null;
};

export const CAST: Record<string, CastEntry> = {
  odrun: {
    source: 'knight-lp-pbr-ver-8dec6308', height: 2.35, triangles: 11000, texture: 1024, rigidBelow: 0.2, drop: /Object_0\b/,
    landmarks: { pelvis: [0, 0.53, 0.02], neck: [0, 0.83, 0.02], head: [0, 0.87, 0.03], shoulder: [0.14, 0.77, 0.01], elbow: [0.185, 0.62, 0.005], wrist: [0.215, 0.5, 0.02], knuckle: [0.228, 0.45, 0.03], hip: [0.068, 0.5, 0.01], knee: [0.085, 0.27, 0.015], ankle: [0.102, 0.075, -0.02], toe: [0.102, 0.02, 0.06] },
  },
  nerrin: {
    source: 'female-knight-model-28f5b2cf', height: 2.15, triangles: 11000, texture: 1024, rigidBelow: 0.2,
    landmarks: { pelvis: [0, 0.54, 0], neck: [0, 0.83, 0], head: [0, 0.87, 0.01], shoulder: [0.118, 0.79, -0.01], elbow: [0.19, 0.66, -0.02], wrist: [0.25, 0.56, 0.01], knuckle: [0.268, 0.505, 0.025], hip: [0.055, 0.51, 0], knee: [0.055, 0.29, 0.015], ankle: [0.055, 0.06, -0.015], toe: [0.055, 0.02, 0.05] },
  },
  iola: {
    source: 'herbalist-8328d738', height: 2.05, triangles: 10000, texture: 1024, rigidBelow: 0.12,
    landmarks: {
      pelvis: [0.02, 0.54, 0.03], neck: [0, 0.82, 0.01], head: [-0.01, 0.87, 0.035],
      shoulder: [0.105, 0.765, 0], elbow: [0.165, 0.675, 0], wrist: [0.055, 0.655, 0.1], knuckle: [0.01, 0.65, 0.13], hip: [0.075, 0.5, 0.01], knee: [0.072, 0.3, 0.0], ankle: [0.075, 0.08, -0.06], toe: [0.08, 0.02, 0.02],
      right: { shoulder: [-0.085, 0.77, 0.02], elbow: [-0.145, 0.7, 0.02], wrist: [-0.165, 0.665, 0.09], knuckle: [-0.17, 0.63, 0.11], hip: [-0.04, 0.5, 0.05], knee: [-0.05, 0.3, 0.115], ankle: [-0.045, 0.08, 0.12], toe: [-0.045, 0.02, 0.2] },
    },
  },
  sefa: {
    source: 'witch-girl-959f922d', height: 2.3, triangles: 13000, texture: 1024,
    mapJoint: sided({ Waist: 'pelvis', Back: 'spine_02', Chest: 'spine_03', Neck: 'neck_01', TopOfHead: 'Head', Hip: 'thigh', Knee: 'calf', Heel: 'foot', Ball: 'ball', Collar: 'clavicle', Shoulder: 'upperarm', Elbow: 'lowerarm', Wrist: 'hand', MFinger: 'middle_01', Index: 'index_01', Ring: 'ring_01', Pinky: 'pinky_01', Thumb: 'thumb_01' },
      /^(?<part>Waist|Back|Chest|Neck|TopOfHead|Hip|Knee|Heel|Ball|Collar|Shoulder|Elbow|Wrist|MFinger|Index|Ring|Pinky|Thumb)_?(?:(?<l>L1?(?=_))|(?<r>R1?(?=_)))?_?0\d+$/),
  },
  wick: {
    source: 'elf-guard-baea8e0f', height: 2.1, triangles: 8700, texture: 1024, drop: /weapon/,
    mapJoint: sided({ Pelvis: 'pelvis', Spine: 'spine_01', Spine1: 'spine_03', Neck: 'neck_01', Head: 'Head', Clavicle: 'clavicle', UpperArm: 'upperarm', Forearm: 'lowerarm', Hand: 'hand', Finger0: 'thumb_01', Finger1: 'index_01', Finger2: 'middle_01', Finger3: 'ring_01', Finger4: 'pinky_01', Thigh: 'thigh', Calf: 'calf', Foot: 'foot', Toe0: 'ball' },
      /^Bip001 (?:(?<l>L) |(?<r>R) )?(?<part>Pelvis|Spine1?|Neck|Head|Clavicle|UpperArm|Forearm|Hand|Finger[0-4]|Thigh|Calf|Foot|Toe0)_0\d+$/),
  },
  melee: {
    source: 'the-cartoon-knight-free-download-33fefd6d', height: 1.3, fingers: false, triangles: 2600, texture: 512, drop: /Sword/,
    mapJoint: sided({ Hips: 'pelvis', Spine: 'spine_01', Chest: 'spine_03', Neck: 'neck_01', Head: 'Head', shoulder: 'clavicle', upper_arm: 'upperarm', forearm: 'lowerarm', hand: 'hand', 'thumb.def.001': 'thumb_01', 'fingers.def.01': 'middle_01', 'fingers.def.02': 'middle_02', thigh: 'thigh', shin: 'calf', foot: 'foot', toe: 'ball' },
      /^(?<part>Hips|Spine|Chest|Neck|Head|shoulder|upper_arm|forearm|hand|thumb\.def\.001|fingers\.def\.0[12]|thigh|shin|foot|toe)(?:\.(?:(?<l>L)|(?<r>R)))?_0\d+$/),
  },
  caster: {
    source: 'small-knight-c68a7374', height: 1.35, fingers: false, triangles: 2200, texture: 512, drop: /Sword/, rigidBelow: 0.3,
    landmarks: { pelvis: [0, 0.2, 0.05], neck: [0, 0.45, 0.03], head: [0, 0.5, 0.03], shoulder: [0.1, 0.4, 0.02], elbow: [0.16, 0.32, 0.01], wrist: [0.22, 0.24, 0.03], knuckle: [0.27, 0.18, 0.05], hip: [0.06, 0.17, 0.05], knee: [0.08, 0.1, 0.055], ankle: [0.095, 0.045, 0.045], toe: [0.095, 0.015, 0.08] },
  },
  ogre: {
    source: 'fire-branded-ogre-39cbab6f', height: 4.4, fingers: false, triangles: 9000, texture: 1024, rigidBelow: 0.22,
    landmarks: {
      pelvis: [0.035, 0.44, 0.0], neck: [0.035, 0.76, 0.04], head: [0.035, 0.82, 0.07], shoulder: [0.22, 0.74, -0.03], elbow: [0.32, 0.57, -0.03], wrist: [0.37, 0.41, 0.01], knuckle: [0.385, 0.34, 0.03], hip: [0.125, 0.4, 0.0], knee: [0.145, 0.23, 0.02], ankle: [0.15, 0.07, -0.02], toe: [0.16, 0.02, 0.11],
      right: { shoulder: [-0.15, 0.74, -0.03], elbow: [-0.25, 0.57, -0.03], wrist: [-0.3, 0.41, 0.01], knuckle: [-0.315, 0.34, 0.03] },
    },
  },
  golem: {
    source: 'idle-animation-golem-d897a9c6', height: 2.5, fingers: false, triangles: 2400, texture: 1024, limbs: { arm: 0.5, leg: 0.8 },
    mapJoint: sided({ pelvis: 'pelvis', Body_1: 'spine_01', Body_2: 'spine_03', head: 'Head', shoulder: 'upperarm', hand: 'hand', leg: 'thigh', knee: 'calf', foot: 'foot', toe: 'ball' },
      /B_(?<part>pelvis|Body_[12]|head|shoulder|hand|leg|knee|foot|toe)(?:_(?:(?<l>L)|(?<r>R)))?_0\d+$/),
  },
};
