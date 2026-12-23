import type { AbilityDef } from '../../game/champions/types';
import { ITEMS, type ItemDef } from '../../game/items';
import { describeStats } from '../../game/stats';
import { h } from './dom';

const box = h('div.tooltip', { role: 'tooltip' });

/** Show `content` above an element while it is hovered or focused. */
export function attachTooltip(target: HTMLElement, content: () => Node) {
  const show = () => {
    box.replaceChildren(content());
    document.body.append(box);
    const r = target.getBoundingClientRect(), b = box.getBoundingClientRect();
    const above = r.top - b.height - 10;
    box.style.left = `${Math.max(8, Math.min(innerWidth - b.width - 8, r.left + r.width / 2 - b.width / 2))}px`;
    box.style.top = `${above > 8 ? above : Math.min(innerHeight - b.height - 8, r.bottom + 10)}px`;
  };
  target.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') show(); });
  target.addEventListener('pointerleave', hideTooltip);
  target.addEventListener('focus', () => { if (target.matches(':focus-visible')) show(); });
  target.addEventListener('blur', hideTooltip);
}
export const hideTooltip = () => box.remove();

/** Fill `{placeholders}`: the current rank stands out, other ranks stay readable. */
export function describeAbility(def: AbilityDef, rank: number) {
  const parts = def.description.split(/\{(\w+)\}/g);
  return h('p', null, parts.map((part, i) => {
    if (i % 2 === 0) return part;
    const values = def.values[part];
    return h('span.values', null, values.map((v, r) => [r ? ' / ' : '', h(r === rank - 1 ? 'b' : 'span', null, v)]));
  }));
}

export function abilityTooltip(def: AbilityDef, rank: number, key: string) {
  const list = (values: number[]) => (rank ? values[Math.min(rank, values.length) - 1] : [...new Set(values)].join(' / '));
  return h('div', null,
    h('header', null, h('strong', null, def.name), h('kbd', null, key)),
    h('small', null, [`${list(def.cooldown)}s cooldown`, def.cost.some(Boolean) && `${list(def.cost)} mana`, def.range > 0 && `${def.range} range`].filter(Boolean).join(', ')),
    describeAbility(def, rank));
}

export function itemTooltip(item: ItemDef) {
  return h('div', null,
    h('header', null, h('strong', null, item.name), h('span.cost', null, item.cost)),
    describeStats(item.stats).map((line) => h('div.stat', null, line)),
    item.note && h('p', null, item.note),
    item.from && h('small', null, `Built from ${item.from.map((id) => ITEMS[id].name).join(' + ')}`));
}
