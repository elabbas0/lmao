import type { Stats } from './stats';

export interface ItemDef {
  id: string; name: string; cost: number;
  stats: Partial<Stats>;
  /** Components whose price is credited when you already own them. */
  from?: string[];
  note?: string;
  /** Consumed on use: restores health over time. */
  heal?: { amount: number; seconds: number };
  /** Bonus magic damage on every basic attack. */
  onHitMagic?: number;
}

const list: ItemDef[] = [
  { id: 'broth', name: 'Hot Broth', cost: 50, stats: {}, heal: { amount: 130, seconds: 10 }, note: 'Drink to restore 130 health over 10 seconds.' },
  { id: 'gutter', name: 'Gutting Knife', cost: 350, stats: { attack: 10 } },
  { id: 'candle', name: 'Tallow Candle', cost: 400, stats: { power: 20 } },
  { id: 'cork', name: 'Cork Vest', cost: 300, stats: { armor: 16 } },
  { id: 'charm', name: 'Salt Charm', cost: 400, stats: { ward: 22 } },
  { id: 'keg', name: 'Water Keg', cost: 400, stats: { maxHp: 150 } },
  { id: 'twine', name: 'Waxed Twine', cost: 350, stats: { bonusAttackSpeed: 0.12 } },
  { id: 'boots', name: 'Tar Boots', cost: 350, stats: { moveSpeed: 25 } },

  { id: 'waders', name: 'Causeway Waders', cost: 950, from: ['boots', 'keg'], stats: { moveSpeed: 45, maxHp: 150 } },
  { id: 'harpoon', name: 'Whaler\'s Harpoon', cost: 2700, from: ['gutter', 'gutter'], stats: { attack: 60, pierce: 12 } },
  { id: 'hook', name: 'Leech Hook', cost: 2500, from: ['gutter', 'keg'], stats: { attack: 40, lifesteal: 0.14 } },
  { id: 'winch', name: 'Brass Winch', cost: 2400, from: ['twine', 'twine'], stats: { bonusAttackSpeed: 0.45, crit: 0.2 } },
  { id: 'signal', name: 'Signal Pistol', cost: 2900, from: ['gutter', 'twine'], stats: { attack: 45, crit: 0.25 } },
  { id: 'wasp', name: 'Wasp Lantern', cost: 2300, from: ['twine', 'candle'], stats: { bonusAttackSpeed: 0.35, power: 20 }, onHitMagic: 32, note: 'Basic attacks sting for 32 magic damage.' },
  { id: 'lens', name: 'Lighthouse Lens', cost: 2900, from: ['candle', 'candle'], stats: { power: 95 } },
  { id: 'tidebook', name: 'Tide Almanac', cost: 2300, from: ['candle'], stats: { power: 55, haste: 20, maxMana: 350, manaRegen: 4 } },
  { id: 'reef', name: 'Reefglass Mantle', cost: 2500, from: ['candle', 'keg'], stats: { power: 60, maxHp: 350 } },
  { id: 'anchor', name: 'Harbor Anchor', cost: 2500, from: ['keg', 'cork'], stats: { maxHp: 400, armor: 40, haste: 10 } },
  { id: 'hull', name: 'Ironwood Hull', cost: 2600, from: ['cork', 'charm'], stats: { armor: 40, ward: 40, maxHp: 150 } },
  { id: 'icon', name: 'Saint\'s Figurehead', cost: 2400, from: ['charm', 'keg'], stats: { ward: 50, maxHp: 300, hpRegen: 5 } },
];

export const ITEMS: Record<string, ItemDef> = Object.fromEntries(list.map((i) => [i.id, i]));
export const ITEM_LIST = list;

/** What an item costs right now, and which owned components it would use up. */
export function quote(item: ItemDef, owned: (string | null)[]) {
  const slots: number[] = [];
  let price = item.cost;
  for (const part of item.from ?? []) {
    const slot = owned.findIndex((id, i) => id === part && !slots.includes(i));
    if (slot >= 0) { slots.push(slot); price -= ITEMS[part].cost; }
  }
  return { price, slots };
}
