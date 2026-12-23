import { CHAMPIONS } from '../../game/champions';
import { FOUNTAIN } from '../../game/config';
import { buildsInto, ITEM_LIST, ITEMS, limited, quote, tagsOf, type Tag, type Tier } from '../../game/items';
import { fountain } from '../../game/map';
import type { Command } from '../../game/protocol';
import type { World } from '../world';
import { h } from './dom';
import { glyph, itemIcon } from './icons';
import { attachTooltip, hideTooltip, itemBody, itemTooltip, TIER_NAMES } from './tooltip';

const SECTIONS: [string, Tier[]][] = [['Starters and potions', ['starter', 'consumable']], ['Boots', ['boots']], ['Basic', ['basic']], ['Epic', ['epic']], ['Legendary', ['legendary']]];
const FILTERS: [Tag, string, string][] = [
  ['attack', 'attack', 'Attack'], ['crit', 'crit', 'Critical strike'], ['speed', 'attackSpeed', 'Attack speed'], ['lifesteal', 'lifesteal', 'Lifesteal'], ['pierce', 'pierce', 'Pierce'], ['power', 'power', 'Power'],
  ['mana', 'mana', 'Mana'], ['haste', 'haste', 'Ability haste'], ['health', 'health', 'Health'], ['armor', 'armor', 'Armor'], ['ward', 'ward', 'Ward'], ['move', 'speed', 'Move speed'],
];

/** Item shop: a catalogue on the left, the chosen item's full build tree on the right. */
export class Shop {
  readonly root = h('section.shop.panel', { hidden: true, 'aria-label': 'Shop' });
  private tab: 'build' | 'all' = 'build';
  private filters = new Set<Tag>();
  private selected: string;
  private drawn = '';
  private search = h('input', { type: 'search', placeholder: 'Search items', 'aria-label': 'Search items', oninput: () => { this.tab = 'all'; this.refresh(); } });
  private bar = h('div.tools'); private catalogue = h('div.catalogue'); private detail = h('div.detail'); private purse = h('span'); private note = h('p.note'); private bag = h('div.shop-bag');

  constructor(private world: World, private champion: string, private send: (c: Command) => void) {
    this.selected = CHAMPIONS[champion].build[0];
    this.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.toggle(false); });
    this.root.append(
      h('header', null, h('h2', null, 'Shop'), this.bar, h('button.close', { onclick: () => this.toggle(false), 'aria-label': 'Close shop' }, '×')),
      this.catalogue, this.detail,
      h('footer', null, this.bag, this.note, h('span.gold', null, glyph('gold'), this.purse)));
  }

  get open() { return !this.root.hidden; }
  toggle(open = this.root.hidden) { this.root.hidden = !open; hideTooltip(); if (open) this.refresh(); }
  private refresh() { this.drawn = ''; this.update(); }

  get inReach() {
    const { me, team } = this.world;
    if (!me) return false;
    const home = fountain(team);
    return !!(me.flags & 1) || Math.hypot(me.x - home.x, me.y - home.y) < FOUNTAIN.shopRadius;
  }

  update() {
    const { self } = this.world;
    if (this.root.hidden || !self) return;
    this.purse.textContent = String(self.gold);
    // Rebuilding under the pointer would swallow clicks, so only rebuild when what you can afford changes.
    const near = this.inReach, state = `${near}|${self.items}|${this.tab}|${this.selected}|${ITEM_LIST.map((i) => Number(quote(i, self.items).price <= self.gold)).join('')}`;
    if (state === this.drawn) return;
    this.drawn = state;
    this.drawTools(); this.drawCatalogue(self.items, self.gold); this.drawDetail(self.items, self.gold, near); this.drawBag(self.items, near);
    this.note.textContent = near ? 'Double-click or right-click an item to buy it.' : 'Return to your fountain to buy. Press B to recall.';
    this.root.classList.toggle('far', !near);
  }

  private select(id: string) { this.selected = id; this.update(); }
  private buy(id: string) { if (this.inReach) this.send({ t: 'buy', item: id }); }

  /** A clickable item picture with its price. */
  private ware(id: string, owned: (string | null)[], gold: number, className = '') {
    const item = ITEMS[id], { price } = quote(item, owned), blocked = limited(item, owned);
    const button = h('button.ware', {
      class: `${className} ${id === this.selected ? 'selected' : ''} ${price <= gold && !blocked ? 'affordable' : ''} ${owned.includes(id) ? 'owned' : ''}`, 'aria-label': `${item.name}, ${price} gold`,
      onclick: () => this.select(id), ondblclick: () => this.buy(id), oncontextmenu: (e: Event) => { e.preventDefault(); this.select(id); this.buy(id); },
    }, h('div.icon-frame', { class: item.tier }, itemIcon(id)), h('span', null, price));
    attachTooltip(button, () => itemTooltip(item, owned));
    return button;
  }

  private drawTools() {
    const tab = (id: Shop['tab'], text: string) => h('button.tab', { 'aria-pressed': String(this.tab === id), onclick: () => { this.tab = id; if (id === 'build') this.search.value = ''; this.refresh(); } }, text);
    const chips = FILTERS.map(([tag, symbol, name]) => h('button.chip', { title: name, 'aria-label': name, 'aria-pressed': String(this.filters.has(tag)), onclick: () => { this.filters.has(tag) ? this.filters.delete(tag) : this.filters.add(tag); this.tab = 'all'; this.refresh(); } }, glyph(symbol)));
    if (!this.search.isConnected) this.bar.append(h('div.tabs'), this.search, h('div.chips'));
    this.bar.querySelector('.tabs')!.replaceChildren(tab('build', 'Recommended'), tab('all', 'All items'));
    this.bar.querySelector('.chips')!.replaceChildren(...chips);
  }

  private drawCatalogue(owned: (string | null)[], gold: number) {
    const scroll = this.catalogue.scrollTop, section = (title: string, ids: string[]) => (ids.length ? [h('h3', null, title), h('div.wares', null, ids.map((id) => this.ware(id, owned, gold)))] : []);
    let content: Node[];
    if (this.tab === 'build') {
      const build = [...new Set(CHAMPIONS[this.champion].build)], tier = (...tiers: Tier[]) => build.filter((id) => tiers.includes(ITEMS[id].tier));
      const parts = [...new Set(tier('legendary').flatMap((id) => ITEMS[id].from ?? []))];
      content = [...section('Start with', tier('starter', 'consumable')), ...section('Boots', tier('boots')), ...section('First parts', parts), ...section(`Core build for ${CHAMPIONS[this.champion].name}`, tier('legendary', 'epic'))];
    } else {
      const words = this.search.value.trim().toLowerCase();
      const shown = ITEM_LIST.filter((i) => i.name.toLowerCase().includes(words) && [...this.filters].every((t) => tagsOf(i).has(t)));
      content = SECTIONS.flatMap(([title, tiers]) => section(title, shown.filter((i) => tiers.includes(i.tier)).map((i) => i.id)));
      if (!content.length) content = [h('p', null, 'No item matches. Clear the search or a filter.')];
    }
    this.catalogue.replaceChildren(...content);
    this.catalogue.scrollTop = scroll;
  }

  private drawDetail(owned: (string | null)[], gold: number, near: boolean) {
    const item = ITEMS[this.selected], { price } = quote(item, owned), into = buildsInto(item.id), blocked = limited(item, owned);
    // Mark each part you already carry once, wherever it appears in the tree.
    const left = [...owned];
    const branch = (id: string, root = false): HTMLElement => {
      const at = root ? -1 : left.indexOf(id), have = at >= 0;
      if (have) left[at] = null;
      const parts = ITEMS[id].from ?? [];
      return h('li', { class: have ? 'have' : '' }, this.ware(id, have ? [id] : owned, gold, have ? 'have' : ''), parts.length ? h('ul', null, parts.map((p) => branch(p))) : null);
    };
    this.detail.replaceChildren(...[
      h('div', null,
        into.length ? h('div.into', null, h('small', null, 'Builds into'), h('div', null, into.map((i) => this.ware(i.id, owned, gold, 'small')))) : '',
        h('div.tree', null, h('ul', null, branch(item.id, true))),
        h('div.about', null, h('h3', null, item.name), h('small', null, TIER_NAMES[item.tier]), itemBody(item))),
      h('button.primary.buy', { disabled: !near || price > gold || blocked, onclick: () => this.buy(item.id) }, 'Buy', h('span.cost', null, glyph('gold'), price), price < item.cost ? h('s', null, item.cost) : null),
      blocked ? h('p.why', null, item.tier === 'legendary' ? 'You can carry one of each legendary item.' : `You can carry one ${item.tier === 'boots' ? 'pair of boots' : 'starter item'}.`) : price > gold ? h('p.why', null, `${price - gold} more gold needed.`) : null,
    ].filter((n): n is HTMLDivElement => !!n));
  }

  private drawBag(items: (string | null)[], near: boolean) {
    this.bag.replaceChildren(...items.map((id, slot) => {
      const el = h('button.carried', { 'aria-label': id ? `Sell ${ITEMS[id].name}` : 'Empty slot', disabled: !id, onclick: () => id && this.select(id), oncontextmenu: (e: Event) => { e.preventDefault(); if (near && id) this.send({ t: 'sell', slot }); } }, id ? h('div.icon-frame', { class: ITEMS[id].tier }, itemIcon(id)) : null);
      if (id) attachTooltip(el, () => h('div', null, itemTooltip(ITEMS[id], items), h('small', null, 'Right-click to sell')));
      return el;
    }));
  }
}
