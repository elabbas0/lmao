import * as THREE from 'three';
import { settings } from '../settings';
import { Actor } from './actor';
import { CHAMPION_LOOKS } from './looks';

const SUN = new THREE.Vector3(-8, 17, 7);

/** The one WebGL renderer, plus sky, light and shadow shared by the match and the menu. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(38, 1, 1, 140);
  readonly sun = new THREE.DirectionalLight(0xffe6c0, 3.1);
  readonly sky = new THREE.HemisphereLight(0xbcd6f2, 0x5c6a3e, 1.5);
  readonly detail: 'high' | 'low';
  readonly environment: THREE.Texture;
  private pixelRatio: number;
  private slowFrames = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.detail = settings.quality === 'auto' ? (navigator.hardwareConcurrency > 4 && innerWidth > 900 ? 'high' : 'low') : settings.quality;
    this.pixelRatio = Math.min(devicePixelRatio, this.detail === 'high' ? 2 : 1.25);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.setClearColor(0x0a1210);
    this.renderer.shadowMap.enabled = this.detail === 'high';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.04;
    Object.assign(this.sun.shadow.camera, { left: -17, right: 17, top: 15, bottom: -15, near: 1, far: 52 });
    this.environment = this.paintSky();
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  createScene() {
    const scene = new THREE.Scene();
    scene.environment = this.environment;
    scene.environmentIntensity = 0.45;
    scene.add(this.sun, this.sun.target, this.sky);
    return scene;
  }

  /** A small gradient sky, only ever seen as reflections in armour and water. */
  private paintSky() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 32;
    const g = c.getContext('2d')!, fill = g.createLinearGradient(0, 0, 0, 32);
    for (const [at, color] of [[0, '#9fc4ee'], [0.42, '#ffe9c8'], [0.52, '#8f8a62'], [1, '#2a3320']] as const) fill.addColorStop(at, color);
    g.fillStyle = fill; g.fillRect(0, 0, 64, 32);
    g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(20, 7, 3, 0, 7); g.fill();
    const sky = new THREE.CanvasTexture(c); sky.mapping = THREE.EquirectangularReflectionMapping; sky.colorSpace = THREE.SRGBColorSpace;
    return new THREE.PMREMGenerator(this.renderer).fromEquirectangular(sky).texture;
  }

  /** Keep the shadow map centred on what the camera is looking at, snapped to avoid shimmer. */
  followLight(x: number, z: number) {
    const snap = (34 / 2048) * 8;
    this.sun.target.position.set(Math.round(x / snap) * snap, 0, Math.round(z / snap) * snap);
    this.sun.position.copy(this.sun.target.position).add(SUN);
  }

  resize() {
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** On auto quality, trade resolution for frame rate when the machine cannot keep up. */
  watchPerformance(dt: number) {
    if (settings.quality !== 'auto' || document.hidden) return;
    this.slowFrames = dt > 1 / 42 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    if (this.slowFrames < 90 || this.pixelRatio <= 0.75) return;
    this.slowFrames = 0;
    this.pixelRatio = Math.max(0.75, this.pixelRatio * 0.8);
    this.resize();
  }
}

export interface Portraits { /** Square face, for the HUD and lists. */ face: string; /** Tall half-body card, for champion select. */ card: string }

/** Champion pictures, rendered once from the actual models. */
export function renderPortraits(stage: Stage): Record<string, Portraits> {
  const { renderer } = stage, scene = stage.createScene(), camera = new THREE.PerspectiveCamera(24, 1, 0.1, 30), result: Record<string, Portraits> = {};
  stage.followLight(0, 0);
  stage.sun.position.set(-3, 5, 6);
  const rim = new THREE.DirectionalLight(0xffffff, 5); rim.position.set(3, 3, -4); scene.add(rim);
  renderer.setPixelRatio(1);
  const shoot = (w: number, h: number, look: THREE.Vector3, from: THREE.Vector3, tint: number) => {
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.position.copy(from); camera.lookAt(look); camera.updateProjectionMatrix();
    renderer.setClearColor(0, 0);
    renderer.render(scene, camera);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!, glow = g.createRadialGradient(w * 0.6, h * 0.35, 4, w / 2, h / 2, h * 0.75), hex = `#${tint.toString(16).padStart(6, '0')}`;
    g.fillStyle = '#0d1118'; g.fillRect(0, 0, w, h);
    glow.addColorStop(0, `${hex}b0`); glow.addColorStop(0.5, `${hex}40`); glow.addColorStop(1, `${hex}00`);
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
    g.drawImage(renderer.domElement, 0, 0);
    return c.toDataURL('image/webp', 0.9);
  };
  for (const [id, look] of Object.entries(CHAMPION_LOOKS)) {
    const actor = new Actor({ ...look, idle: look.ready ?? look.idle }, { lit: true, facing: 0.25 });
    rim.color.set(look.rim);
    scene.add(actor.root);
    actor.root.rotation.y = 0.3;
    actor.root.updateMatrixWorld(true);
    const head = actor.bone('Head')!.getWorldPosition(new THREE.Vector3()), eye = head.clone().add(new THREE.Vector3(0, 0.03, 0));
    result[id] = {
      face: shoot(160, 160, eye, eye.clone().add(new THREE.Vector3(-0.4, 0.08, 1.95)), look.rim),
      card: shoot(260, 380, new THREE.Vector3(head.x * 0.7, head.y - 0.28, 0), new THREE.Vector3(-0.7, head.y + 0.05, 3.9), look.rim),
    };
    scene.remove(actor.root);
    actor.dispose();
  }
  renderer.setClearColor(0x0a1210, 1);
  stage.resize();
  return result;
}
