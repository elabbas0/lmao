import * as THREE from 'three';
import { createChampionModel } from './models/champions';
import { box, createFactory, glow, ball, tube, type Model, type Shape } from './models/kit';
import { createUnitModel } from './models/units';
import type { Stage } from './stage';
import type { Entity } from '../world';
import { animate, type Pose } from './animate';

/** The menu backdrop: the chosen champion on a pier at the edge of town. */
export class MenuScene {
  private scene: THREE.Scene;
  private model: Model | null = null;
  private pose: Pose = { walkPhase: 0, heading: 0 };
  private frame = 0; private last = performance.now(); private time = 0;
  private actor = { id: 1, kind: 'champion', facing: Math.PI / 2 - 0.25, path: [], speed: 0, dashing: false, flags: 0, attackAt: -9, attackLength: 0.3, castAt: -9, castLength: 0.35, diedAt: -1, hurtAt: -9, range: 100 } as unknown as Entity;
  private lights: THREE.Object3D[] = [];
  private water: THREE.ShaderMaterial;

  constructor(private stage: Stage) {
    this.scene = stage.createScene();
    this.scene.fog = new THREE.Fog(0x12414c, 14, 46);
    const planks: Shape[] = [];
    for (let i = 0; i < 16; i++) planks.push(box(3.4 + Math.sin(i * 7) * 0.2, 0.12, 0.42, i % 3 ? 0x7a5b3e : 0x6a4d34, [Math.sin(i * 3) * 0.06, -0.06, 1.6 - i * 0.46]));
    for (const x of [-1.6, 1.6]) for (const z of [1.4, -1.4, -4.4]) planks.push(tube(0.13, 0.15, 2.4, 0x4a3b2c, [x, -0.4, z]), tube(0.16, 0.16, 0.08, 0x8d8672, [x, 0.8, z]));
    planks.push(...glow(ball(0.13, 0xffc070, [-1.6, 1.02, -1.4]), ball(0.13, 0xffc070, [1.6, 1.02, -4.4])));
    this.scene.add(createFactory({ pier: { pivot: [0, 0, 0], shapes: planks } })().root);
    for (const [team, x, z, s] of [[0, -7.5, -17, 1.25], [1, 13, -27, 1.1]] as const) {
      const tower = createUnitModel('beacon', team);
      tower.root.position.set(x, -0.6, z); tower.root.scale.setScalar(s);
      this.scene.add(tower.root); this.lights.push(tower.parts.lamp);
    }
    this.water = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uTime; varying vec3 vW;
        void main() {
          float far = smoothstep(8.0, 46.0, length(vW - cameraPosition));
          float wave = sin(vW.x * 1.3 + sin(vW.z * 0.9 + uTime * 0.6) * 1.6 + uTime * 0.4) * sin(vW.z * 3.1 - uTime * 0.8 + sin(vW.x * 0.7) * 1.2);
          vec3 c = mix(vec3(0.03, 0.17, 0.21), vec3(0.09, 0.32, 0.36), smoothstep(-0.2, 1.0, wave) * 0.6);
          c += smoothstep(0.86, 1.0, wave) * vec3(0.3, 0.38, 0.34) * (1.0 - far);
          gl_FragColor = vec4(mix(c, vec3(0.0067, 0.053, 0.0728), far), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(140, 90).rotateX(-Math.PI / 2), this.water);
    sea.position.set(0, -0.75, -25);
    this.scene.add(sea);
  }

  show(champion: string) {
    if (this.model) this.scene.remove(this.model.root);
    this.model = createChampionModel(champion);
    this.scene.add(this.model.root);
    this.actor.castAt = this.time;
  }

  start() { cancelAnimationFrame(this.frame); this.last = performance.now(); this.frame = requestAnimationFrame(this.render); }
  stop() { cancelAnimationFrame(this.frame); }

  private render = (at: number) => {
    this.frame = requestAnimationFrame(this.render);
    const dt = Math.min(0.1, (at - this.last) / 1000), { camera, renderer } = this.stage;
    this.last = at; this.time += dt;
    this.water.uniforms.uTime.value = this.time;
    for (const l of this.lights) l.rotation.y = this.time;
    if (this.model) animate(this.model, this.pose, this.actor, this.time, dt);
    const wide = camera.aspect > 1.2;
    camera.position.set(Math.sin(this.time * 0.15) * 0.12, 1.75, wide ? 5.6 : 7.6);
    camera.lookAt(0, wide ? 1.12 : 0.55, 0);
    this.stage.followLight(0, 0);
    this.stage.sun.position.set(4, 7, 7);
    renderer.setClearColor(0x12414c);
    renderer.render(this.scene, camera);
  };
}
