import { CHAMPIONS } from '../../game/champions';
import { TECHNIQUES } from '../../game/champions/techniques';
import type { AbilityDef } from '../../game/champions/types';
import { RECALL_SECONDS } from '../../game/config';
import { ITEMS } from '../../game/items';
import { TEAM_NAMES } from '../../game/map';
import { FLAG, type AbilitySlot, type CastSlot, type Command, type GameEvent, type ScoreRow } from '../../game/protocol';
import type { World } from '../world';
import { clock, h, setText } from './dom';
import { abilityIcon, icon } from './icons';
import { attachTooltip, abilityTooltip, hideTooltip, itemTooltip } from './tooltip';

export const CAST_KEYS = ['Q', 'W', 'E', 'R', 'D', 'F'];
interface Slot { root: HTMLElement; shade: HTMLElement; timer: HTMLElement; pips: HTMLElement[]; up: HTMLElement | null; def: AbilityDef }

/** The in-match interface. Reads the world a few times a second and patches the DOM in place. */
export class Hud {
  readonly root = h('div.hud');
  onAbility: (slot: CastSlot) => void = () => {};
  onShop: () => void = () => {};
  onMenu: () => void = () => {};
  private slots: Slot[];
  private hp = this.bar('hp'); private mana = this.bar('mana'); private xp = h('i');
  private level = h('b.level'); private gold = h('span'); private stats = h('dl.stats');
  private items: HTMLElement[]; private itemKey = '';
  private time = h('span.time'); private score = h('span.score'); private personal = h('span.personal'); private latency = h('span.latency');
  private feed = h('ol.feed', { 'aria-live': 'polite' }); private banner = h('div.banner', { 'aria-live': 'assertive' });
  private death = h('div.death', { hidden: true }); private channel = h('div.channel', { hidden: true }, h('span', null, 'Recalling'), h('i'));
  private chatLog = h('ol.chat-log'); private chatInput = h('input', { maxLength: 140, 'aria-label': 'Chat message' }); private chatBox = h('form.chat-box', { hidden: true }, h('label', null, 'Team'), this.chatInput);
  private table = h('section.scoreboard.panel', { hidden: true });

  constructor(private world: World, private champion: string, private send: (c: Command) => void, minimap: HTMLElement, private portraits: Record<string, string>) {
    const def = CHAMPIONS[champion];
    this.slots = [...def.abilities, ...TECHNIQUES].map((a, i) => this.createSlot(a, i as CastSlot));
    const passive = h('button.ability.passive', { tabIndex: -1 }, abilityIcon(champion, 'p'));
    attachTooltip(passive, () => h('div', null, h('header', null, h('strong', null, def.passive.name), h('kbd', null, 'Passive')), h('p', null, def.passive.description)));
    this.items = Array.from({ length: 6 }, (_, i) => this.createItem(i));

    this.root.append(
      h('div.topbar', null, this.score, this.time, this.personal, this.latency, h('button.menu', { onclick: () => this.onMenu(), 'aria-label': 'Menu' }, icon('gear'))),
      this.feed, this.banner, this.death,
      h('div.chat', null, this.chatLog, this.chatBox),
      h('div.console', null, this.stats,
        h('div.core', null, this.channel,
          h('div.row', null,
            h('div.face', null, h('img', { src: portraits[champion], alt: def.name }), this.level, h('div.xp', null, this.xp)),
            h('div.middle', null, h('div.abilities', null, passive, this.slots.map((s) => s.root)), this.hp.root, this.mana.root))),
        h('div.bag', null, h('div.items', null, this.items), h('button.purse-button', { onclick: () => this.onShop() }, icon('gold'), this.gold, h('kbd', null, 'P')))),
      minimap, this.table);
    this.chatBox.addEventListener('submit', (e) => { e.preventDefault(); this.closeChat(true); });
    this.chatInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.closeChat(false); });
    // Clicks on the interface must not also order the champion around.
    for (const el of this.root.querySelectorAll('.console, .topbar, .chat-box')) el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  private bar(kind: string) { const fill = h('i'), text = h('span'); return { root: h('div.vital', { class: kind }, fill, text), fill, text }; }

  private createSlot(def: AbilityDef, slot: CastSlot): Slot {
    const shade = h('i.shade'), timer = h('b.timer');
    const pips = slot < 4 ? def.cooldown.slice(0, slot === 3 ? 3 : 5).map(() => h('i')) : [];
    const up = slot < 4 ? h('button.up', { hidden: true, title: `Learn ${def.name} (Ctrl+${CAST_KEYS[slot]})`, onclick: () => this.send({ t: 'levelUp', slot: slot as AbilitySlot }) }, '+') : null;
    const button = h('button.ability', { onclick: () => this.onAbility(slot), 'aria-label': def.name }, abilityIcon(this.champion, slot), shade, timer, h('kbd', null, CAST_KEYS[slot]));
    attachTooltip(button, () => abilityTooltip(def, slot < 4 ? this.world.self?.ranks[slot] ?? 0 : 1, CAST_KEYS[slot]));
    return { root: h('div.slot', { class: slot > 3 ? 'technique' : '' }, up, button, h('div.pips', null, pips)), shade, timer, pips, up, def };
  }
  private createItem(slot: number) {
    const el = h('button.item', { onclick: () => this.send({ t: 'use', slot }), oncontextmenu: (e: Event) => { e.preventDefault(); this.send({ t: 'sell', slot }); } }, h('kbd', null, slot + 1));
    attachTooltip(el, () => { const id = this.world.self?.items[slot]; return id ? itemTooltip(ITEMS[id]) : h('small', null, 'Empty slot'); });
    return el;
  }

  // ---------------------------------------------------------------- per-frame
  update(rtt: number) {
    const { me, self, now, score, team } = this.world;
    if (!me || !self) return;
    this.setBar(this.hp, me.hp, me.maxHp, me.shield); this.setBar(this.mana, me.mana, me.maxMana);
    setText(this.level, me.level); this.xp.style.transform = `scaleX(${me.level >= 18 ? 1 : self.xp / self.xpNext})`;
    setText(this.gold, self.gold); setText(this.time, clock(now)); setText(this.latency, rtt ? `${rtt} ms` : '');
    const muted = !!(me.flags & (FLAG.silenced | FLAG.stunned | FLAG.dead));
    this.slots.forEach((s, i) => this.updateSlot(s, i, me.mana, muted));

    const { stats: v } = self;
    const lines: [string, string | number][] = [['Attack', v.attack], ['Power', v.power], ['Armor', v.armor], ['Ward', v.ward], ['Attacks/s', v.attackSpeed.toFixed(2)], ['Haste', v.haste], ['Crit', `${Math.round(v.crit * 100)}%`], ['Speed', v.moveSpeed]];
    if (!this.stats.childElementCount) this.stats.append(...lines.map(([k]) => h('div', null, h('dt', null, k), h('dd'))));
    lines.forEach(([, value], i) => setText(this.stats.children[i].lastElementChild!, value));

    if (this.itemKey !== self.items.join()) {
      this.itemKey = self.items.join();
      self.items.forEach((id, i) => { this.items[i].querySelector('svg')?.remove(); if (id) this.items[i].prepend(icon(id)); this.items[i].classList.toggle('usable', !!id && !!ITEMS[id].heal); });
    }
    const kills = [0, 0]; for (const r of score) kills[r.team] += r.kills;
    if (this.score.childElementCount !== 2) this.score.append(h('b.tide'), h('b.ember'));
    setText(this.score.children[0], kills[0]); setText(this.score.children[1], kills[1]);
    const mine = score.find((r) => r.id === this.world.you);
    if (mine) setText(this.personal, `${mine.kills} / ${mine.deaths} / ${mine.assists}   ${mine.lastHits} last hits`);

    const dead = !!(me.flags & FLAG.dead);
    this.death.hidden = !dead;
    if (dead) setText(this.death, `Back in ${Math.max(0, Math.ceil(self.respawnAt - now))}`);
    this.channel.hidden = !self.recallEnd;
    if (self.recallEnd) (this.channel.lastElementChild as HTMLElement).style.transform = `scaleX(${Math.min(1, 1 - (self.recallEnd - now) / RECALL_SECONDS)})`;
    this.root.dataset.team = String(team);
    if (!this.table.hidden) this.renderTable();
  }

  private setBar(bar: ReturnType<Hud['bar']>, value: number, max: number, shield = 0) {
    bar.fill.style.transform = `scaleX(${max ? value / max : 0})`;
    setText(bar.text, `${value} / ${max}${shield ? `  +${shield}` : ''}`);
  }

  private updateSlot(s: Slot, i: number, mana: number, muted: boolean) {
    const self = this.world.self!, left = self.readyAt[i] - this.world.now, rank = i < 4 ? self.ranks[i] : 1;
    s.shade.style.transform = `scaleY(${left > 0 ? Math.min(1, left / (self.cooldowns[i] || 1)) : 0})`;
    setText(s.timer, left > 0 ? (left < 1 ? left.toFixed(1) : Math.ceil(left)) : '');
    s.root.classList.toggle('unlearned', !rank);
    s.root.classList.toggle('blocked', muted || (rank > 0 && mana < s.def.cost[Math.min(rank, s.def.cost.length) - 1]));
    s.pips.forEach((p, k) => p.classList.toggle('on', k < rank));
    if (s.up) s.up.hidden = !(self.points > 0 && (i === 3 ? rank < 3 && this.world.me!.level >= 6 + rank * 5 : rank < 5 && this.world.me!.level >= rank * 2 + 1));
  }

  setAiming(slot: number | null) { this.slots.forEach((s, i) => s.root.classList.toggle('aiming', i === slot)); }

  // ---------------------------------------------------------------- events
  handle(event: GameEvent) {
    const side = (t: number) => (t === this.world.team ? 'ally' : 'enemy');
    if (event.k === 'kill') {
      const killer = this.world.score.find((r) => r.id === event.killer), victim = this.world.score.find((r) => r.id === event.victim);
      this.pushFeed(h('li', { class: side(event.victimTeam ? 0 : 1) }, this.face(killer), h('span', null, event.killerName), h('em', null, 'sank'), h('span', null, event.victimName), this.face(victim)));
      if (event.victim === this.world.you) this.announce(`Sunk by ${event.killerName}`);
      else if (event.killer === this.world.you) this.announce(event.first ? 'First blood is yours' : (event.streak ?? 0) >= 3 ? `${event.streak} in a row` : `You sank ${event.victimName}`);
      else if (event.first) this.announce(`${event.killerName} draws first blood`);
    }
    if (event.k === 'objective' && event.what === 'tower') this.announce(event.team === this.world.team ? 'One of our Watchlights is out' : 'Enemy Watchlight put out');
    if (event.k === 'announce') this.announce(event.text);
    if (event.k === 'chat') this.pushChat(h('li', { class: side(event.team) }, h('b', null, `${event.from}${event.all ? ' (all)' : ''} `), event.text));
    if (event.k === 'ping') this.pushChat(h('li.ally', null, h('b', null, event.from), ' pinged the map'));
  }
  private face(row?: ScoreRow) { return row ? h('img', { src: this.portraits[row.champion], alt: '' }) : null; }
  private pushFeed(el: HTMLElement) { this.feed.append(el); while (this.feed.childElementCount > 5) this.feed.firstChild!.remove(); setTimeout(() => el.remove(), 7000); }
  private pushChat(el: HTMLElement) { this.chatLog.append(el); while (this.chatLog.childElementCount > 8) this.chatLog.firstChild!.remove(); setTimeout(() => el.classList.add('old'), 8000); }
  announce(text: string) { const el = h('p', null, text); this.banner.replaceChildren(el); setTimeout(() => el.remove(), 3200); }

  // ---------------------------------------------------------------- chat and scoreboard
  private chatAll = false;
  openChat(all: boolean) { this.chatAll = all; this.chatBox.firstElementChild!.textContent = all ? 'All' : 'Team'; this.chatBox.hidden = false; this.chatInput.value = ''; this.chatInput.focus(); }
  private closeChat(send: boolean) {
    if (send && this.chatInput.value.trim()) this.send({ t: 'chat', text: this.chatInput.value, all: this.chatAll });
    this.chatBox.hidden = true; this.chatInput.blur();
  }
  showScores(show: boolean) { if (this.table.hidden !== show) return; this.table.hidden = !show; if (show) this.renderTable(); }
  private renderTable() { this.table.replaceChildren(...scoreTables(this.world.score, this.portraits, this.world.you, this.world.now)); }
  dispose() { hideTooltip(); this.root.remove(); }
}

export function scoreTables(score: ScoreRow[], portraits: Record<string, string>, you: number, now = 0) {
  return [0, 1].map((team) => h('table', { class: team ? 'ember' : 'tide' },
    h('caption', null, TEAM_NAMES[team]),
    h('thead', null, h('tr', null, ['', 'Lv', 'K / D / A', 'Last hits', 'Items'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', null, score.filter((r) => r.team === team).map((r) => h('tr', { class: r.id === you ? 'you' : '' },
      h('th', { scope: 'row' }, h('img', { src: portraits[r.champion], alt: '' }), h('span', null, r.name, h('small', null, CHAMPIONS[r.champion].name, r.bot && ', bot', r.respawnAt > now && `, back in ${Math.ceil(r.respawnAt - now)}`))),
      h('td', null, r.level), h('td', null, `${r.kills} / ${r.deaths} / ${r.assists}`), h('td', null, r.lastHits), h('td.carried', null, r.items.map((id) => id && icon(id))))))));
}
