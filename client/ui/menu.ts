import { CHAMPION_LIST, CHAMPIONS } from '../../game/champions';
import { TEAM_SIZE } from '../../game/config';
import { TEAM_NAMES } from '../../game/map';
import type { LobbyRequest, RoomState } from '../../game/protocol';
import type { MatchResult } from '../gameView';
import { api, type User } from '../net/api';
import { play } from '../audio/audio';
import { saveSettings, settings, type Settings } from '../settings';
import { clock, h } from './dom';
import { scoreTables } from './hud';
import { abilityIcon } from './icons';
import { abilityTooltip, attachTooltip } from './tooltip';

export const ONLINE = import.meta.env.MODE !== 'practice';
const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 120)) + 1;
const KEYS = ['Q', 'W', 'E', 'R'];

/** Everything outside a match: champion select, account, waiting rooms, results. */
export class Menu {
  readonly root = h('main.menu');
  champion: string;
  user: User | null = null;
  onChampion: (id: string) => void = () => {};
  onPractice: () => void = () => {};
  /** Ask to do something that needs the server; the app opens the connection. */
  onOnline: (request: LobbyRequest | null) => void = () => {};
  onLobby: (request: LobbyRequest) => void = () => {};
  private playing = false;
  private account = h('div.account'); private actions = h('div.actions'); private details = h('section.details'); private roster = h('div.roster', { role: 'radiogroup', 'aria-label': 'Champion' });

  constructor(private portraits: Record<string, string>) {
    const saved = (() => { try { return localStorage.getItem('lmao-champion'); } catch { return null; } })();
    this.champion = saved && CHAMPIONS[saved] ? saved : 'odrun';
    this.root.append(
      h('header.masthead', null, h('h1', null, 'LMAO'), h('p', null, 'Lighthouses, Minions And Others'), this.account),
      this.details, h('footer', null, this.roster, this.actions));
    this.renderRoster(); this.renderDetails(); this.renderAccount(); this.showActions();
  }

  setUser(user: User | null, playing = false) { this.user = user; this.playing = playing; this.renderAccount(); this.showActions(); }

  // ---------------------------------------------------------------- champion select
  private select(id: string) {
    this.champion = id;
    try { localStorage.setItem('lmao-champion', id); } catch { /* storage may be blocked */ }
    play('click');
    this.renderRoster(); this.renderDetails();
    this.onChampion(id);
    this.roster.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ preventScroll: true });
  }
  private renderRoster() {
    this.roster.replaceChildren(...CHAMPION_LIST.map((c, i) => h('button.pick', {
      role: 'radio', 'aria-checked': String(c.id === this.champion), tabIndex: c.id === this.champion ? 0 : -1, onclick: () => this.select(c.id),
      onkeydown: (e: KeyboardEvent) => { const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (step) this.select(CHAMPION_LIST[(i + step + CHAMPION_LIST.length) % CHAMPION_LIST.length].id); },
    }, h('img', { src: this.portraits[c.id], alt: '' }), h('span', null, c.name))));
  }
  private renderDetails() {
    const c = CHAMPIONS[this.champion];
    const passive = h('button.ability.passive', null, abilityIcon(c.id, 'p'));
    attachTooltip(passive, () => h('div', null, h('header', null, h('strong', null, c.passive.name), h('kbd', null, 'Passive')), h('p', null, c.passive.description)));
    this.details.replaceChildren(
      h('h2', null, c.name), h('p.title', null, c.title), h('p.role', null, `${c.role}, ${['easy', 'moderate', 'hard'][c.difficulty - 1]} to play`), h('p.blurb', null, c.blurb),
      h('div.abilities', null, passive, c.abilities.map((a, i) => { const b = h('button.ability', null, abilityIcon(c.id, i), h('kbd', null, KEYS[i])); attachTooltip(b, () => abilityTooltip(a, 0, KEYS[i])); return b; })));
  }

  // ---------------------------------------------------------------- account
  private renderAccount() {
    const { user } = this;
    this.account.replaceChildren(...[
      user && h('button.who', { onclick: () => this.showProfile(user) }, h('b', null, user.name), h('span', null, `Level ${levelOf(user.xp)}, ${user.wins} won`)),
      ONLINE && !user && h('button', { onclick: () => this.signIn(null) }, 'Sign in'),
      h('button', { onclick: () => this.showHelp() }, 'How to play'), h('button', { onclick: () => this.showSettings() }, 'Settings'),
    ].filter((n): n is HTMLButtonElement => !!n));
  }

  private signIn(next: LobbyRequest | null) {
    let registering = true;
    const error = h('p.error', { role: 'alert' });
    const name = h('input', { name: 'username', autocomplete: 'username', required: true, minLength: 3, maxLength: 16, id: 'auth-name' });
    const password = h('input', { name: 'password', type: 'password', required: true, minLength: 8, id: 'auth-password' });
    const title = h('h2'), submit = h('button.primary', { type: 'submit' }), swap = h('button.link', { type: 'button', onclick: () => { registering = !registering; label(); } });
    const label = () => {
      title.textContent = registering ? 'Create an account' : 'Sign in';
      submit.textContent = registering ? 'Create account' : 'Sign in';
      swap.textContent = registering ? 'I already have an account' : 'I need an account';
      password.autocomplete = registering ? 'new-password' : 'current-password'; error.textContent = '';
    };
    const form = h('form', { onsubmit: async (e: Event) => {
      e.preventDefault(); submit.disabled = true; error.textContent = '';
      try {
        const result = await (registering ? api.register : api.login)(name.value, password.value);
        this.setUser(result.user, result.playing);
        dialog.close();
        if (next) this.onOnline(next);
      } catch (problem) { error.textContent = (problem as Error).message; } finally { submit.disabled = false; }
    } }, title, h('p', null, 'Your account keeps your level and match history. There is no email, so a lost password cannot be recovered.'),
      h('label', { for: 'auth-name' }, 'Name'), name, h('label', { for: 'auth-password' }, 'Password'), password, error, h('div.buttons', null, submit, swap));
    label();
    const dialog = openDialog(form);
  }

  private async showProfile(user: User) {
    const history = h('div', null, 'Loading…'), board = h('div');
    openDialog(h('div.profile', null, h('h2', null, user.name), h('p', null, `Level ${levelOf(user.xp)}. ${user.wins} won, ${user.losses} lost.`),
      h('h3', null, 'Recent matches'), history, h('h3', null, 'Most wins'), board,
      h('div.buttons', null, h('button', { onclick: async (e: Event) => { await api.logout().catch(() => {}); this.setUser(null); (e.target as Element).closest('dialog')!.close(); this.onOnline(null); } }, 'Sign out'))));
    try {
      const [rows, leaders] = await Promise.all([api.history(), api.leaderboard()]);
      history.replaceChildren(rows.length ? h('ul.history', null, rows.map((r) => h('li', { class: r.won ? 'won' : 'lost' }, h('img', { src: this.portraits[r.champion], alt: '' }), h('b', null, r.won ? 'Won' : 'Lost'), h('span', null, `${r.kills} / ${r.deaths} / ${r.assists}`), h('span', null, clock(r.seconds))))) : h('p', null, 'No online matches yet.'));
      board.replaceChildren(leaders.length ? h('ol.leaders', null, leaders.map((l) => h('li', null, h('b', null, l.name), h('span', null, `${l.wins} won, ${l.losses} lost`)))) : h('p', null, 'Nobody has finished a match yet.'));
    } catch (problem) { history.textContent = (problem as Error).message; }
  }

  // ---------------------------------------------------------------- actions: play, wait, room
  showActions() {
    this.roster.hidden = false;
    const online = (request: LobbyRequest) => () => (this.user ? this.onOnline(request) : this.signIn(request));
    if (this.playing) return this.actions.replaceChildren(h('p', null, 'Your match is still going.'), h('button.primary', { onclick: () => this.onOnline(null) }, 'Rejoin match'));
    const code = h('input', { maxLength: 5, 'aria-label': 'Room code', placeholder: 'Room code', autocapitalize: 'characters' });
    this.actions.replaceChildren(...[
      ONLINE && h('button.primary', { onclick: () => online({ t: 'queue', champion: this.champion })() }, 'Play online'),
      h('button', { class: ONLINE ? '' : 'primary', onclick: () => this.onPractice() }, 'Practice against bots'),
      ONLINE && h('button', { onclick: () => online({ t: 'createRoom', champion: this.champion })() }, 'Create room'),
      ONLINE && h('form.join', { onsubmit: (e: Event) => { e.preventDefault(); if (code.value.trim()) online({ t: 'joinRoom', champion: this.champion, code: code.value })(); } }, code, h('button', { type: 'submit' }, 'Join')),
    ].filter((n): n is Exclude<typeof n, false> => !!n));
  }
  private cancel = () => { this.onLobby({ t: 'leave' }); this.showActions(); };
  showConnecting() { this.actions.replaceChildren(h('p', null, 'Connecting…')); }
  showQueue(waiting: number, startsIn: number) {
    this.roster.hidden = true; // the pick is locked in from here on
    this.actions.replaceChildren(h('p', null, `${waiting} of ${TEAM_SIZE * 2} players. Bots fill the rest in ${startsIn}s.`), h('button', { onclick: this.cancel }, 'Leave queue'));
  }
  showRoom(room: RoomState) {
    this.roster.hidden = true;
    const host = room.host === this.user?.name;
    this.actions.replaceChildren(h('div.room', null,
      h('p', null, 'Room ', h('b.code', null, room.code), h('button.link', { onclick: (e: Event) => { void navigator.clipboard?.writeText(room.code); (e.target as Element).textContent = 'Copied'; } }, 'Copy')),
      h('div.sides', null, [0, 1].map((team) => h('ul', { class: team ? 'ember' : 'tide' }, h('li.side', null, TEAM_NAMES[team]), Array.from({ length: TEAM_SIZE }, (_, i) => { const p = room.players.filter((q) => q.team === team)[i]; return h('li', null, p ? [h('img', { src: this.portraits[p.champion], alt: '' }), p.name] : h('i', null, 'Bot')); })))),
      h('div.buttons', null, host ? h('button.primary', { onclick: () => this.onLobby({ t: 'startRoom' }) }, 'Start match') : h('p', null, `Waiting for ${room.host} to start.`), h('button', { onclick: () => this.onLobby({ t: 'switchTeam' }) }, 'Switch side'), h('button', { onclick: this.cancel }, 'Leave'))));
  }
  showError(message: string) { this.showActions(); this.actions.prepend(h('p.error', { role: 'alert' }, message)); }

  // ---------------------------------------------------------------- dialogs
  showHelp() {
    const rows: [string, string][] = [
      ['Right click', 'Move, or attack what you clicked'], ['Q W E R', 'Abilities. Hold to aim, release to cast'], ['D F', 'Skip (short hop) and Second Wind (heal)'], ['Ctrl + Q W E R', 'Learn or improve an ability'],
      ['A, then click', 'Attack-move'], ['S', 'Stop'], ['B', 'Recall home'], ['P', 'Shop'], ['1 to 6', 'Use an item'], ['Space / Y', 'Centre camera / lock or free it'], ['G or Alt + click', 'Ping'], ['Tab', 'Scores'], ['Enter / Shift + Enter', 'Team chat / everyone'],
    ];
    openDialog(h('div.help', null, h('h2', null, 'How to play'),
      h('p', null, 'Put out the two Watchlights on the causeway, then the enemy Beacon. Minions march on their own; walk in with them so the Watchlight shoots them instead of you.'),
      h('p', null, 'Land the last hit on minions for gold, then spend it at your fountain. Reeds hide anyone standing in them. The Bellwether on the north path strengthens the team that beats it.'),
      h('dl', null, rows.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
      h('p.touch', null, 'On a touch screen: tap to move or attack, tap an ability and then tap where it should go.')));
  }
  showSettings(extra: HTMLElement[] = []) {
    const set = <K extends keyof Settings>(key: K, value: Settings[K]) => { settings[key] = value; saveSettings(); };
    const toggle = (key: 'lockCamera' | 'quickCast' | 'edgePan', text: string) => h('label.check', null, h('input', { type: 'checkbox', checked: settings[key], onchange: (e: any) => set(key, e.target.checked) }), text);
    openDialog(h('div.settings', null, h('h2', null, 'Settings'),
      h('label', { for: 'volume' }, 'Volume'), h('input', { id: 'volume', type: 'range', min: '0', max: '1', step: '0.05', value: String(settings.volume), oninput: (e: any) => set('volume', Number(e.target.value)) }),
      h('label', { for: 'quality' }, 'Graphics'), h('select', { id: 'quality', onchange: (e: any) => set('quality', e.target.value) }, (['auto', 'high', 'low'] as const).map((q) => h('option', { value: q, selected: settings.quality === q }, { auto: 'Automatic', high: 'High', low: 'Low' }[q]))), h('small', null, 'Applies after a reload.'),
      toggle('quickCast', 'Cast on key release'), toggle('lockCamera', 'Camera follows champion'), toggle('edgePan', 'Move a free camera at screen edges'), extra.length ? h('div.buttons', null, extra) : null));
  }
  showResult(r: MatchResult) {
    openDialog(h('div.result', { class: r.winner === r.team ? 'won' : 'lost' }, h('h2', null, r.winner === r.team ? 'Their light is out' : 'Our light is out'),
      h('p', null, `${TEAM_NAMES[r.winner]} won in ${clock(r.seconds)}.`), scoreTables(r.score, this.portraits, r.you)));
  }
}

export function openDialog(content: HTMLElement) {
  const dialog = h('dialog', { onclose: () => dialog.remove(), onclick: (e: MouseEvent) => { if (e.target === dialog) dialog.close(); } },
    h('button.close', { onclick: () => dialog.close(), 'aria-label': 'Close' }, '×'), content);
  dialog.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
