import { ball, box, cone, createFactory, glow, hoop, tube, type Model, type ModelSpec, type Shape } from './kit';

export const TEAM_COLOR = [0x2fa9bd, 0xe0602f, 0x9a8f6a];
export const TEAM_LIGHT = [0x8ff0ee, 0xffb066, 0xfff0b0];
const WOOD = 0x6e4a2e, STONE = 0xb9ad96, DARK_STONE = 0x857b6a, BRASS = 0xd9a441, STEEL = 0x8fa0a6;

const stub = (color: number): Shape[] => [tube(0.09, 0.1, 0.26, color, [0, -0.13, 0]), box(0.18, 0.08, 0.26, 0x3a2f28, [0, -0.26, 0.04])];

/** Little barrel-bodied crew with a mop, or a lantern on a stick. */
function crew(team: number, caster: boolean): ModelSpec {
  const cloth = TEAM_COLOR[team], light = TEAM_LIGHT[team];
  return {
    hips: { pivot: [0, 0.3, 0], shapes: [tube(0.2, 0.22, 0.12, 0x3a2f28)] },
    torso: { pivot: [0, 0.05, 0], parent: 'hips', shapes: [ball(0.3, caster ? 0xe8dcc0 : WOOD, [0, 0.24, 0], [1, 1.05, 0.9]), hoop(0.29, 0.035, STEEL, [0, 0.12, 0], [Math.PI / 2, 0, 0]), hoop(0.27, 0.05, cloth, [0, 0.38, 0], [Math.PI / 2, 0, 0])] },
    head: { pivot: [0, 0.52, 0], parent: 'torso', shapes: [
      ball(0.17, 0xe0b48c, [0, 0.08, 0]), ...(caster ? [cone(0.24, 0.42, cloth, [0, 0.3, -0.02], [-0.15, 0, 0])] : [ball(0.19, cloth, [0, 0.14, -0.02], [1, 0.8, 1]), box(0.08, 0.06, 0.2, cloth, [0, 0.12, -0.2])]),
    ] },
    armL: { pivot: [0.3, 0.34, 0], parent: 'torso', shapes: [tube(0.06, 0.06, 0.28, cloth, [0, -0.13, 0])] },
    armR: { pivot: [-0.3, 0.34, 0], parent: 'torso', shapes: caster
      ? [tube(0.06, 0.06, 0.28, cloth, [0, -0.13, 0]), tube(0.025, 0.025, 0.95, WOOD, [0, 0, 0.12]), ...glow(ball(0.12, light, [0, 0.5, 0.12])), hoop(0.13, 0.02, BRASS, [0, 0.5, 0.12])]
      : [tube(0.06, 0.06, 0.28, cloth, [0, -0.13, 0]), tube(0.03, 0.03, 0.8, WOOD, [0, -0.24, 0.3], [Math.PI / 2, 0, 0]), box(0.26, 0.16, 0.16, STEEL, [0, -0.24, 0.7])] },
    legL: { pivot: [0.12, 0, 0], parent: 'hips', shapes: stub(0x3a2f28) },
    legR: { pivot: [-0.12, 0, 0], parent: 'hips', shapes: stub(0x3a2f28) },
  };
}

const siege = (team: number): ModelSpec => ({
  hips: { pivot: [0, 0.36, 0], shapes: [box(0.8, 0.18, 1.1, WOOD), box(0.86, 0.08, 0.2, TEAM_COLOR[team], [0, 0.1, 0.42]), box(0.86, 0.08, 0.2, TEAM_COLOR[team], [0, 0.1, -0.42])] },
  armR: { pivot: [0, 0.3, -0.05], parent: 'hips', shapes: [tube(0.26, 0.32, 0.8, 0x4a4f55, [0, 0.16, 0.12], [0.75, 0, 0], 10), hoop(0.28, 0.06, BRASS, [0, 0.42, 0.38], [0.75 + Math.PI / 2, 0, 0]), ...glow(ball(0.17, TEAM_LIGHT[team], [0, 0.44, 0.4]))] },
  wheelF: { pivot: [0, -0.06, 0.34], parent: 'hips', shapes: [tube(0.3, 0.3, 0.12, 0x4a3323, [0.46, 0, 0], [0, 0, Math.PI / 2], 9), tube(0.3, 0.3, 0.12, 0x4a3323, [-0.46, 0, 0], [0, 0, Math.PI / 2], 9), box(0.98, 0.1, 0.1, BRASS)] },
  wheelB: { pivot: [0, -0.06, -0.34], parent: 'hips', shapes: [tube(0.3, 0.3, 0.12, 0x4a3323, [0.46, 0, 0], [0, 0, Math.PI / 2], 9), tube(0.3, 0.3, 0.12, 0x4a3323, [-0.46, 0, 0], [0, 0, Math.PI / 2], 9), box(0.98, 0.1, 0.1, BRASS)] },
});

/** A hill of moss that turns out to be a toad. */
const mudback: ModelSpec = {
  hips: { pivot: [0, 0.35, 0], shapes: [ball(0.72, 0x5f6b3a, [0, 0.2, -0.1], [1.1, 0.8, 1.1]), ball(0.4, 0x7d8a48, [0.2, 0.6, -0.3], [1, 0.5, 1]), ball(0.3, 0x8a9a50, [-0.3, 0.62, -0.05], [1, 0.5, 1]), cone(0.1, 0.26, 0xc65b4a, [-0.25, 0.85, -0.2]), cone(0.13, 0.3, 0xd9705c, [0.15, 0.86, -0.35])] },
  head: { pivot: [0, 0.2, 0.55], parent: 'hips', shapes: [ball(0.46, 0x6c7841, [0, 0, 0], [1.25, 0.75, 0.9]), box(0.9, 0.05, 0.3, 0x3a3f22, [0, -0.08, 0.26]), ball(0.13, 0x7d8a48, [0.3, 0.3, 0.05]), ball(0.13, 0x7d8a48, [-0.3, 0.3, 0.05]), ...glow(ball(0.08, 0xffd75c, [0.32, 0.34, 0.12]), ball(0.08, 0xffd75c, [-0.32, 0.34, 0.12]))] },
  legL: { pivot: [0.6, 0, 0.1], parent: 'hips', shapes: [ball(0.26, 0x5f6b3a, [0.05, -0.1, 0]), box(0.34, 0.1, 0.44, 0x4a5430, [0.08, -0.3, 0.12])] },
  legR: { pivot: [-0.6, 0, 0.1], parent: 'hips', shapes: [ball(0.26, 0x5f6b3a, [-0.05, -0.1, 0]), box(0.34, 0.1, 0.44, 0x4a5430, [-0.08, -0.3, 0.12])] },
};

/** A drowned ram the size of a cottage, still wearing the bell it was named for. */
const bellwether: ModelSpec = {
  hips: { pivot: [0, 1, 0], shapes: [ball(0.95, 0x5a7a80, [0, 0.25, -0.2], [0.95, 0.9, 1.3]), ball(0.5, 0x7fa09c, [0.4, 0.75, -0.5]), ball(0.55, 0x7fa09c, [-0.35, 0.8, -0.1]), ball(0.45, 0x8fb0a8, [0.15, 0.95, 0.3]), ball(0.45, 0x7fa09c, [0, 0.75, -1])] },
  head: { pivot: [0, 0.55, 1.05], parent: 'hips', shapes: [
    ball(0.42, 0x2f3b42, [0, 0, 0.2], [0.8, 0.9, 1.25]), hoop(0.36, 0.13, 0xd8c9a0, [0.45, 0.18, 0], [0, Math.PI / 2 + 0.35, 0], 5), hoop(0.36, 0.13, 0xd8c9a0, [-0.45, 0.18, 0], [0, Math.PI / 2 - 0.35, 0], 5),
    tube(0.14, 0.32, 0.42, BRASS, [0, -0.72, 0]), hoop(0.32, 0.05, 0xf2c766, [0, -0.93, 0], [Math.PI / 2, 0, 0]), ...glow(ball(0.07, 0x8ff0ee, [0.2, 0.1, 0.55]), ball(0.07, 0x8ff0ee, [-0.2, 0.1, 0.55])),
  ] },
  legL: { pivot: [0.5, -0.1, 0.5], parent: 'hips', shapes: [tube(0.2, 0.15, 0.95, 0x3b5056, [0, -0.45, 0]), tube(0.2, 0.15, 0.95, 0x3b5056, [0, -0.45, -1.4])] },
  legR: { pivot: [-0.5, -0.1, 0.5], parent: 'hips', shapes: [tube(0.2, 0.15, 0.95, 0x3b5056, [0, -0.45, 0]), tube(0.2, 0.15, 0.95, 0x3b5056, [0, -0.45, -1.4])] },
};

/** Lighthouses: striped shaft, gallery, lamp room, cap. */
function lighthouse(team: number, h: number, w: number): ModelSpec {
  const band = TEAM_COLOR[team], light = TEAM_LIGHT[team], shaft: Shape[] = [];
  const steps = 5;
  for (let i = 0; i < steps; i++) {
    const r0 = w * (1 - i * 0.09), r1 = w * (1 - (i + 1) * 0.09);
    shaft.push(tube(r1, r0, h / steps, i % 2 ? band : 0xece2cb, [0, 0.35 + (h / steps) * (i + 0.5), 0], undefined, 12));
  }
  const top = 0.35 + h, r = w * 0.55;
  return {
    base: { pivot: [0, 0, 0], shapes: [
      tube(w * 1.45, w * 1.7, 0.3, DARK_STONE, [0, 0.12, 0], undefined, 10), tube(w * 1.2, w * 1.4, 0.24, STONE, [0, 0.33, 0], undefined, 10), ...shaft,
      box(w * 0.55, w * 0.9, 0.12, WOOD, [0, 0.35 + w * 0.45, w * 0.95]), box(w * 0.7, 0.1, 0.2, STONE, [0, 0.4 + w * 0.9, w * 0.95]),
      tube(w * 0.95, w * 0.7, 0.16, DARK_STONE, [0, top, 0], undefined, 12), hoop(w * 0.88, 0.035, BRASS, [0, top + 0.3, 0], [Math.PI / 2, 0, 0]),
      ...Array.from({ length: 8 }, (_, i) => tube(0.025, 0.025, 0.3, BRASS, [Math.cos(i * 0.785) * w * 0.88, top + 0.18, Math.sin(i * 0.785) * w * 0.88])),
      ...Array.from({ length: 6 }, (_, i) => tube(0.035, 0.035, w, 0x3a3f45, [Math.cos(i * 1.047) * r, top + w * 0.5, Math.sin(i * 1.047) * r])),
      cone(r * 1.5, w * 0.75, band, [0, top + w * 1.35, 0], undefined, 10), ball(0.09, BRASS, [0, top + w * 1.8, 0]),
    ] },
    lamp: { pivot: [0, top + w * 0.5, 0], shapes: glow(tube(r * 0.72, r * 0.72, w * 0.72, light, undefined, undefined, 10)) },
  };
}
const rubble: ModelSpec = { base: { pivot: [0, 0, 0], shapes: [
  tube(1.1, 1.4, 0.3, DARK_STONE, [0, 0.12, 0], undefined, 10), tube(0.8, 0.95, 0.7, 0xece2cb, [0.05, 0.5, 0], [0.05, 0, 0.08], 9),
  box(0.5, 0.4, 0.5, STONE, [0.9, 0.25, 0.7], [0.4, 0.7, 0.2]), box(0.4, 0.35, 0.6, 0xd6cab0, [-0.9, 0.2, 0.5], [0.2, 1.2, 0.5]), box(0.6, 0.3, 0.4, STONE, [0.3, 0.25, -1.1], [0.6, 0.2, 0.1]), cone(0.6, 0.5, 0x5a5650, [-0.7, 0.3, -0.7], [1.9, 0.4, 0]),
] } };

const cache = new Map<string, () => Model>();
export function createUnitModel(model: string, team: number): Model {
  const key = `${model}${team}`;
  let factory = cache.get(key);
  if (!factory) cache.set(key, factory = build(model, team));
  return factory();
}
function build(model: string, team: number) {
  switch (model) {
    case 'melee': return createFactory(crew(team, false), 1.05);
    case 'caster': return createFactory(crew(team, true), 1.05);
    case 'siege': return createFactory(siege(team), 1.1);
    case 'mudback': return createFactory(mudback, 1.05);
    case 'bellwether': return createFactory(bellwether, 1.1);
    case 'tower': return createFactory(lighthouse(team, 2.7, 0.75));
    case 'beacon': return createFactory(lighthouse(team, 4.6, 1.45));
    default: return createFactory(rubble);
  }
}
