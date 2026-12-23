import { CHAMPIONS } from '../../game/champions';
import { FOUNTAIN } from '../../game/config';
import { ITEM_LIST, ITEMS, quote } from '../../game/items';
import { fountain } from '../../game/map';
import { describeStats } from '../../game/stats';
import type { Command } from '../../game/protocol';
import type { World } from '../world';
import { h } from './dom';
import { icon } from './icons';
import { attachTooltip, itemTooltip } from './tooltip';

export class Shop {
  readonly root = h('section.shop.panel', { hidden: true, 'aria-label': 'Shop' });
  private lastKey = '';

  constructor(private world: World, private champion: string, private send: (c: Command) => void) {}

  get open() { return !this.root.hidden; }
  toggle(open = this.root.hidden) { this.root.hidden = !open; this.lastKey = ''; this.update(); }

  get inReach() {
    const { me, team } = this.world;
    if (!me) return false;
    const home = fountain(team);
    return !!(me.flags & 1) || Math.hypot(me.x - home.x, me.y - home.y) < FOUNTAIN.shopRadius;
  }

  update() {
    const { self } = this.world;
    if (this.root.hidden || !self) return;
    const near = this.inReach, key = `${near}|${self.gold}|${self.items}`;
    if (key === this.lastKey) return;
    // Rebuilding under the pointer would swallow clicks, so only rebuild when affordability changes.
    const state = `${near}|${self.items}|${ITEM_LIST.map((i) => Number(quote(i, self.items).price <= self.gold)).join('')}`;
    if (this.lastKey.startsWith(state)) { this.root.querySelector('.purse')!.textContent = String(self.gold); return; }
    this.lastKey = state;

    const card = (id: string) => {
      const item = ITEMS[id], { price } = quote(item, self.items);
      const button = h('button.ware', { disabled: !near || price > self.gold, onclick: () => this.send({ t: 'buy', item: id }) },
        icon(id), h('span.name', null, item.name), h('span.cost', null, price), h('span.about', null, describeStats(item.stats).join(', ') || item.note || ''));
      attachTooltip(button, () => itemTooltip(item));
      return button;
    };
    const build = [...new Set(CHAMPIONS[this.champion].build)];
    const scroll = this.root.querySelector('.wares')?.scrollTop ?? 0;
    this.root.replaceChildren(
      h('header', null, h('h2', null, 'Chandlery'), h('span.gold', null, icon('gold'), h('span.purse', null, self.gold)), h('button.close', { onclick: () => this.toggle(false), 'aria-label': 'Close shop' }, '×')),
      h('p.note', null, near ? 'Click to buy. Right-click an item you carry to sell it.' : 'Return to your fountain to buy (B to recall).'),
      h('div.wares', null,
        h('h3', null, `Good on ${CHAMPIONS[this.champion].name}`), h('div.grid', null, build.map(card)),
        h('h3', null, 'Supplies and parts'), h('div.grid', null, ITEM_LIST.filter((i) => !i.from).map((i) => card(i.id))),
        h('h3', null, 'Finished goods'), h('div.grid', null, ITEM_LIST.filter((i) => i.from).map((i) => card(i.id)))));
    this.root.querySelector('.wares')!.scrollTop = scroll;
  }
}
