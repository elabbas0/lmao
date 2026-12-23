import { distToSegment, type Vec } from './math';

/**
 * The Vale: one paved lane between two strongholds, jungle paths on either side and a river
 * across the middle. Only the west half is authored; `mirror` produces the east.
 */
export type Team = 0 | 1 | 2;
export const TIDE: Team = 0;
export const EMBER: Team = 1;
export const NEUTRAL: Team = 2;
export const TEAM_NAMES = ['Tide', 'Ember', 'Neutral'] as const;
export const enemyOf = (team: Team): Team => (team === TIDE ? EMBER : TIDE);

export const MAP = { width: 10000, height: 4400, laneY: 2200 };

/** Land is a union of thick line segments. Everything else is cliff and forest. */
interface Capsule { a: Vec; b: Vec; r: number }
interface Rock { x: number; y: number; r: number }
interface Rect { x: number; y: number; w: number; h: number }

const mirrorX = (v: Vec): Vec => ({ x: MAP.width - v.x, y: v.y });
const flipY = (v: Vec): Vec => ({ x: v.x, y: MAP.height - v.y });

const westLand: Capsule[] = [
  { a: { x: 820, y: 2200 }, b: { x: 1050, y: 2200 }, r: 830 },          // stronghold
  { a: { x: 900, y: 2200 }, b: { x: 5000, y: 2200 }, r: 500 },          // lane
];
/** Authored for the north side, then flipped to the south. */
const westPaths: Capsule[] = [
  { a: { x: 1300, y: 1700 }, b: { x: 2350, y: 1080 }, r: 230 },
  { a: { x: 2350, y: 1080 }, b: { x: 3500, y: 830 }, r: 300 },
  { a: { x: 3500, y: 830 }, b: { x: 5000, y: 760 }, r: 280 },
  { a: { x: 3150, y: 900 }, b: { x: 3050, y: 2000 }, r: 190 },
  { a: { x: 5000, y: 800 }, b: { x: 5000, y: 2000 }, r: 210 },
];
const paths = westPaths.flatMap((c) => [c, { a: flipY(c.a), b: flipY(c.b), r: c.r }]);
export const LAND: Capsule[] = [...westLand, ...paths].flatMap((c) => [
  c, { a: mirrorX(c.a), b: mirrorX(c.b), r: c.r },
]);

const quarterRocks: Rock[] = [
  { x: 2350, y: 1080, r: 85 },
  { x: 4350, y: 1790, r: 95 },
  { x: 4120, y: 700, r: 80 },
];
export const ROCKS: Rock[] = quarterRocks.flatMap((r) =>
  [r, flipY(r), mirrorX(r), flipY(mirrorX(r))].map((v) => ({ ...v, r: r.r })));

const quarterReeds: Rect[] = [
  { x: 3500, y: 1730, w: 480, h: 150 },
  { x: 4560, y: 1740, w: 300, h: 140 },
  { x: 2960, y: 1330, w: 190, h: 260 },
  { x: 4560, y: 560, w: 300, h: 170 },
];
/** Tall brush: units inside can only be seen by enemies standing in the same patch. */
export const REEDS: Rect[] = quarterReeds.flatMap((r) => {
  const south = { ...r, y: MAP.height - r.y - r.h };
  const east = (q: Rect) => ({ ...q, x: MAP.width - q.x - q.w });
  return [r, south, east(r), east(south)];
});

/** Index of the reed patch at a point, or -1 when standing in the open. */
export function reedAt(p: Vec) {
  for (let i = 0; i < REEDS.length; i++) {
    const r = REEDS[i];
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return i;
  }
  return -1;
}

const forTeam = (team: Team, v: Vec): Vec => (team === TIDE ? v : { x: MAP.width - v.x, y: MAP.height - v.y });

export const fountain = (team: Team) => forTeam(team, { x: 420, y: 2200 });
export const minionSpawn = (team: Team) => forTeam(team, { x: 1650, y: 2200 });
export const spawnPoint = (team: Team, slot: number) => forTeam(team, { x: 470, y: 2040 + (slot % 3) * 160 });

/** Ordered from the front line back to the heart crystal: each falls only after the one before it. */
export const structures = (team: Team) => [
  { kind: 'tower' as const, ...forTeam(team, { x: 3850, y: 2010 }) },
  { kind: 'tower' as const, ...forTeam(team, { x: 2450, y: 2390 }) },
  { kind: 'beacon' as const, ...forTeam(team, { x: 1230, y: 2200 }) },
];

export const CAMPS = [
  { type: 'golem' as const, x: 3550, y: 780 },
  { type: 'golem' as const, x: 6450, y: 780 },
  { type: 'golem' as const, x: 3550, y: 3620 },
  { type: 'golem' as const, x: 6450, y: 3620 },
  { type: 'ogre' as const, x: 5000, y: 660 },
];

/** Signed distance to the forest wall: positive on open ground, negative inside it. */
export function landDistance(p: Vec) {
  let best = -Infinity;
  for (const c of LAND) best = Math.max(best, c.r - distToSegment(p, c.a, c.b));
  return best;
}

/** Same idea, but also accounts for rocks standing on the land. */
export function walkDistance(p: Vec) {
  let best = landDistance(p);
  for (const r of ROCKS) best = Math.min(best, Math.hypot(p.x - r.x, p.y - r.y) - r.r);
  return best;
}
