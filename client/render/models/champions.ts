import { ball, box, cone, createFactory, glow, hoop, tube, type ModelSpec, type Shape } from './kit';

/**
 * Champion bodies. Everyone faces +z and shares one skeleton (hips, torso, head, arms, legs) so
 * that one set of animations fits all; the shapes hung on it are what make each one distinct.
 * The right arm holds whatever they fight with.
 */
interface Build { hips?: number; shoulder?: number; width?: number; torso: Shape[]; head: Shape[]; armL: Shape[]; armR: Shape[]; leg: Shape[] }

function biped({ hips = 0.8, shoulder = 1.42, width = 0.36, torso, head, armL, armR, leg }: Build): ModelSpec {
  return {
    hips: { pivot: [0, hips, 0], shapes: [box(0.42, 0.2, 0.3, 0x2b2a30)] },
    torso: { pivot: [0, 0.05, 0], parent: 'hips', shapes: torso },
    head: { pivot: [0, shoulder - hips + 0.08, 0.02], parent: 'torso', shapes: head },
    armL: { pivot: [width, shoulder - hips - 0.08, 0], parent: 'torso', shapes: armL },
    armR: { pivot: [-width, shoulder - hips - 0.08, 0], parent: 'torso', shapes: armR },
    legL: { pivot: [0.15, 0, 0], parent: 'hips', shapes: leg },
    legR: { pivot: [-0.15, 0, 0], parent: 'hips', shapes: leg },
  };
}
const leg = (length: number, cloth: number, boot: number, thick = 0.12): Shape[] => [
  tube(thick, thick * 0.85, length * 0.65, cloth, [0, -length * 0.35, 0]),
  tube(thick * 1.05, thick * 1.2, length * 0.4, boot, [0, -length * 0.78, 0]),
  box(thick * 2.1, 0.1, thick * 3.2, boot, [0, -length + 0.06, 0.07]),
];
const arm = (cloth: number, skin: number, thick = 0.095): Shape[] => [
  tube(thick * 1.15, thick, 0.34, cloth, [0, -0.16, 0]), tube(thick * 0.95, thick * 0.8, 0.28, skin, [0, -0.44, 0.03]), ball(thick * 1.15, skin, [0, -0.6, 0.05]),
];

const SKIN = 0xc98f68, PALE = 0xe6bd9a, DARK = 0x7a4d35, BRASS = 0xd9a441, STEEL = 0x8fa0a6, ROPE = 0xb59a68;

/** A broad man in a diving-bell breastplate, carrying a lock gate as a tower shield. */
const odrun = biped({
  hips: 0.82, shoulder: 1.6, width: 0.56,
  torso: [
    ball(0.52, 0x3f5a63, [0, 0.34, 0], [1.05, 0.95, 0.8]), hoop(0.42, 0.05, BRASS, [0, 0.66, 0], [Math.PI / 2, 0, 0]), hoop(0.5, 0.045, BRASS, [0, 0.14, 0], [Math.PI / 2, 0, 0]),
    hoop(0.17, 0.035, BRASS, [0, 0.36, 0.4]), ball(0.15, 0x9fd8dc, [0, 0.36, 0.36], [1, 1, 0.4]),
    tube(0.16, 0.16, 0.55, 0x6e4a2e, [0.2, 0.45, -0.42]), tube(0.16, 0.16, 0.55, 0x6e4a2e, [-0.2, 0.45, -0.42]),
  ],
  head: [
    ball(0.21, SKIN, [0, 0.16, 0]), ball(0.2, 0xd8d3c4, [0, 0.04, 0.09], [1.05, 0.95, 0.8]), cone(0.13, 0.26, 0xd8d3c4, [0, -0.13, 0.13], [Math.PI, 0, 0]),
    tube(0.23, 0.25, 0.12, 0x2f4148, [0, 0.29, 0]), tube(0.14, 0.22, 0.1, 0x2f4148, [0, 0.39, 0]), box(0.07, 0.07, 0.08, SKIN, [0, 0.15, 0.21]),
  ],
  armL: [ball(0.2, BRASS, [0.03, 0.03, 0]), ...arm(0x3f5a63, SKIN, 0.13)],
  armR: [
    ball(0.2, BRASS, [-0.03, 0.03, 0]), ...arm(0x3f5a63, SKIN, 0.13),
    box(0.92, 1.35, 0.12, 0x5c4330, [-0.12, -0.42, 0.34]), box(1, 0.12, 0.17, STEEL, [-0.12, 0.12, 0.34]), box(1, 0.12, 0.17, STEEL, [-0.12, -0.42, 0.34]), box(1, 0.12, 0.17, STEEL, [-0.12, -0.96, 0.34]),
    hoop(0.17, 0.04, BRASS, [-0.12, -0.42, 0.44]), box(0.04, 0.34, 0.04, BRASS, [-0.12, -0.42, 0.44]), box(0.34, 0.04, 0.04, BRASS, [-0.12, -0.42, 0.44]),
  ],
  leg: leg(0.82, 0x33464d, 0x4a3323, 0.17),
});

/** A tall figure in a leaded-glass gown with panes floating at her shoulders. */
const sefa = biped({
  hips: 0.92, shoulder: 1.55, width: 0.27,
  torso: [
    tube(0.2, 0.15, 0.5, 0x4a3a78, [0, 0.35, 0]), cone(0.46, 1, 0x5a4696, [0, -0.33, 0], undefined, 7), cone(0.36, 0.7, 0x8c73d9, [0, -0.2, 0.03], undefined, 7),
    hoop(0.18, 0.03, BRASS, [0, 0.12, 0], [Math.PI / 2, 0, 0]), tube(0.24, 0.17, 0.12, 0x2e2450, [0, 0.58, 0], undefined, 7),
    ...glow(box(0.26, 0.52, 0.03, 0xb9a2ff, [0.44, 0.75, -0.2], [0.2, 0.3, -0.5]), box(0.26, 0.52, 0.03, 0x8fe0ff, [-0.44, 0.75, -0.2], [0.2, -0.3, 0.5]), box(0.2, 0.42, 0.03, 0xffb0d0, [0, 1.02, -0.3], [0.3, 0, 0])),
  ],
  head: [
    ball(0.18, DARK, [0, 0.14, 0], [0.92, 1.1, 0.95]), ball(0.2, 0xece6f5, [0, 0.21, -0.05], [1, 0.95, 1]), tube(0.06, 0.13, 0.5, 0xece6f5, [0, 0, -0.18], [0.25, 0, 0]),
    ...glow(box(0.26, 0.06, 0.05, 0xb9a2ff, [0, 0.15, 0.155])),
  ],
  armL: arm(0x5a4696, DARK, 0.07),
  armR: [...arm(0x5a4696, DARK, 0.07), tube(0.03, 0.03, 1.5, 0x3a2f2a, [0, -0.45, 0.12]), hoop(0.15, 0.03, BRASS, [0, 0.42, 0.12]), ...glow(ball(0.11, 0xff9a5c, [0, 0.42, 0.12]))],
  leg: leg(0.92, 0x2e2450, 0x2a2233, 0.08),
});

/** A lanky kid in an oversized coat with a lamp-pole gun and a hat that has caught fire before. */
const wick = biped({
  hips: 0.78, shoulder: 1.36, width: 0.29,
  torso: [
    tube(0.23, 0.27, 0.56, 0xb5482f, [0, 0.27, 0]), cone(0.4, 0.55, 0x9c3a26, [0, -0.12, -0.04]), box(0.09, 0.52, 0.05, 0xf0d9a8, [0, 0.28, 0.23]),
    tube(0.25, 0.24, 0.12, 0xe8c25a, [0, 0.55, 0]), tube(0.13, 0.13, 0.4, 0x3d3a45, [0.05, 0.3, -0.3], [0, 0, 0.5]), ...glow(ball(0.08, 0xffc35c, [0.27, 0.02, 0.18])),
  ],
  head: [
    ball(0.2, PALE, [0, 0.15, 0]), ball(0.19, 0xd9622b, [0, 0.2, -0.05]), tube(0.36, 0.38, 0.04, 0x2c2a35, [0, 0.29, 0]), tube(0.16, 0.22, 0.32, 0x2c2a35, [0.02, 0.45, 0], [0, 0, -0.12]),
    tube(0.225, 0.23, 0.06, 0xe8c25a, [0, 0.33, 0]), box(0.09, 0.07, 0.04, 0x2c2a35, [0.08, 0.17, 0.18]), box(0.09, 0.07, 0.04, 0x2c2a35, [-0.08, 0.17, 0.18]), ...glow(cone(0.05, 0.14, 0xffb347, [0.06, 0.66, 0])),
  ],
  armL: arm(0xb5482f, PALE, 0.085),
  armR: [
    ...arm(0xb5482f, PALE, 0.085), tube(0.045, 0.055, 1.25, 0x4b4650, [0.03, -0.52, 0.45], [Math.PI / 2, 0, 0]), box(0.09, 0.2, 0.34, 0x6e4a2e, [0.03, -0.6, -0.12]),
    tube(0.1, 0.07, 0.22, BRASS, [0.03, -0.52, 1.1], [Math.PI / 2, 0, 0]), ...glow(ball(0.07, 0xffb347, [0.03, -0.52, 1.2])),
  ],
  leg: leg(0.78, 0x3d3a45, 0x6e4a2e, 0.095),
});

/** A crouched hunter in an oilskin hood with a long barbed gaff. */
const nerrin = biped({
  hips: 0.74, shoulder: 1.3, width: 0.31,
  torso: [
    tube(0.26, 0.19, 0.55, 0x2c5a48, [0, 0.27, 0.03], [0.18, 0, 0]), cone(0.36, 0.8, 0x1f4033, [0, 0.12, -0.18], [0.25, 0, 0], 6), hoop(0.27, 0.05, ROPE, [0, 0.3, 0.03], [Math.PI / 2 - 0.5, 0.35, 0]),
    ball(0.09, 0x5fd08a, [0.2, 0.02, 0.2]), ball(0.08, 0x5fd08a, [0.28, -0.04, 0.08]),
  ],
  head: [
    ball(0.17, SKIN, [0, 0.12, 0.05]), cone(0.27, 0.5, 0x2c5a48, [0, 0.26, -0.05], [-0.45, 0, 0], 7), hoop(0.19, 0.05, 0x1f4033, [0, 0.13, 0.05], [0.1, 0, 0]),
    box(0.24, 0.1, 0.1, 0x18302a, [0, 0.03, 0.15]), ...glow(box(0.05, 0.03, 0.03, 0x9fffc0, [0.065, 0.14, 0.2]), box(0.05, 0.03, 0.03, 0x9fffc0, [-0.065, 0.14, 0.2])),
  ],
  armL: [...arm(0x2c5a48, SKIN, 0.085), hoop(0.13, 0.03, ROPE, [0.04, -0.5, 0.05], [0, Math.PI / 2, 0])],
  armR: [
    ...arm(0x2c5a48, SKIN, 0.085), tube(0.03, 0.035, 1.9, 0x5c4330, [0, -0.55, 0.35], [Math.PI / 2, 0, 0]), cone(0.07, 0.36, STEEL, [0, -0.55, 1.45], [Math.PI / 2, 0, 0], 4),
    cone(0.04, 0.22, STEEL, [0.08, -0.55, 1.22], [-2.2, 0, 0.5], 4), cone(0.04, 0.22, STEEL, [-0.08, -0.55, 1.22], [-2.2, 0, -0.5], 4), hoop(0.05, 0.02, ROPE, [0, -0.55, 0.9]),
  ],
  leg: leg(0.74, 0x26302c, 0x18302a, 0.1),
});

/** A sturdy bell-ringer in Sunday robes with the recovered bell on a yoke. */
const iola = biped({
  hips: 0.8, shoulder: 1.42, width: 0.33,
  torso: [
    tube(0.25, 0.24, 0.55, 0xf0e6d0, [0, 0.27, 0]), cone(0.48, 0.85, 0xf0e6d0, [0, -0.28, 0]), box(0.2, 1, 0.05, 0x2f8f83, [0, 0.02, 0.29], [0.13, 0, 0]), tube(0.32, 0.28, 0.14, 0x2f8f83, [0, 0.57, 0]),
    hoop(0.25, 0.035, BRASS, [0, 0.06, 0], [Math.PI / 2, 0, 0]),
  ],
  head: [
    ball(0.19, 0x5e3a28, [0, 0.14, 0]), ball(0.13, 0x231a18, [0.14, 0.28, -0.04]), ball(0.13, 0x231a18, [-0.14, 0.28, -0.04]), ball(0.19, 0x231a18, [0, 0.2, -0.05]),
    hoop(0.24, 0.025, BRASS, [0, 0.34, -0.08], [0.35, 0, 0]),
  ],
  armL: arm(0xf0e6d0, 0x5e3a28, 0.085),
  armR: [
    ...arm(0xf0e6d0, 0x5e3a28, 0.085), tube(0.035, 0.035, 1.6, 0x5c4330, [0, -0.3, 0.14]), box(0.5, 0.06, 0.06, 0x5c4330, [-0.12, 0.48, 0.14]),
    tube(0.09, 0.24, 0.34, BRASS, [-0.28, 0.26, 0.14]), hoop(0.24, 0.035, 0xf2c766, [-0.28, 0.09, 0.14], [Math.PI / 2, 0, 0]), ball(0.07, 0x5c4330, [-0.28, 0.07, 0.14]),
  ],
  leg: leg(0.8, 0xcfc2a5, 0x5c4330, 0.1),
});

const fallback = iola;
const factories = Object.fromEntries(Object.entries({ odrun, sefa, wick, nerrin, iola }).map(([id, spec]) => [id, createFactory(spec, 1.12)]));
export const createChampionModel = (id: string) => (factories[id] ?? (factories[id] = createFactory(fallback, 1.12)))();
