import type { AbilityDef } from '../../game/champions/types';
import { ITEMS, quote, type ItemDef } from '../../game/items';
import { STAT_LABELS, describeStats, type Stats } from '../../game/stats';
import { h } from './dom';
import { glyph, itemIcon } from './icons';

const box = h('div.tooltip', { role: 'tooltip' });

/** Show `content` above an element while it is hovered or focused. */
export function attachTooltip(target: HTMLElement, content: () => Node) {
  const show = () => {
    box.replaceChildren(content());
    document.body.append(box);
    const r = target.getBoundingClientRect(), b = box.getBoundingClientRect();
    const above = r.top - b.height - 12;
    box.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, r.left + r.width / 2 - b.width / 2))}px`;
    box.style.top = `${above > 8 ? above : Math.min(innerHeight - b.height - 8, r.bottom + 12)}px`;
  };
  target.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') show(); });
  target.addEventListener('pointerleave', hideTooltip);
  target.addEventListener('focus', () => { if (target.matches(':focus-visible')) show(); });
  target.addEventListener('blur', hideTooltip);
}
export const hideTooltip = () => box.remove();

/** Fill `{placeholders}`: the current rank stands out, other ranks stay readable. Damage words take their colour. */
export function describeAbility(def: AbilityDef, rank: number) {
  const parts = def.description.split(/\{(\w+)\}/g);
  return h('p', null, parts.map((part, i) => {
    if (i % 2 === 0) return part.split(/(physical damage|magic damage|\(\+[^)]*\))/g).map((t, k) => (k % 2 ? h('span', { class: t.startsWith('(') ? 'ratio' : t.startsWith('magic') ? 'magic' : 'physical' }, t) : t));
    const values = def.values[part];
    return h('span.values', null, values.map((v, r) => [r ? ' / ' : '', h(r === rank - 1 ? 'b' : 'span', null, v)]));
  }));
}

export function abilityTooltip(def: AbilityDef, rank: number, key: string) {
  const list = (values: number[]) => (rank ? values[Math.min(rank, values.length) - 1] : [...new Set(values)].join(' / '));
  return h('div', null,
    h('header', null, h('strong', null, def.name), h('kbd', null, key)),
    h('div.facts', null, h('span', null, glyph('haste'), `${list(def.cooldown)}s`), def.cost.some(Boolean) && h('span', null, glyph('mana'), list(def.cost)), def.range > 0 && h('span', null, `Range ${def.range >= 3000 ? 'global' : def.range}`)),
    describeAbility(def, rank));
}
export const passiveTooltip = (passive: { name: string; description: string }) =>
  h('div', null, h('header', null, h('strong', null, passive.name), h('kbd', null, 'Passive')), h('p', null, passive.description));

const STAT_GLYPHS: Partial<Record<keyof Stats, string>> = {
  attack: 'attack', power: 'power', armor: 'armor', ward: 'ward', maxHp: 'health', hpRegen: 'health', vitality: 'health', maxMana: 'mana', manaRegen: 'mana', bonusAttackSpeed: 'attackSpeed',
  haste: 'haste', crit: 'crit', critDamage: 'crit', moveSpeed: 'speed', bonusMoveSpeed: 'speed', lifesteal: 'lifesteal', pierce: 'pierce', sunder: 'pierce', powerAmp: 'power',
};
/** An item's stats, special effect and what it does when used. */
export function itemBody(item: ItemDef) {
  const keys = Object.keys(item.stats) as (keyof Stats)[], lines = describeStats(item.stats);
  return [
    keys.length ? h('ul.stat-lines', null, keys.map((k, i) => { const [amount] = lines[i].split(' '); return h('li', null, glyph(STAT_GLYPHS[k] ?? 'gear'), h('b', null, amount), STAT_LABELS[k]); })) : null,
    item.effect ? h('p.effect', null, h('b', null, item.effect.name), item.effect.description) : null,
    item.drink ? h('p.effect', null, h('b', null, 'Drink'), `Restores ${[item.drink.health && `${item.drink.health} health`, item.drink.mana && `${item.drink.mana} mana`].filter(Boolean).join(' and ')} over ${item.drink.seconds} seconds. Used up.`) : null,
  ];
}
export const TIER_NAMES = { consumable: 'Consumable', starter: 'Starter', basic: 'Basic', boots: 'Boots', epic: 'Epic', legendary: 'Legendary' } as const;

export function itemTooltip(item: ItemDef, owned: (string | null)[] = []) {
  const { price } = quote(item, owned);
  return h('div.item-tip', null,
    h('header', null, h('div.icon-frame', { class: item.tier }, itemIcon(item.id)), h('div', null, h('strong', null, item.name), h('small', null, TIER_NAMES[item.tier])), h('span.cost', null, glyph('gold'), price)),
    itemBody(item),
    item.from && h('div.parts', null, h('small', null, 'Built from'), item.from.map((id) => h('span', { class: owned.includes(id) ? 'owned' : '' }, h('div.icon-frame', { class: ITEMS[id].tier }, itemIcon(id)), ITEMS[id].cost)), h('span.recipe', null, h('small', null, 'Recipe'), item.cost - item.from.reduce((sum, id) => sum + ITEMS[id].cost, 0))));
}
