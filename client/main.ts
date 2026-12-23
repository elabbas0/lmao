import '@fontsource/grenze/latin-600.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './style.css';
import type { LobbyRequest, ServerMessage } from '../game/protocol';
import { unlockAudio } from './audio/audio';
import { GameView, type MatchResult } from './gameView';
import { api } from './net/api';
import { SocketConnection, type Connection } from './net/connection';
import { PracticeConnection } from './net/practice';
import { loadAssets } from './render/assets';
import { MenuScene } from './render/menuScene';
import { renderPortraits, Stage } from './render/stage';
import { h } from './ui/dom';
import { Menu, ONLINE } from './ui/menu';

const app = document.getElementById('app')!;
let stage: Stage;
try { stage = new Stage(document.getElementById('scene') as HTMLCanvasElement); }
catch (error) { app.append(h('p.fatal', null, 'This game needs WebGL, which this browser has turned off or does not support.')); throw error; }

const bar = h('i'), loading = h('div.loading', null, h('h1', null, 'LMAO'), h('p', null, 'Legends, Minions And Others'), h('div.progress', { role: 'progressbar', 'aria-label': 'Loading' }, bar));
app.append(loading);
try { await Promise.all([loadAssets((share) => { bar.style.transform = `scaleX(${share})`; }), document.fonts.load('600 20px Grenze'), document.fonts.load('700 20px "Alegreya Sans"')]); }
catch (error) { loading.append(h('p.error', null, 'The game files did not load. Check your connection and reload the page.')); throw error; }

const portraits = renderPortraits(stage);
const menu = new Menu(portraits), backdrop = new MenuScene(stage);
let connection: Connection | null = null, view: GameView | null = null;
let retries = 0;

menu.onChampion = (id) => backdrop.show(id);
menu.onPractice = () => use(new PracticeConnection(menu.champion, menu.user?.name ?? 'You'));
menu.onOnline = (request) => void goOnline(request);
menu.onLobby = (request) => connection?.send(request);
addEventListener('pointerdown', unlockAudio);
addEventListener('keydown', unlockAudio);

backdrop.show(menu.champion);
showMenu();
if (ONLINE) void refreshAccount();

async function refreshAccount() {
  const me = await api.me().catch(() => null);
  menu.setUser(me?.user ?? null, me?.playing);
}

function showMenu() {
  view?.dispose(); view = null;
  app.replaceChildren(menu.root);
  menu.showActions();
  backdrop.start();
}

/** Connect if needed, then ask for something. With no request, the server drops us into our running match. */
async function goOnline(request: LobbyRequest | null) {
  if (!menu.user) { connection?.close(); connection = null; return; }
  if (connection instanceof SocketConnection && request) return connection.send(request);
  connection?.close();
  menu.showConnecting();
  try { use(await SocketConnection.open()); if (request) connection!.send(request); }
  catch (error) { menu.showError((error as Error).message); }
}

function use(next: Connection) {
  connection?.close();
  connection = next;
  next.onMessage = (message) => { if (connection === next) receive(message); };
  next.onClose = (reason) => { if (connection === next) void lost(reason); };
}

function receive(message: ServerMessage) {
  switch (message.t) {
    case 'welcome':
      retries = 0;
      backdrop.stop();
      view?.dispose();
      document.querySelectorAll('dialog').forEach((d) => d.close());
      view = new GameView(stage, connection!, message, app, portraits);
      view.onFinish = finish;
      view.onMenu = openGameMenu;
      return;
    case 'tick': return view?.receive(message);
    case 'queued': return menu.showQueue(message.waiting, message.startsIn);
    case 'room': return menu.showRoom(message.room);
    case 'error': if (view) showMenu(); return menu.showError(message.message);
  }
}

function finish(result: MatchResult) {
  if (connection instanceof PracticeConnection) { connection.close(); connection = null; }
  showMenu();
  menu.showResult(result);
  if (ONLINE) void refreshAccount();
}

function leaveMatch() {
  connection?.close(); connection = null;
  showMenu();
  if (ONLINE) void refreshAccount();
}

function openGameMenu() {
  const online = connection instanceof SocketConnection;
  const leave = h('button', { onclick: () => { leave.closest('dialog')!.close(); leaveMatch(); } }, online ? 'Leave match (a bot takes over)' : 'End practice');
  menu.showSettings([leave, h('button', { onclick: () => menu.showHelp() }, 'How to play')]);
}

/** Dropped mid-match: the server holds our place, so keep trying for a while. */
async function lost(reason: string) {
  connection = null;
  if (!view || reason.startsWith('Signed in')) { if (view) showMenu(); return menu.showError(reason); }
  app.append(h('div.reconnecting', { role: 'status' }, 'Connection lost. Reconnecting…'));
  while (retries++ < 8) {
    await new Promise((r) => setTimeout(r, Math.min(5000, 500 * retries)));
    try { use(await SocketConnection.open()); setTimeout(() => { document.querySelector('.reconnecting') && leaveMatch(); }, 2500); return; } catch { /* try again */ }
  }
  retries = 0;
  showMenu();
  menu.showError('Could not reconnect to the match.');
}

// For poking at a running match from the browser console during development.
if (import.meta.env.DEV) Object.assign(window, { lmao: { stage, portraits, get view() { return view; }, get connection() { return connection; } } });
