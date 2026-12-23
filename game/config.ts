/**
 * Global tuning knobs. Anything that affects how the whole game feels lives here;
 * anything specific to one champion lives in that champion's own file.
 * Distances are world units, times are seconds.
 */
export const TICK_RATE = 30;
export const TICK = 1 / TICK_RATE;
export const TEAM_SIZE = 3;
export const MAX_LEVEL = 18;
export const INVENTORY_SLOTS = 6;

export const ECONOMY = {
  startingGold: 600,
  passiveGoldPerSecond: 2.4,
  passiveGoldStart: 25,
  sellRatio: 0.7,
  championKill: 300,
  firstBloodBonus: 100,
  assistPool: 160,
  towerTeamGold: 200,
  xpShareRadius: 1300,
  assistWindow: 10,
};

export const WAVES = {
  firstWaveAt: 20,
  interval: 28,
  meleePerWave: 3,
  casterPerWave: 3,
  /** A siege minion joins every Nth wave. */
  siegeEvery: 3,
  /** Minions get this much stronger for each minute played. */
  growthPerMinute: 0.07,
  /** Extra damage minions deal to buildings per minute, so matches always reach an end. */
  siegePerMinute: 0.12,
};

export const RECALL_SECONDS = 7;
export const FOUNTAIN = { healRadius: 520, shopRadius: 850, healPerSecond: 0.09, enemyDamagePerSecond: 900 };

/** Seconds spent dead at a given level; stretches as the match goes on. */
export const respawnSeconds = (level: number, matchTime: number) =>
  5 + level * 1.5 + Math.min(12, matchTime / 90);

/** XP needed to go from `level` to `level + 1`. */
export const xpToNext = (level: number) => 130 + level * 75;

/** Armor and ward share one formula: 100 points halves incoming damage. */
export const mitigation = (resist: number) => (resist >= 0 ? 100 / (100 + resist) : 2 - 100 / (100 - resist));
