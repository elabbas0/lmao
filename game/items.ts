import type { Sim } from './sim/sim';
import type { Champion, Unit } from './sim/unit';
import type { Stats } from './stats';

/**
 * How to add an item: add one entry to `list` (cost is the full price, `from` lists its parts) and an icon
 * recipe in `scripts/art/icons.ts`. The shop, build tree, tooltips, bots and netcode read everything from here.
 */
export type Tier = 'consumable' | 'starter' | 'basic' | 'boots' | 'epic' | 'legendary';
export type Tag = 'attack' | 'crit' | 'speed' | 'lifesteal' | 'pierce' | 'power' | 'mana' | 'haste' | 'health' | 'armor' | 'ward' | 'move';

/** Special effects. Each item's effect counts once, however many copies you carry. */
export interface ItemEffect {
  name: string;
  description: string;
  /** Runs four times a second while alive. */
  onTick?(sim: Sim, self: Champion): void;
  onAttack?(sim: Sim, self: Champion, target: Unit, damage: number): void;
  onAbilityDamage?(sim: Sim, self: Champion, target: Unit): void;
  onCast?(sim: Sim, self: Champion): void;
  /** After losing health. `attack` is true for basic attacks. */
  onHurt?(sim: Sim, self: Champion, source: Unit, attack: boolean): void;
}
export interface ItemDef {
  id: string; name: string; tier: Tier; cost: number;
  stats: Partial<Stats>;
  from?: string[];
  effect?: ItemEffect;
  /** Consumed on use: restores this much over time. */
  drink?: { health?: number; mana?: number; seconds: number };
}

/** True at most once every `seconds`, per champion and key. */
function ready(sim: Sim, self: Champion, key: string, seconds: number) {
  if (sim.now < (self.memo[key] ?? 0)) return false;
  self.memo[key] = sim.now + seconds;
  return true;
}
const quiet = { quiet: true };

const list: ItemDef[] = [
  // ---------------------------------------------------------------- consumables and starters
  { id: 'redVial', name: 'Red Vial', tier: 'consumable', cost: 50, stats: {}, drink: { health: 130, seconds: 10 } },
  { id: 'blueFlask', name: 'Blue Flask', tier: 'consumable', cost: 50, stats: {}, drink: { mana: 120, seconds: 10 } },
  { id: 'squireBlade', name: 'Squire\'s Blade', tier: 'starter', cost: 450, stats: { attack: 9, maxHp: 80, lifesteal: 0.03 } },
  { id: 'squireShield', name: 'Squire\'s Shield', tier: 'starter', cost: 450, stats: { maxHp: 120, hpRegen: 1 },
    effect: { name: 'Sturdy', description: 'Recover 6 health when hit by a basic attack.', onHurt(_sim, self, _source, attack) { if (attack && !self.dead) self.hp = Math.min(self.stats.maxHp, self.hp + 6); } } },
  { id: 'apprenticeRing', name: 'Apprentice\'s Ring', tier: 'starter', cost: 450, stats: { power: 18, maxHp: 70, manaRegen: 1 } },

  // ---------------------------------------------------------------- basic components
  { id: 'dagger', name: 'Balanced Dagger', tier: 'basic', cost: 300, stats: { bonusAttackSpeed: 0.12 } },
  { id: 'longsword', name: 'Iron Longsword', tier: 'basic', cost: 350, stats: { attack: 10 } },
  { id: 'fightersAxe', name: 'Fighter\'s Axe', tier: 'basic', cost: 875, stats: { attack: 25 } },
  { id: 'greatsword', name: 'Greatsword', tier: 'basic', cost: 1300, stats: { attack: 40 } },
  { id: 'luckyRing', name: 'Gambler\'s Ring', tier: 'basic', cost: 600, stats: { crit: 0.15 } },
  { id: 'tome', name: 'Worn Tome', tier: 'basic', cost: 400, stats: { power: 20 } },
  { id: 'wand', name: 'Crystal Wand', tier: 'basic', cost: 850, stats: { power: 40 } },
  { id: 'greatStaff', name: 'Gnarled Staff', tier: 'basic', cost: 1250, stats: { power: 60 } },
  { id: 'azureShard', name: 'Azure Shard', tier: 'basic', cost: 350, stats: { maxMana: 250 } },
  { id: 'crimsonShard', name: 'Crimson Shard', tier: 'basic', cost: 400, stats: { maxHp: 150 } },
  { id: 'jerkin', name: 'Leather Jerkin', tier: 'basic', cost: 300, stats: { armor: 15 } },
  { id: 'wardedCloak', name: 'Warded Cloak', tier: 'basic', cost: 400, stats: { ward: 22 } },
  { id: 'mossPhial', name: 'Moss Phial', tier: 'basic', cost: 300, stats: { hpRegen: 1.5 } },
  { id: 'boots', name: 'Worn Boots', tier: 'boots', cost: 300, stats: { moveSpeed: 25 } },

  // ---------------------------------------------------------------- epic components
  { id: 'thirstingKris', name: 'Thirsting Kris', tier: 'epic', cost: 900, from: ['longsword'], stats: { attack: 15, lifesteal: 0.08 } },
  { id: 'raidersHatchet', name: 'Raider\'s Hatchet', tier: 'epic', cost: 1100, from: ['longsword', 'crimsonShard'], stats: { attack: 20, maxHp: 200 } },
  { id: 'duelistsKnife', name: 'Duelist\'s Knife', tier: 'epic', cost: 1100, from: ['dagger', 'luckyRing'], stats: { bonusAttackSpeed: 0.18, crit: 0.15 } },
  { id: 'boneSpike', name: 'Serrated Bone', tier: 'epic', cost: 1050, from: ['longsword', 'longsword'], stats: { attack: 25, pierce: 10 } },
  { id: 'huntersBow', name: 'Hunter\'s Bow', tier: 'epic', cost: 950, from: ['dagger', 'dagger'], stats: { bonusAttackSpeed: 0.28 },
    effect: { name: 'Barbs', description: 'Basic attacks deal 12 bonus magic damage.', onAttack(sim, self, target) { sim.damage(self, target, 12, 'magic', quiet); } } },
  { id: 'runedCodex', name: 'Runed Codex', tier: 'epic', cost: 900, from: ['tome'], stats: { power: 30, haste: 10 } },
  { id: 'emeraldBand', name: 'Emerald Band', tier: 'epic', cost: 1100, from: ['tome', 'azureShard'], stats: { power: 40, maxMana: 300 } },
  { id: 'fleshbound', name: 'Fleshbound Folio', tier: 'epic', cost: 1150, from: ['tome', 'crimsonShard'], stats: { power: 35, maxHp: 200 } },
  { id: 'voidCluster', name: 'Void Cluster', tier: 'epic', cost: 1150, from: ['tome'], stats: { power: 35, sunder: 10 } },
  { id: 'wingedHelm', name: 'Winged Helm', tier: 'epic', cost: 1000, from: ['jerkin', 'crimsonShard'], stats: { armor: 25, maxHp: 200 } },
  { id: 'chainCuirass', name: 'Gilded Chain', tier: 'epic', cost: 950, from: ['jerkin', 'jerkin'], stats: { armor: 40 } },
  { id: 'spiritHelm', name: 'Spirit Barbute', tier: 'epic', cost: 1200, from: ['wardedCloak', 'mossPhial'], stats: { ward: 40, maxHp: 150, hpRegen: 2 } },
  { id: 'giantHeart', name: 'Giant\'s Heart', tier: 'epic', cost: 950, from: ['crimsonShard'], stats: { maxHp: 370 } },
  { id: 'frostShield', name: 'Frostbound Shield', tier: 'epic', cost: 950, from: ['jerkin', 'azureShard'], stats: { armor: 25, maxMana: 250, haste: 10 } },
  { id: 'kindlestone', name: 'Kindlestone', tier: 'epic', cost: 850, from: ['crimsonShard'], stats: { maxHp: 200, haste: 10 } },

  // ---------------------------------------------------------------- finished boots
  { id: 'swiftBoots', name: 'Berserker Greaves', tier: 'boots', cost: 1100, from: ['boots', 'dagger'], stats: { moveSpeed: 45, bonusAttackSpeed: 0.3 } },
  { id: 'mageBoots', name: 'Hexweave Boots', tier: 'boots', cost: 1100, from: ['boots'], stats: { moveSpeed: 45, sunder: 15 } },
  { id: 'platedBoots', name: 'Plated Sabatons', tier: 'boots', cost: 1100, from: ['boots', 'jerkin'], stats: { moveSpeed: 45, armor: 28 } },
  { id: 'wardedBoots', name: 'Warded Treads', tier: 'boots', cost: 1100, from: ['boots', 'wardedCloak'], stats: { moveSpeed: 45, ward: 28 } },
  { id: 'lucidBoots', name: 'Boots of Clarity', tier: 'boots', cost: 950, from: ['boots'], stats: { moveSpeed: 45, haste: 15 } },

  // ---------------------------------------------------------------- legendary: attack
  { id: 'worldsplitter', name: 'Worldsplitter', tier: 'legendary', cost: 3100, from: ['greatsword', 'fightersAxe', 'luckyRing'], stats: { attack: 65, crit: 0.25, critDamage: 0.35 } },
  { id: 'crimsonThirst', name: 'Crimson Thirst', tier: 'legendary', cost: 3000, from: ['greatsword', 'thirstingKris', 'luckyRing'], stats: { attack: 55, crit: 0.2, lifesteal: 0.15 } },
  { id: 'galewind', name: 'Galewind Repeater', tier: 'legendary', cost: 2750, from: ['duelistsKnife', 'dagger', 'luckyRing'], stats: { bonusAttackSpeed: 0.42, crit: 0.25, bonusMoveSpeed: 0.05 },
    effect: { name: 'Split Bolts', description: 'Basic attacks strike two more enemies near the target for 35% of attack as physical damage.',
      onAttack(sim, self, target) { for (const u of sim.enemiesIn(self, target, 350).filter((u) => u !== target).slice(0, 2)) { sim.fx('blast', u, 60, 0.2, 0x9fe8ff); sim.damage(self, u, self.stats.attack * 0.35, 'physical', quiet); } } } },
  { id: 'kingsbane', name: 'Kingsbane', tier: 'legendary', cost: 3000, from: ['huntersBow', 'fightersAxe', 'longsword'], stats: { attack: 40, bonusAttackSpeed: 0.32, lifesteal: 0.08 },
    effect: { name: 'Regicide', description: 'Basic attacks deal 6% of the target\'s current health as physical damage (at most 60 to monsters).',
      onAttack(sim, self, target) { if (!target.isStructure) sim.damage(self, target, Math.min(target.kind === 'monster' ? 60 : Infinity, target.hp * 0.06), 'physical', quiet); } } },
  { id: 'ravager', name: 'Ravager', tier: 'legendary', cost: 3000, from: ['raidersHatchet', 'fightersAxe', 'crimsonShard'], stats: { attack: 45, maxHp: 450 },
    effect: { name: 'Cleave', description: 'Basic attacks deal 30% of their damage to other enemies around the target.',
      onAttack(sim, self, target, damage) { sim.fx('slash', target, 220, 0.25, 0xffa060); for (const u of sim.enemiesIn(self, target, 220)) if (u !== target) sim.damage(self, u, damage * 0.3, 'physical', quiet); } } },
  { id: 'nightedge', name: 'Nightedge', tier: 'legendary', cost: 2950, from: ['boneSpike', 'fightersAxe', 'longsword'], stats: { attack: 55, pierce: 18, haste: 10 },
    effect: { name: 'Last Breath', description: 'Hurting a champion below 6% health finishes them.',
      onAttack: finish, onAbilityDamage: finish } },
  { id: 'emberhammer', name: 'Emberforged Maul', tier: 'legendary', cost: 3050, from: ['raidersHatchet', 'kindlestone', 'dagger'], stats: { attack: 35, maxHp: 350, haste: 20, bonusAttackSpeed: 0.2 },
    effect: { name: 'Hammerfall', description: 'After casting an ability, your next basic attack deals 90% of attack as extra physical damage. 1.5 second cooldown.',
      onCast(sim, self) { if (ready(sim, self, 'hammerfall', 1.5)) sim.buff(self, self, { id: 'hammerfall', duration: 8 }); },
      onAttack(sim, self, target) { if (!self.buff('hammerfall')) return; sim.removeBuff(self, 'hammerfall'); sim.fx('blast', target, 110, 0.3, 0xff8a3c); sim.damage(self, target, self.stats.attack * 0.9, 'physical', quiet); } } },

  // ---------------------------------------------------------------- legendary: power
  { id: 'archcrown', name: 'Crown of the Archmage', tier: 'legendary', cost: 3300, from: ['greatStaff', 'wand', 'tome'], stats: { power: 105, powerAmp: 0.25 } },
  { id: 'tempestTome', name: 'Tempest Tome', tier: 'legendary', cost: 2800, from: ['emeraldBand', 'wand'], stats: { power: 80, maxMana: 500, haste: 10 },
    effect: { name: 'Thunderclap', description: 'Every 7 seconds, your next damaging ability also strikes the area for 70 (+15% power) magic damage.',
      onAbilityDamage(sim, self, target) { if (!ready(sim, self, 'thunderclap', 7)) return; const at = { x: target.x, y: target.y }; sim.fx('blast', at, 230, 0.45, 0x7fd4ff); for (const u of sim.enemiesIn(self, at, 230)) sim.damage(self, u, 70 + self.stats.power * 0.15, 'magic', quiet); } } },
  { id: 'voidstaff', name: 'Voidwood Staff', tier: 'legendary', cost: 2800, from: ['voidCluster', 'wand'], stats: { power: 75, sunder: 35 } },
  { id: 'cinderGrimoire', name: 'Cinder Grimoire', tier: 'legendary', cost: 2900, from: ['fleshbound', 'runedCodex'], stats: { power: 70, maxHp: 300, haste: 10 },
    effect: { name: 'Slow Burn', description: 'Abilities burn for 1.2% of the target\'s maximum health as magic damage each second for 3 seconds.',
      onAbilityDamage(sim, self, target) { if (target.isStructure) return; const tick = Math.min(target.kind === 'champion' ? Infinity : 30, target.stats.maxHp * 0.006); sim.buff(self, target, { id: 'slowBurn', duration: 3, mark: 'burning', every: 0.5, onTick: () => { sim.damage(self, target, tick, 'magic', quiet); } }); } } },
  { id: 'frostglass', name: 'Frostglass Scepter', tier: 'legendary', cost: 2700, from: ['fleshbound', 'wand'], stats: { power: 70, maxHp: 350 },
    effect: { name: 'Rime', description: 'Abilities slow by 20% for 1 second.', onAbilityDamage(sim, self, target) { if (!target.isStructure) sim.buff(self, target, { id: 'rime', duration: 1, slow: 0.2 }); } } },
  { id: 'wraithblade', name: 'Wraithblade', tier: 'legendary', cost: 2900, from: ['huntersBow', 'wand', 'tome'], stats: { power: 75, bonusAttackSpeed: 0.42 },
    effect: { name: 'Haunt', description: 'Basic attacks deal 15 (+18% power) bonus magic damage.', onAttack(sim, self, target) { sim.damage(self, target, 15 + self.stats.power * 0.18, 'magic', quiet); } } },
  { id: 'hornOfDawn', name: 'Horn of Dawn', tier: 'legendary', cost: 2450, from: ['runedCodex', 'spiritHelm'], stats: { power: 40, ward: 40, maxHp: 200, haste: 15, manaRegen: 2 },
    effect: { name: 'Rally', description: 'Casting an ability heals the most wounded ally within 800 for 30 (+15% power). 3 second cooldown.',
      onCast(sim, self) { const [ally] = sim.alliesIn(self, self, 800).filter((a) => a.hp < a.stats.maxHp).sort((a, b) => a.hp / a.stats.maxHp - b.hp / b.stats.maxHp); if (ally && ready(sim, self, 'rally', 3)) { sim.heal(self, ally, 30 + self.stats.power * 0.15); sim.fx('heal', ally, 70, 0.6, 0xffe9a0); } } } },

  // ---------------------------------------------------------------- legendary: defence
  { id: 'thornwall', name: 'Thornwall', tier: 'legendary', cost: 2800, from: ['chainCuirass', 'wingedHelm'], stats: { armor: 70, maxHp: 350 },
    effect: { name: 'Thorns', description: 'Basic attackers take 20 (+12% armor) magic damage.', onHurt(sim, self, source, attack) { if (attack && !source.isStructure) sim.damage(self, source, 20 + self.stats.armor * 0.12, 'magic', quiet); } } },
  { id: 'aegis', name: 'Gilded Aegis', tier: 'legendary', cost: 2900, from: ['chainCuirass', 'spiritHelm'], stats: { armor: 45, ward: 45, maxHp: 200 },
    effect: { name: 'Lifeline', description: 'Falling below 35% health grants a shield worth 25% of maximum health for 4 seconds. 75 second cooldown.',
      onHurt(sim, self) { if (!self.dead && self.hp < self.stats.maxHp * 0.35 && ready(sim, self, 'lifeline', 75)) { sim.buff(self, self, { id: 'lifeline', duration: 4, shield: self.stats.maxHp * 0.25 }); sim.fx('ring', self, 160, 0.6, 0xffd86a); } } } },
  { id: 'mountainHeart', name: 'Heart of the Mountain', tier: 'legendary', cost: 3000, from: ['giantHeart', 'giantHeart', 'mossPhial'], stats: { maxHp: 950, hpRegen: 5 },
    effect: { name: 'Unshaken', description: 'After 6 seconds without taking damage, recover 3% of maximum health each second.', onTick(sim, self) { if (sim.now - self.lastHurtAt > 6) self.hp = Math.min(self.stats.maxHp, self.hp + self.stats.maxHp * 0.0075); } } },
  { id: 'emberhelm', name: 'Helm of the Legion', tier: 'legendary', cost: 2800, from: ['wingedHelm', 'kindlestone'], stats: { maxHp: 450, armor: 40, haste: 10 },
    effect: { name: 'Immolate', description: 'Burn enemies within 300 for 14 (+1% maximum health) magic damage each second.',
      onTick(sim, self) { if (!ready(sim, self, 'immolate', 1)) return; for (const u of sim.enemiesIn(self, self, 300)) if (!u.isStructure) sim.damage(self, u, 14 + self.stats.maxHp * 0.01, 'magic', quiet); } } },
  { id: 'spiritCrown', name: 'Crown of Spirits', tier: 'legendary', cost: 2750, from: ['spiritHelm', 'kindlestone'], stats: { maxHp: 450, ward: 55, haste: 10, hpRegen: 3, vitality: 0.25 } },
  { id: 'wintersGrip', name: 'Winter\'s Grip', tier: 'legendary', cost: 2550, from: ['frostShield', 'chainCuirass'], stats: { armor: 70, maxMana: 400, haste: 20 },
    effect: { name: 'Numb', description: 'Basic attackers lose 20% attack speed for 2 seconds.', onHurt(sim, self, source, attack) { if (attack && !source.isStructure) sim.buff(self, source, { id: 'numb', duration: 2, stats: { bonusAttackSpeed: -0.2 } }); } } },
];

function finish(sim: Sim, self: Champion, target: Unit) {
  if (target.kind !== 'champion' || target.dead || target.hp > target.stats.maxHp * 0.06) return;
  sim.fx('slash', target, 150, 0.35, 0xc04cff);
  sim.damage(self, target, 9999, 'true', quiet);
}

export const ITEMS: Record<string, ItemDef> = Object.fromEntries(list.map((i) => [i.id, i]));
export const ITEM_LIST = list;
/** Everything that lists this item as a part. */
export const buildsInto = (id: string) => list.filter((i) => i.from?.includes(id));

const TAGS: Partial<Record<keyof Stats, Tag>> = { attack: 'attack', crit: 'crit', critDamage: 'crit', bonusAttackSpeed: 'speed', lifesteal: 'lifesteal', pierce: 'pierce', sunder: 'pierce', power: 'power', powerAmp: 'power', maxMana: 'mana', manaRegen: 'mana', haste: 'haste', maxHp: 'health', hpRegen: 'health', armor: 'armor', ward: 'ward', moveSpeed: 'move', bonusMoveSpeed: 'move' };
export const tagsOf = (item: ItemDef) => new Set((Object.keys(item.stats) as (keyof Stats)[]).map((k) => TAGS[k]).filter((t): t is Tag => !!t));

/** Boots, starters and finished items are one of a kind; you may only wear one pair of boots. */
export function limited(item: ItemDef, owned: (string | null)[], using: number[] = []) {
  const kept = owned.filter((id, i): id is string => !!id && !using.includes(i));
  if (item.tier === 'boots') return kept.some((id) => ITEMS[id].tier === 'boots');
  if (item.tier === 'starter') return kept.some((id) => ITEMS[id].tier === 'starter');
  return item.tier === 'legendary' && kept.includes(item.id);
}

/** What an item costs right now, and which owned parts (at any depth of its recipe) it would use up. */
export function quote(item: ItemDef, owned: (string | null)[]) {
  const slots: number[] = [];
  let price = item.cost;
  const visit = (parts: string[] = []) => {
    for (const part of parts) {
      const slot = owned.findIndex((id, i) => id === part && !slots.includes(i));
      if (slot >= 0) { slots.push(slot); price -= ITEMS[part].cost; } else visit(ITEMS[part].from);
    }
  };
  visit(item.from);
  return { price, slots };
}

/** The effects a champion's items grant, without duplicates. */
export const effectsOf = (items: (string | null)[]) => [...new Set(items)].flatMap((id) => (id && ITEMS[id].effect) || []);
