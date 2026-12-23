import * as THREE from 'three';
import { fountain, landDistance, MAP, REEDS, ROCKS } from '../../game/map';
import { createRandom } from '../../game/math';
import { prop } from './actor';
import { model, texture } from './assets';
import { TEAM_COLOR, TEAM_LIGHT } from './looks';
import { dress, repaint, SCALE, shared, type Finish } from './materials';

const W = MAP.width * SCALE, H = MAP.height * SCALE;
/** How far the scenery continues past the playable map, in world units. */
const MARGIN = { x: 1500, y: 1500 };
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- shape of the land
const lattice = (() => { const r = createRandom(5); return Float32Array.from({ length: 4096 }, r); })();
/** Smooth noise from 0 to 1. */
function noise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const at = (a: number, b: number) => lattice[((a & 63) + (b & 63) * 64)];
  return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
}
const riverCentre = (y: number) => 5000 + Math.sin(y / 420) * 55;
const riverDistance = (x: number, y: number) => Math.abs(x - riverCentre(y));

/** Ground height in metres. Open ground is flat apart from the riverbed; everything else rises into cliffs. */
export function heightAt(x: number, y: number) {
  const d = landDistance({ x, y }), river = 1 - smooth(120, 235, riverDistance(x, y));
  if (d > 0) return -0.34 * river;
  const cliff = smooth(0, 75, -d) * (1.25 + noise(x / 170, y / 170) * 0.7) + smooth(150, 700, -d) * 1.2 + smooth(20, 90, -d) * (noise(x / 60, y / 60) - 0.5) * 0.5;
  return cliff - river * (0.34 + cliff * 0.92);
}

let terrain: THREE.Group | null = null;
/** The Vale itself. Built once, then moved between the menu and the match. */
export function sharedTerrain(detail: 'high' | 'low') {
  if (!terrain) {
    terrain = new THREE.Group();
    terrain.add(createGround(detail), createRiver(), ...createStrongholds(), createForest(detail));
    terrain.traverse((o) => { o.updateMatrixWorld(); o.matrixAutoUpdate = false; });
  }
  return terrain;
}

// ---------------------------------------------------------------- ground
/** Paint weights: red dirt, green lane cobbles, blue stronghold slabs, alpha cliff. */
function paintSplat() {
  const w = 1024, h = 592, data = new Uint8Array(w * h * 4), spanX = MAP.width + MARGIN.x * 2, spanY = MAP.height + MARGIN.y * 2;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = ((i + 0.5) / w) * spanX - MARGIN.x, y = ((j + 0.5) / h) * spanY - MARGIN.y, d = landDistance({ x, y });
    const rough = (noise(x / 90, y / 90) - 0.5) * 2, fine = (noise(x / 34 + 9, y / 34) - 0.5) * 2, off = Math.abs(y - MAP.laneY), river = riverDistance(x, y);
    const lane = (1 - smooth(215, 275, off + rough * 45 + fine * 26)) * smooth(900, 1000, x) * smooth(900, 1000, MAP.width - x) * smooth(170, 245, river + fine * 22);
    const edge = 1 - smooth(270, 430, off + rough * 70), inJungle = off > 480 ? smooth(75, 175, d + rough * 60) * 0.9 : 0;
    let base = 0;
    for (const [cx, r] of [[1080, 640], [520, 560]]) base = Math.max(base, 1 - smooth(r - 30, r + 40, Math.hypot(Math.min(x, MAP.width - x) - cx, y - MAP.laneY) + fine * 14 + rough * 16));
    const cliff = d > 0 ? 0 : smooth(0, 30, -d) * (1 - smooth(85, 190, -d) * 0.8), bank = 1 - smooth(150, 300, river + rough * 40);
    data.set([Math.max(edge * 0.8, inJungle, bank), lane * (1 - base), base * smooth(-10, 20, d), cliff].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)), (j * w + i) * 4);
  }
  const t = new THREE.DataTexture(data, w, h);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function createGround(detail: 'high' | 'low') {
  const step = detail === 'high' ? 0.36 : 0.6, w = W + MARGIN.x * SCALE * 2, h = H + MARGIN.y * SCALE * 2;
  const geometry = new THREE.PlaneGeometry(w, h, Math.round(w / step), Math.round(h / step)).rotateX(-Math.PI / 2).translate(W / 2, 0, H / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) position.setY(i, heightAt(position.getX(i) / SCALE, position.getZ(i) / SCALE));
  geometry.computeVertexNormals();

  const material = dress(new THREE.MeshStandardMaterial({ roughness: 0.94 }), {});
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      uSplat: { value: paintSplat() }, uGrass: { value: texture('grass') }, uDirt: { value: texture('dirt') }, uCobble: { value: texture('cobble') }, uSlabs: { value: texture('slabs') }, uCliff: { value: texture('cliff') },
      uCobbleN: { value: texture('cobble-normal') }, uSlabsN: { value: texture('slabs-normal') }, uCliffN: { value: texture('cliff-normal') },
    });
    shader.vertexShader = `varying vec3 vSpot;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    shader.fragmentShader = `varying vec3 vSpot;
      uniform sampler2D uSplat, uGrass, uDirt, uCobble, uSlabs, uCliff, uCobbleN, uSlabsN, uCliffN;
      vec4 paint; vec2 steep;
      vec3 light(sampler2D t, vec2 uv) { return texture2D(t, uv).rgb; }
      ${shader.fragmentShader}`
      .replace('#include <map_fragment>', `
        vec2 p = vSpot.xz;
        paint = texture2D(uSplat, (p + vec2(${(MARGIN.x * SCALE).toFixed(1)}, ${(MARGIN.y * SCALE).toFixed(1)})) / vec2(${w.toFixed(1)}, ${h.toFixed(1)}));
        steep = abs(vNormal.x) > 0.0 ? vec2(p.x + p.y * 0.35, vSpot.y * 1.2 + p.y * 0.55) : p;
        // Two scales of the same grass, so the tiling never shows from above.
        vec3 grass = light(uGrass, p * 0.17) * 0.62 + light(uGrass, p * 0.047 + 0.3) * 0.5;
        float patches = dot(light(uDirt, p * 0.02), vec3(0.4));
        grass *= mix(vec3(0.72, 0.95, 0.74), vec3(1.22, 1.12, 0.72), smoothstep(0.1, 0.34, patches));
        vec3 dirt = light(uDirt, p * 0.16) * vec3(0.98, 1.03, 0.9);
        vec3 cobble = light(uCobble, p * 0.21) * vec3(0.56, 0.545, 0.55);
        vec3 slabs = light(uSlabs, p * 0.17) * vec3(0.6, 0.64, 0.74);
        vec3 cliff = light(uCliff, steep * 0.15) * vec3(0.92, 0.94, 1.02);
        // Stones show through where they stand proud of the soil.
        float proud = dot(cobble, vec3(0.45));
        vec3 c = mix(grass, dirt, smoothstep(0.25, 0.75, paint.r + (dot(dirt, vec3(0.5)) - 0.2) * 0.7));
        float lane = smoothstep(0.32, 0.6, paint.g + (proud - 0.3) * 0.55);
        c = mix(c, cobble, lane);
        float plaza = smoothstep(0.4, 0.6, paint.b + (dot(slabs, vec3(0.4)) - 0.2) * 0.4);
        c = mix(c, slabs, plaza);
        c = mix(c, cliff, smoothstep(0.35, 0.7, paint.a));
        // Damp riverbed, and soft shade under the forest edge.
        c *= mix(vec3(1.0), vec3(0.5, 0.62, 0.66), smoothstep(-0.05, -0.3, vSpot.y));
        diffuseColor.rgb = c * vec3(0.86, 0.9, 0.92);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 bump = vec3(0.0);
        bump += (texture2D(uCobbleN, p * 0.21).xyz * 2.0 - 1.0) * lane * 0.9;
        bump += (texture2D(uSlabsN, p * 0.17).xyz * 2.0 - 1.0) * plaza * 0.8;
        bump += (texture2D(uCliffN, steep * 0.15).xyz * 2.0 - 1.0) * paint.a * 1.1;
        normal = normalize(normal + mat3(viewMatrix) * vec3(bump.x, 0.0, -bump.y));`);
  };
  material.customProgramCacheKey = () => 'ground';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------- river
function createRiver() {
  const length = H + MARGIN.y * SCALE * 2, geometry = new THREE.PlaneGeometry(6.4, length, 1, 60).rotateX(-Math.PI / 2).translate(0, -0.1, H / 2), position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) + riverCentre(position.getZ(i) / SCALE) * SCALE);
  const material = dress(new THREE.MeshStandardMaterial({ color: 0x2b7f8c, roughness: 0.16, metalness: 0.1, transparent: true }), {});
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('uniform sampler2D uFog;', `uniform sampler2D uFog; uniform float uTime;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float value(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        vec2 p = vGround; float across = abs(p.x - ${(5000 * SCALE).toFixed(1)} - sin(p.y / ${(420 * SCALE).toFixed(2)}) * ${(55 * SCALE).toFixed(2)});
        vec2 flow = vec2(p.x * 1.6, p.y * 0.55 - uTime * 0.55);
        float ripple = value(flow * 1.7) * 0.6 + value(flow * 3.9 + 7.0) * 0.4;
        float shore = smoothstep(1.35, 1.95, across + (ripple - 0.5) * 0.35);
        diffuseColor.rgb = mix(vec3(0.025, 0.19, 0.24), vec3(0.1, 0.42, 0.42), smoothstep(0.3, 1.7, across));
        diffuseColor.rgb += smoothstep(0.62, 0.74, ripple) * 0.1;
        float foam = smoothstep(0.1, 0.0, abs(across + (ripple - 0.5) * 0.5 - 1.72)) * 0.8;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.9, 0.86), foam);
        diffuseColor.a = mix(0.8, 0.0, shore) + foam * 0.35;`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + mat3(viewMatrix) * vec3(value(flow * 2.3) - 0.5, 0.0, value(flow * 2.3 + 31.0) - 0.5) * 0.5);');
  };
  material.customProgramCacheKey = () => 'river';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------- forest
interface Spot { x: number; y: number; h: number; size: number; turn: number; tint: number }

/** Forest pieces drawn in bulk: one instanced mesh per material per stretch of map, so off-screen parts are skipped. */
class Planter {
  private spots = new Map<string, Spot[]>();
  constructor(private random: () => number) {}
  /** `size` is the finished height in metres. */
  add(kind: string, x: number, y: number, size: number, sink = 0) {
    if (!this.spots.has(kind)) this.spots.set(kind, []);
    this.spots.get(kind)!.push({ x, y, h: heightAt(x, y) - sink, size, turn: this.random() * 6.28, tint: this.random() });
  }
  build(finishes: (material: string) => Finish) {
    const group = new THREE.Group(), kit = model('forest'), spot = new THREE.Object3D(), tint = new THREE.Color(), dressed = new Map<string, THREE.Material>(), chunk = 1300;
    for (const [kind, spots] of this.spots) {
      const source = kit.getObjectByName(kind)!, box = new THREE.Box3().setFromObject(source), tall = box.max.y - box.min.y;
      const parts: THREE.Mesh[] = [];
      source.updateMatrixWorld(true);
      source.traverse((o) => { if (o instanceof THREE.Mesh) parts.push(o); });
      const chunks = new Map<number, Spot[]>();
      for (const s of spots) { const c = Math.floor(s.x / chunk) + Math.floor(s.y / chunk) * 100; if (!chunks.has(c)) chunks.set(c, []); chunks.get(c)!.push(s); }
      for (const part of parts) {
        const original = part.material as THREE.MeshStandardMaterial;
        let material = dressed.get(original.name);
        if (!material) dressed.set(original.name, material = repaint(original, finishes(original.name)));
        for (const group_ of chunks.values()) {
          const mesh = new THREE.InstancedMesh(part.geometry, material, group_.length);
          group_.forEach((s, i) => {
            const k = s.size / tall;
            spot.position.set(s.x * SCALE, s.h - box.min.y * k, s.y * SCALE); spot.rotation.set(0, s.turn, 0); spot.scale.setScalar(k); spot.updateMatrix();
            mesh.setMatrixAt(i, spot.matrix.clone().multiply(part.matrixWorld));
            mesh.setColorAt(i, tint.setHSL(0.18 + s.tint * 0.14, 0.18, 0.72 + s.tint * 0.24));
          });
          mesh.castShadow = /Rock|Tree|Pine|Bush_Large/.test(kind);
          mesh.receiveShadow = true;
          mesh.computeBoundingSphere();
          group.add(mesh);
        }
      }
    }
    return group;
  }
}

function createForest(detail: 'high' | 'low') {
  const random = createRandom(31), plant = new Planter(random), pick = <T>(list: T[]) => list[(random() * list.length) | 0];
  const full = detail === 'high', trees = ['CommonTree_1', 'CommonTree_1', 'CommonTree_3', 'CommonTree_5', 'CommonTree_5', 'GiantPine_1', 'Pine_1', 'Pine_3'], rocks = ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Rock_Big_1', 'Rock_Big_2'];
  /** The tallest thing that can stand here without hiding open ground behind it from the camera. */
  const headroom = (x: number, y: number) => { let h = 0; while (h < 7 && landDistance({ x, y: y - h * 62 }) < -15) h += 0.5; return h; };

  const step = full ? 118 : 150;
  for (let gy = -MARGIN.y + 60; gy < MAP.height + MARGIN.y * 0.6; gy += step) for (let gx = -MARGIN.x + 60; gx < MAP.width + MARGIN.x; gx += step) {
    const x = gx + (random() - 0.5) * step * 0.9, y = gy + (random() - 0.5) * step * 0.9, d = landDistance({ x, y });
    if (d > -35 || riverDistance(x, y) < 235) continue;
    const room = headroom(x, y), deep = -d;
    if (deep < 95) { // the wall itself: boulders and shrubs along the edge
      const roll = random();
      if (roll < 0.42) plant.add(pick(rocks), x, y, Math.min(room + 0.4, 0.9 + random() * 1.1), 0.25);
      else if (roll < 0.72) plant.add(pick(['Bush_Large', 'Bush_Common_Flowers']), x, y, Math.min(room + 0.3, 0.8 + random() * 0.7), 0.1);
      else if (roll < 0.86) plant.add('Fern_1', x, y, 0.45 + random() * 0.25);
      continue;
    }
    if (deep > 260 && random() < 0.4) continue;
    const size = Math.min(room, 3.6 + random() * 2.8);
    if (size > 2.4) plant.add(x < 900 || x > MAP.width - 900 ? pick(x > 5000 ? ['TwistedTree_1', 'GiantPine_1', 'Pine_1'] : trees) : random() < 0.03 && x > 5600 ? 'TwistedTree_1' : pick(trees), x, y, size, 0.1);
    else plant.add(pick(['Bush_Large', 'Bush_Large', ...rocks]), x, y, Math.max(0.7, Math.min(room + 0.3, 1.5)), 0.15);
  }

  for (const r of ROCKS) { plant.add('Rock_Big_1', r.x, r.y, r.r * SCALE * 2.1, 0.12); for (let i = 0; i < 3; i++) { const a = i * 2.1 + random(); plant.add(pick(rocks.slice(0, 3)), r.x + Math.cos(a) * r.r * 0.72, r.y + Math.sin(a) * r.r * 0.72, 0.45 + random() * 0.3, 0.08); } }

  // Tall brush you can hide in.
  for (const r of REEDS) for (let i = 0; i < r.w * r.h * (full ? 0.0021 : 0.0012); i++) plant.add(random() < 0.8 ? 'Grass_Common_Tall' : 'Bush_Large', r.x + random() * r.w, r.y + random() * r.h, 1.15 + random() * 0.5, 0.05);

  // Small growth on open ground, thicker towards the walls and never on the road.
  for (let i = 0; i < (full ? 5200 : 1500); i++) {
    const x = random() * MAP.width, y = random() * MAP.height, d = landDistance({ x, y }), off = Math.abs(y - MAP.laneY);
    if (d < 4 || off < 250 || riverDistance(x, y) < 190 || random() > 1.15 - d / 230 || Math.min(x, MAP.width - x) < 1750 && off < 640) continue;
    const roll = random();
    if (roll < 0.62) plant.add('Grass_Common_Short', x, y, 0.22 + random() * 0.24);
    else if (roll < 0.75) plant.add('Clover_1', x, y, 0.2 + random() * 0.15);
    else if (roll < 0.85) plant.add('Fern_1', x, y, 0.22 + random() * 0.2);
    else if (roll < 0.9) plant.add('Flower_3_Group', x, y, 0.35 + random() * 0.2);
    else if (roll < 0.93) plant.add('Mushroom_Common', x, y, 0.2 + random() * 0.16);
    else if (roll < 0.96) plant.add('Plant_1', x, y, 0.35 + random() * 0.2);
    else plant.add(pick(['Pebble_Round_1', 'Pebble_Round_3']), x, y, 0.07 + random() * 0.07);
  }
  // River stones and reeds along the banks.
  for (let i = 0; i < 170; i++) {
    const y = -900 + random() * (MAP.height + 1800), side = random() < 0.5 ? -1 : 1, x = riverCentre(y) + side * (165 + random() * 60);
    if (Math.abs(y - MAP.laneY) < 300) plant.add('Pebble_Round_3', x, y, 0.12 + random() * 0.1);
    else plant.add(random() < 0.5 ? 'Rock_Medium_2' : 'Grass_Wispy_Tall', x, y, 0.3 + random() * 0.35, 0.04);
  }

  return plant.build((name) => (/Leaves|Grass|Flowers/.test(name) ? { sway: /Grass/.test(name) ? 0.05 : 0.018, rim: 0xd8f0a0, rimStrength: /Grass/.test(name) ? 0 : 0.16 } : { rim: 0xbcd4e8, rimStrength: /Rock|Path/.test(name) ? 0.22 : 0.08 }));
}

// ---------------------------------------------------------------- strongholds and ruins
function createStrongholds() {
  const pieces: THREE.Object3D[] = [];
  const place = (o: THREE.Object3D, x: number, y: number, turn = 0, lift = 0) => { o.position.set(x * SCALE, Math.max(0, heightAt(x, y)) + lift, y * SCALE); o.rotation.y = turn; pieces.push(o); };
  for (const team of [0, 1]) {
    const at = (x: number) => (team ? MAP.width - x : x), face = team ? -1 : 1, rim = { rim: TEAM_LIGHT[team], rimStrength: 0.35 }, home = fountain(team as 0 | 1);
    // Colonnade around the plaza, standing on the wall.
    for (let i = 0; i < 17; i++) {
      const a = 0.72 + (i / 16) * (Math.PI * 2 - 1.44), x = 900 + Math.cos(a) * 905, y = MAP.laneY + Math.sin(a) * 905;
      if (landDistance({ x, y }) > -25) continue;
      place(prop('pillar', rim, 1.05), at(x), y);
      if (i % 2) place(prop('crystals', { dye: TEAM_COLOR[team], glow: 0.6 }, 0.55), at(x + Math.cos(a) * 95), y + Math.sin(a) * 95, i);
    }
    for (const side of [-1, 1]) {
      place(prop('lion', rim, 0.95), at(1720), MAP.laneY + side * 400, (face * Math.PI) / 2);
      place(prop('gate', rim, 0.95), at(620), MAP.laneY + side * 870, side > 0 ? Math.PI : 0, -0.2);
    }
    place(prop('obelisk', { ...rim, glow: 0.12 }, 1.25), home.x - face * 330, home.y, (face * Math.PI) / 2);
    for (const side of [-1, 1]) place(prop('crystals', { dye: TEAM_COLOR[team], glow: 0.7 }, 1), home.x - face * 250, home.y + side * 250, side);
    pieces.push(createHealingCircle(home.x, home.y, TEAM_COLOR[team]));
  }
  // Fallen masonry by the river and camps.
  const random = createRandom(77);
  for (const [x, y] of [[4560, 1650], [5440, 1650], [4560, 2750], [5440, 2750], [3250, 640], [6750, 640], [3250, 3760], [6750, 3760], [4600, 470], [5400, 470]]) {
    if (landDistance({ x, y }) > 60) continue;
    place(prop('ruins', {}, 1.1), x, y, random() * 6);
    const post = prop('pillar', {}, 0.8); place(post, x + 90, y - 60, random() * 6); post.rotation.z = (random() - 0.5) * 0.35;
  }
  return pieces;
}

/** The glowing seal where champions heal and shop. */
function createHealingCircle(x: number, y: number, color: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime, uColor: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz / 4.8; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vP;
      float ring(float d, float r, float w) { return smoothstep(w, 0.0, abs(d - r)); }
      void main() {
        float d = length(vP), a = atan(vP.y, vP.x), g = 0.0;
        g += ring(d, 0.94, 0.018) + ring(d, 0.84, 0.01) + ring(d, 0.5, 0.012);
        g += ring(d, 0.89, 0.03) * step(0.35, fract(a * 5.0927 + uTime * 0.12)) * 0.6;
        float spokes = abs(fract((a - uTime * 0.1) * 0.95493) - 0.5); g += smoothstep(0.035 / max(d, 0.1), 0.0, spokes * 1.05) * step(0.5, d) * step(d, 0.84) * 0.7;
        g += (0.18 + 0.1 * sin(uTime * 1.6 - d * 9.0)) * smoothstep(1.0, 0.1, d);
        gl_FragColor = vec4(uColor * g * 1.1, g);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.position.set(x * SCALE, 0.03, y * SCALE);
  return mesh;
}
