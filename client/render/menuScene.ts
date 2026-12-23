import * as THREE from 'three';
import type { Entity } from '../world';
import { Actor, createTower, type Building } from './actor';
import { CHAMPION_LOOKS } from './looks';
import { SCALE, shared } from './materials';
import { Particles } from './particles';
import type { Stage } from './stage';
import { sharedTerrain } from './terrain';

/** Where the champion stands: on the road, with a Watchtower and the forest behind. */
const SPOT = new THREE.Vector3(4050 * SCALE, 0, 2130 * SCALE);

/** Which way the camera looks: 0 is straight north, positive is towards the enemy base. */
const TURN = 0.78, AHEAD = new THREE.Vector3(Math.sin(TURN), 0, -Math.cos(TURN)), RIGHT = new THREE.Vector3(Math.cos(TURN), 0, Math.sin(TURN));
const around = (right: number, up: number, ahead: number) => SPOT.clone().addScaledVector(RIGHT, right).addScaledVector(AHEAD, ahead).setY(up);

/** The menu backdrop: the chosen champion standing in the real map. */
export class MenuScene {
  private scene: THREE.Scene;
  private actor: Actor | null = null;
  private tower: Building;
  private embers = new Particles();
  private frame = 0; private last = performance.now(); private time = 0;
  private entity = { id: 1, kind: 'champion', facing: Math.PI / 2 + TURN - 0.2, path: [], speed: 0, dashing: false, flags: 0, attackAt: -9, attackLength: 0.3, castAt: -9, castLength: 0.5, castSlot: 0, diedAt: -1, hurtAt: -9, range: 100 } as unknown as Entity;
  private key = new THREE.SpotLight(0xffe2b8, 90, 16, 0.6, 0.8, 1.4); private rim = new THREE.DirectionalLight(0x9fc8ff, 2.6);

  constructor(private stage: Stage) {
    this.scene = stage.createScene();
    this.scene.fog = new THREE.Fog(0x2b3d3e, 12, 48);
    this.tower = createTower(0);
    this.tower.root.position.copy(around(4.6, 0, 9));
    this.key.position.copy(around(-3, 4.5, -5)); this.key.target.position.copy(SPOT).setY(1.2);
    this.rim.position.copy(around(4, 5, 5)); this.rim.target.position.copy(SPOT);
    this.scene.add(this.tower.root, this.embers.points, this.key, this.key.target, this.rim, this.rim.target);
  }

  show(champion: string) {
    if (this.actor) { this.scene.remove(this.actor.root); this.actor.dispose(); }
    this.actor = new Actor(CHAMPION_LOOKS[champion], { solo: true, facing: 0.2 - TURN });
    this.actor.root.position.copy(SPOT);
    this.scene.add(this.actor.root);
    this.embers.burst(SPOT.x, 0.2, SPOT.z, 40, 3, { color: CHAMPION_LOOKS[champion].rim, sprite: 'spark', size: 0.35, life: 1, gravity: -1, drag: 2, spread: 0.7 });
    this.entity.castAt = this.time; this.entity.castSlot = 3;
  }

  start() { this.scene.add(sharedTerrain(this.stage.detail)); cancelAnimationFrame(this.frame); this.last = performance.now(); this.frame = requestAnimationFrame(this.render); }
  stop() { cancelAnimationFrame(this.frame); }

  private render = (at: number) => {
    this.frame = requestAnimationFrame(this.render);
    const dt = Math.min(0.1, (at - this.last) / 1000), { camera, renderer } = this.stage;
    this.last = at; this.time += dt; shared.uTime.value += dt;
    this.actor?.update(this.entity, this.time, dt);
    this.tower.animate(this.time);
    if (Math.random() < dt * 9) this.embers.spawn(SPOT.x + (Math.random() - 0.5) * 9, 0.2 + Math.random() * 3, SPOT.z + (Math.random() - 0.7) * 6, 0.2, 0.16, 0, { color: 0xffe08a, size: 0.09 + Math.random() * 0.08, life: 4 });
    this.embers.update(dt);
    // The champion stands right of the text on wide screens, and above the panels on tall ones.
    const wide = camera.aspect > 1.2, sway = Math.sin(this.time * 0.18) * 0.16;
    camera.position.copy(around(sway - (wide ? 0.5 : 0), 1.6, wide ? -6 : -8.4));
    camera.lookAt(around(wide ? -0.35 : 0, wide ? 1.5 : 0.6, 0));
    this.stage.followLight(SPOT.x, SPOT.z);
    renderer.setClearColor(0x2b3d3e);
    renderer.render(this.scene, camera);
  };
}
