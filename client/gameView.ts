import * as THREE from 'three';
import { CHAMPIONS } from '../game/champions';
import { TECHNIQUES } from '../game/champions/techniques';
import { MAP, type Team } from '../game/map';
import type { AbilitySlot, CastSlot, GameEvent, ScoreRow, ServerMessage, WelcomeMessage } from '../game/protocol';
import { play } from './audio/audio';
import type { Connection } from './net/connection';
import { Aim } from './render/aim';
import { animate, type Pose } from './render/animate';
import { Effects } from './render/effects';
import { Fog } from './render/fog';
import { createChampionModel } from './render/models/champions';
import type { Model } from './render/models/kit';
import { createUnitModel, TEAM_LIGHT } from './render/models/units';
import { Overlay } from './render/overlay';
import type { Stage } from './render/stage';
import { animatedUniforms, createTerrain, SCALE } from './render/terrain';
import { saveSettings, settings } from './settings';
import { h } from './ui/dom';
import { CAST_KEYS, Hud } from './ui/hud';
import { Minimap } from './ui/minimap';
import { Shop } from './ui/shop';
import { World, type Entity } from './world';

export interface MatchResult { winner: Team; team: Team; you: number; score: ScoreRow[]; seconds: number }
interface Actor { model: Model; pose: Pose; ring?: THREE.Mesh }

let terrain: THREE.Group | null = null;
const ringGeometry = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);

/** Runs one match on screen: input in, orders out, server messages to pictures. */
export class GameView {
  onFinish: (result: MatchResult) => void = () => {};
  onMenu: () => void = () => {};
  private world: World;
  private scene: THREE.Scene;
  private actors = new Map<number, Actor>();
  private fading: { entity: Entity; actor: Actor }[] = [];
  private effects = new Effects(); private aim = new Aim(); private fog = new Fog(); private overlay = new Overlay();
  private hud: Hud; private shop: Shop; private minimap: Minimap;
  private focus = { x: 0, y: 0 }; private zoom = 1; private shake = 0;
  private pointer = { x: innerWidth / 2, y: innerHeight / 2, inside: false };
  private aiming: CastSlot | null = null; private attackMoveArmed = false; private hovered: Entity | null = null;
  private centering = false;
  private frame = 0; private lastFrame = performance.now(); private hudAt = 0;
  private abort = new AbortController();
  private raycaster = new THREE.Raycaster(); private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private root = h('div.game');

  constructor(private stage: Stage, private connection: Connection, private welcome: WelcomeMessage, container: HTMLElement, portraits: Record<string, string>) {
    this.world = new World(welcome.you, welcome.team);
    this.world.onEvent = (e) => this.handleEvent(e);
    this.world.onRemove = (e, died) => this.removeActor(e, died);
    terrain ??= createTerrain(stage.detail);
    this.scene = stage.createScene();
    this.scene.add(terrain, this.fog.mesh, this.effects.group, this.aim.group);

    const faces = Object.fromEntries(Object.entries(portraits).map(([id, src]) => [id, Object.assign(new Image(), { src })]));
    this.minimap = new Minimap(this.fog.canvas, faces);
    this.minimap.onPoint = (x, y, button, ping) => {
      if (ping) return this.connection.send({ t: 'ping', x, y });
      if (button === 2) return this.connection.send({ t: 'move', x, y });
      settings.lockCamera = false;
      this.focus = { x, y };
    };
    const send = (c: Parameters<Connection['send']>[0]) => { if (c.t === 'buy') play('buy'); connection.send(c); };
    this.hud = new Hud(this.world, welcome.champion, send, this.minimap.canvas, portraits);
    this.shop = new Shop(this.world, welcome.champion, send);
    this.hud.onAbility = (slot) => this.startAiming(slot, false);
    this.hud.onShop = () => this.shop.toggle();
    this.hud.onMenu = () => this.onMenu();
    this.shop.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.shop.root.addEventListener('wheel', (e) => e.stopPropagation());
    this.root.append(this.overlay.canvas, this.hud.root, this.shop.root);
    container.replaceChildren(this.root);
    this.bindInput();
    this.frame = requestAnimationFrame(this.render);
  }

  receive(message: ServerMessage) {
    if (message.t !== 'tick') return;
    const first = !this.world.self;
    this.world.apply(message);
    if (first && this.world.me) {
      this.focus = { x: this.world.me.x, y: this.world.me.y };
      this.hud.announce('Hold the lane. Put out their Beacon.');
      if (this.world.now < 5) this.shop.toggle(true);
    }
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.abort.abort();
    this.hud.dispose(); this.overlay.dispose(); this.root.remove();
    document.body.style.cursor = '';
    this.fog.mesh.geometry.dispose();
  }

  // ---------------------------------------------------------------- frame
  private render = (at: number) => {
    this.frame = requestAnimationFrame(this.render);
    const dt = Math.min(0.1, (at - this.lastFrame) / 1000);
    this.lastFrame = at;
    this.stage.watchPerformance(dt);
    this.world.advance(dt);
    animatedUniforms.uTime.value += dt;
    this.updateCamera(dt);
    this.updateActors(dt);
    this.updateAim();
    this.effects.update(this.world, dt);
    this.aim.update(dt);
    this.fog.update(this.world);
    this.stage.renderer.render(this.scene, this.stage.camera);
    this.overlay.draw(this.world, this.stage.camera, dt);
    if (at < this.hudAt) return;
    this.hudAt = at + 66;
    this.hud.update(Math.round(this.connection.rtt));
    this.shop.update();
    this.minimap.draw(this.world, this.viewCorners());
  };

  private updateCamera(dt: number) {
    const { me } = this.world, { camera } = this.stage;
    if (me && (settings.lockCamera || this.centering)) {
      const k = 1 - Math.exp(-dt * 14);
      this.focus.x += (me.x - this.focus.x) * k; this.focus.y += (me.y - this.focus.y) * k;
    } else if (settings.edgePan && this.pointer.inside && document.hasFocus()) {
      const edge = 12, step = 2600 * dt;
      if (this.pointer.x < edge) this.focus.x -= step;
      if (this.pointer.x > innerWidth - edge) this.focus.x += step;
      if (this.pointer.y < edge) this.focus.y -= step;
      if (this.pointer.y > innerHeight - edge) this.focus.y += step;
    }
    this.focus.x = Math.min(MAP.width - 200, Math.max(200, this.focus.x)); this.focus.y = Math.min(MAP.height - 100, Math.max(300, this.focus.y));
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const jolt = () => (Math.random() - 0.5) * this.shake * 0.35;
    // Narrow screens pull back so the player still sees a useful width of lane.
    const pull = this.zoom * Math.max(1, 1.25 / this.stage.camera.aspect), x = this.focus.x * SCALE + jolt(), z = this.focus.y * SCALE + jolt();
    camera.position.set(x, 16.5 * pull, z + 10.8 * pull);
    camera.lookAt(x, 0, z + 0.4);
    camera.updateMatrixWorld();
    this.stage.followLight(x, z);
  }

  private updateActors(dt: number) {
    const { time } = this.world;
    for (const e of this.world.entities.values()) {
      const actor = this.actors.get(e.id) ?? this.createActor(e);
      actor.model.root.position.set(e.x * SCALE, 0, e.y * SCALE);
      animate(actor.model, actor.pose, e, time, dt);
      if (actor.ring) { actor.ring.position.set(e.x * SCALE, 0.045, e.y * SCALE); actor.ring.visible = !(e.flags & 1); }
      this.showStatus(e);
    }
    this.fading = this.fading.filter(({ entity, actor }) => {
      animate(actor.model, actor.pose, entity, time, dt);
      if (entity.kind === 'tower' || entity.kind === 'beacon' || time - entity.diedAt < 2.6) return true;
      this.scene.remove(actor.model.root);
      return false;
    });
  }

  private createActor(e: Entity): Actor {
    const model = e.kind === 'champion' ? createChampionModel(e.model) : createUnitModel(e.model, e.team);
    const actor: Actor = { model, pose: { walkPhase: 0, heading: Math.PI / 2 - e.facing } };
    if (e.kind === 'champion') {
      const color = e.id === this.world.you ? 0x8df29a : TEAM_LIGHT[e.team];
      actor.ring = new THREE.Mesh(ringGeometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false }));
      actor.ring.scale.setScalar(0.72); actor.ring.renderOrder = 2;
      this.scene.add(actor.ring);
    }
    this.scene.add(model.root);
    this.actors.set(e.id, actor);
    return actor;
  }

  private removeActor(e: Entity, died: boolean) {
    const actor = this.actors.get(e.id);
    if (!actor) return;
    this.actors.delete(e.id);
    if (actor.ring) this.scene.remove(actor.ring);
    if (!died) { this.scene.remove(actor.model.root); return; }
    e.diedAt = this.world.time;
    if (e.kind === 'tower' || e.kind === 'beacon') {
      this.scene.remove(actor.model.root);
      const ruin = createUnitModel('rubble', e.team);
      ruin.root.position.copy(actor.model.root.position);
      if (e.kind === 'beacon') ruin.root.scale.setScalar(1.9);
      this.scene.add(ruin.root);
      for (let i = 0; i < 4; i++) this.effects.particles.burst(e.x * SCALE, 0.6 + i, e.y * SCALE, i % 2 ? 0xffd9a0 : 0xb9ad96, 30, 6, 0.6, 1.2);
      this.shake = 1;
      return;
    }
    this.fading.push({ entity: e, actor });
  }

  /** Ambient particles for burning, hasted and marked units. */
  private showStatus(e: Entity) {
    const p = this.effects.particles, x = e.x * SCALE, z = e.y * SCALE;
    if (e.flags & 256 && Math.random() < 0.4) p.spawn(x + (Math.random() - 0.5) * 0.6, 0.4 + Math.random(), z + (Math.random() - 0.5) * 0.6, 0, 1.6, 0, 0xff7a2e, 0.28, 0.5);
    if (e.flags & 512 && Math.random() < 0.15) p.spawn(x + (Math.random() - 0.5) * 0.8, 0.6 + Math.random() * 1.2, z + (Math.random() - 0.5) * 0.8, 0, 0.3, 0, 0xc7b0ff, 0.2, 0.5);
    if (e.flags & 128 && e.path.length && Math.random() < 0.4) p.spawn(x, 0.3, z, 0, 0.4, 0, 0xfff0b0, 0.24, 0.35);
    if (e.flags & 2 && Math.random() < 0.3) { const a = this.world.time * 7; p.spawn(x + Math.cos(a) * 0.5, 2.3, z + Math.sin(a) * 0.5, 0, 0, 0, 0xffe08a, 0.24, 0.35); }
    if (e.flags & 32 && Math.random() < 0.5) { const a = Math.random() * 6.28; p.spawn(x + Math.cos(a) * 0.9, 0.1, z + Math.sin(a) * 0.9, 0, 2.6, 0, 0x9fe8ff, 0.22, 0.9); }
  }

  // ---------------------------------------------------------------- events
  private handleEvent(event: GameEvent) {
    this.effects.handle(event, this.world);
    this.hud.handle(event);
    const { world } = this, near = (x: number, y: number) => Math.max(0, 1 - Math.hypot(x - this.focus.x, y - this.focus.y) / 1700);
    switch (event.k) {
      case 'damage': { const e = world.entities.get(event.id); if (e) { this.overlay.addNumber(e, event.amount, event.type, event.crit); if (event.type !== 'heal') play('hit', near(e.x, e.y) * 0.7); } if (event.id === world.you && e && event.amount > e.maxHp * 0.12) this.shake = Math.max(this.shake, 0.35); break; }
      case 'attack': { const e = world.entities.get(event.id); if (e?.kind === 'champion') play(e.range > 250 ? 'shoot' : 'swing', near(e.x, e.y)); break; }
      case 'cast': { const e = world.entities.get(event.id); if (e) play('cast', near(e.x, e.y)); break; }
      case 'fx': if (event.fx === 'blast') play('blast', near(event.x, event.y) * Math.min(1, event.r / 250)); break;
      case 'gold': this.overlay.addText(`+${event.amount}`, event.x, event.y, 1.2, '#ffd75c', 17); play('gold'); break;
      case 'levelUp': if (event.id === world.you) play('level'); break;
      case 'kill': play(event.victim === world.you ? 'death' : 'kill', 0.8); break;
      case 'objective': play('tower'); break;
      case 'ping': this.minimap.ping(event.x, event.y, world.time); this.aim.showClick(event.x, event.y, false); play('ping'); break;
      case 'end': {
        play(event.winner === world.team ? 'win' : 'lose');
        // Let the lighthouse fall before covering it with a results screen.
        setTimeout(() => this.onFinish({ winner: event.winner, team: world.team, you: world.you, score: world.score, seconds: world.now }), 3200);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- picking
  private toGround(clientX: number, clientY: number) {
    this.raycaster.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), this.stage.camera);
    const hit = this.raycaster.ray.intersectPlane(this.ground, new THREE.Vector3());
    return hit ? { x: hit.x / SCALE, y: hit.z / SCALE } : { ...this.focus };
  }
  private viewCorners() { return [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]].map(([x, y]) => this.toGround(x, y)); }

  /** The unit under the cursor, measured on screen so tall models are as easy to click as they look. */
  private pick(filter: (e: Entity) => boolean, slack = 1) {
    let best: Entity | null = null, bestD = Infinity;
    for (const e of this.world.entities.values()) {
      if (e.flags & 1 || !filter(e)) continue;
      const tall = e.kind === 'beacon' ? 4 : e.kind === 'tower' ? 2.6 : e.kind === 'champion' ? 1.9 : 1;
      const foot = this.overlay.project(this.stage.camera, e.x * SCALE, 0, e.y * SCALE), top = this.overlay.project(this.stage.camera, e.x * SCALE, tall, e.y * SCALE);
      if (!foot.visible) continue;
      const height = Math.max(12, foot.y - top.y), t = Math.min(1, Math.max(0, (foot.y - this.pointer.y) / height));
      const d = Math.hypot(this.pointer.x - (foot.x + (top.x - foot.x) * t), this.pointer.y - (foot.y - height * t));
      const reach = Math.max(18, e.radius * SCALE * height / tall) * 1.25 * slack;
      if (d < reach && d - (e.kind === 'champion' ? 14 : 0) < bestD) { best = e; bestD = d; }
    }
    return best;
  }
  private isEnemy = (e: Entity) => e.team !== this.world.team && !(e.flags & 64);

  private updateAim() {
    this.hovered = this.pick(this.isEnemy);
    this.aim.showHover(this.hovered, true);
    document.body.style.cursor = this.attackMoveArmed || this.hovered ? 'crosshair' : '';
    const { me } = this.world;
    if (me && this.aiming !== null) this.aim.showAbility(this.abilityAt(this.aiming), me, this.toGround(this.pointer.x, this.pointer.y));
    else if (me && this.attackMoveArmed) this.aim.showRange(me, (this.world.self?.stats.range ?? 0) + 65);
    else this.aim.hideAbility();
  }

  // ---------------------------------------------------------------- abilities
  private abilityAt(slot: CastSlot) { return [...CHAMPIONS[this.welcome.champion].abilities, ...TECHNIQUES][slot]; }

  /** `quick` abilities fire when the key is released; otherwise the next click confirms. */
  private startAiming(slot: CastSlot, quick: boolean) {
    const { self, me } = this.world;
    if (!self || !me || (slot < 4 && !self.ranks[slot])) return play('denied');
    if (self.readyAt[slot] > this.world.now + 0.25) return play('denied');
    if (this.abilityAt(slot).targeting === 'self') return this.castAt(slot);
    this.aiming = slot; this.attackMoveArmed = false;
    if (!quick) this.hud.setAiming(slot);
  }
  private cancelAiming() { this.aiming = null; this.attackMoveArmed = false; this.hud.setAiming(null); }

  private castAt(slot: CastSlot) {
    const def = this.abilityAt(slot), p = this.toGround(this.pointer.x, this.pointer.y);
    const target = def.targeting !== 'unit' ? undefined : this.pick(def.affects === 'ally' ? (e) => e.team === this.world.team && e.kind === 'champion' : (e) => this.isEnemy(e) && e.kind !== 'tower' && e.kind !== 'beacon', 2)?.id;
    if (def.targeting === 'unit' && def.affects === 'enemy' && target === undefined) play('denied');
    else this.connection.send({ t: 'cast', slot, x: p.x, y: p.y, id: target });
    this.cancelAiming();
  }

  private command(attackMove = false) {
    const p = this.toGround(this.pointer.x, this.pointer.y);
    const target = this.pick(this.isEnemy);
    if (target) { this.connection.send({ t: 'attack', id: target.id }); this.aim.showClick(target.x, target.y, true); }
    else { this.connection.send({ t: attackMove ? 'attackMove' : 'move', ...p }); this.aim.showClick(p.x, p.y, attackMove); }
  }

  // ---------------------------------------------------------------- input
  private bindInput() {
    const options = { signal: this.abort.signal }, { canvas } = this.stage;
    let repeat = 0;
    const track = (e: PointerEvent) => { this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.inside = true; };
    addEventListener('pointermove', (e) => {
      track(e);
      // Holding the right button keeps steering, a few times a second.
      if (e.buttons & 2 && e.target === canvas && performance.now() - repeat > 120) { repeat = performance.now(); this.connection.send({ t: 'move', ...this.toGround(e.clientX, e.clientY) }); }
    }, options);
    document.addEventListener('pointerleave', () => { this.pointer.inside = false; }, options);
    canvas.addEventListener('pointerdown', (e) => {
      track(e);
      (document.activeElement as HTMLElement | null)?.blur();
      const primary = e.button === 0, touch = e.pointerType !== 'mouse';
      if (e.altKey && primary) return this.connection.send({ t: 'ping', ...this.toGround(e.clientX, e.clientY) });
      if (primary && this.aiming !== null) return this.castAt(this.aiming);
      if (primary && this.attackMoveArmed) { this.command(true); return this.cancelAiming(); }
      if (e.button === 2 || touch) { repeat = performance.now(); this.cancelAiming(); this.command(); }
    }, options);
    addEventListener('contextmenu', (e) => e.preventDefault(), options);
    canvas.addEventListener('wheel', (e) => { this.zoom = Math.min(1.3, Math.max(0.6, this.zoom * (1 + Math.sign(e.deltaY) * 0.07))); }, { ...options, passive: true });
    addEventListener('blur', () => { this.hud.showScores(false); this.centering = false; }, options);
    addEventListener('keydown', (e) => this.keyDown(e), options);
    addEventListener('keyup', (e) => {
      if (e.code === 'Tab') this.hud.showScores(false);
      if (e.code === 'Space') this.centering = false;
      const slot = CAST_KEYS.indexOf(e.code.replace('Key', ''));
      if (settings.quickCast && slot >= 0 && this.aiming === slot) this.castAt(slot as CastSlot);
    }, options);
  }

  private keyDown(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
    const key = e.code.replace(/^(Key|Digit)/, ''), slot = CAST_KEYS.indexOf(key) as CastSlot | -1;
    const handled = () => e.preventDefault();
    if (slot >= 0) {
      if ((e.ctrlKey || e.metaKey) && slot > 3) return;
      handled();
      if (e.repeat) return;
      if ((e.ctrlKey || e.metaKey || e.shiftKey) && slot < 4) this.connection.send({ t: 'levelUp', slot: slot as AbilitySlot });
      else this.startAiming(slot as CastSlot, settings.quickCast);
      return;
    }
    if (e.ctrlKey || e.metaKey) return;
    if (/^[1-6]$/.test(key)) return this.connection.send({ t: 'use', slot: Number(key) - 1 });
    switch (key) {
      case 'A': this.aiming = null; this.attackMoveArmed = true; break;
      case 'S': this.connection.send({ t: 'stop' }); break;
      case 'B': this.connection.send({ t: 'recall' }); break;
      case 'G': this.connection.send({ t: 'ping', ...this.toGround(this.pointer.x, this.pointer.y) }); break;
      case 'P': if (!e.repeat) this.shop.toggle(); break;
      case 'Y': if (!e.repeat) { settings.lockCamera = !settings.lockCamera; saveSettings(); this.hud.announce(settings.lockCamera ? 'Camera locked' : 'Camera free'); } break;
      case 'Space': handled(); this.centering = true; break;
      case 'Tab': handled(); this.hud.showScores(true); break;
      case 'Enter': handled(); this.hud.openChat(e.shiftKey); break;
      case 'Escape': if (this.shop.open) this.shop.toggle(false); else if (this.aiming !== null || this.attackMoveArmed) this.cancelAiming(); else this.onMenu(); break;
    }
  }
}
