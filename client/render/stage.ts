import * as THREE from 'three';
import { settings } from '../settings';
import { createChampionModel } from './models/champions';
import { SCALE } from './terrain';

const SUN = new THREE.Vector3(-9, 17, 9);

/** The one WebGL renderer, plus sky, light and shadow shared by the match and the menu. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 120);
  readonly sun = new THREE.DirectionalLight(0xffe2b8, 2.7);
  readonly sky = new THREE.HemisphereLight(0xbfe4e6, 0x6b6a48, 1.75);
  readonly detail: 'high' | 'low';
  private pixelRatio: number;
  private slowFrames = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.detail = settings.quality === 'auto' ? (navigator.hardwareConcurrency > 4 && innerWidth > 900 ? 'high' : 'low') : settings.quality;
    this.pixelRatio = Math.min(devicePixelRatio, this.detail === 'high' ? 2 : 1.25);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x0b2c36);
    this.renderer.shadowMap.enabled = this.detail === 'high';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 14, bottom: -14, near: 1, far: 50 });
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  createScene() {
    const scene = new THREE.Scene();
    scene.add(this.sun, this.sun.target, this.sky);
    return scene;
  }

  /** Keep the shadow map centred on what the camera is looking at, snapped to avoid shimmer. */
  followLight(x: number, z: number) {
    const snap = 32 / 2048 * 8;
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

/** Small painted-looking portraits, rendered once from the actual models. */
export function renderPortraits(stage: Stage, ids: string[], size = 176): Record<string, string> {
  const { renderer } = stage, scene = stage.createScene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
  stage.followLight(0, 0);
  stage.sun.position.set(3, 6, 6);
  renderer.setPixelRatio(1); renderer.setSize(size, size, false);
  const copy = document.createElement('canvas');
  copy.width = copy.height = size;
  const result: Record<string, string> = {};
  for (const id of ids) {
    const { root, parts } = createChampionModel(id);
    scene.add(root);
    const face = parts.head.getWorldPosition(new THREE.Vector3());
    camera.position.set(0.8, face.y + 0.35, 2.9); camera.lookAt(0, face.y + 0.02, 0);
    renderer.setClearColor(0x1b4a54);
    renderer.render(scene, camera);
    copy.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    result[id] = copy.toDataURL('image/png');
    scene.remove(root);
  }
  renderer.setClearColor(0x0b2c36);
  stage.resize();
  return result;
}
export { SCALE };
