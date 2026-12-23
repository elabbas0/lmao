import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fountain, landDistance, MAP, REEDS, ROCKS } from '../../game/map';
import { createRandom, distToSegment } from '../../game/math';
import { ball, box, cone, createFactory, glow, tube } from './models/kit';
import { TEAM_COLOR } from './models/units';

/** World units per metre: the simulation thinks in hundreds, the renderer in ones. */
export const SCALE = 0.01;
const W = MAP.width * SCALE, H = MAP.height * SCALE;
export const animatedUniforms = { uTime: { value: 0 } };

export function createTerrain(detail: 'high' | 'low') {
  const group = new THREE.Group();
  group.add(createGround(detail), createWater(), createReeds(detail), ...createProps());
  return group;
}

// ---------------------------------------------------------------- ground
function createGround(detail: 'high' | 'low') {
  const cols = 260, rows = 118, margin = 1.5;
  const geometry = new THREE.PlaneGeometry(W + margin * 2, H + margin * 2, cols, rows);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(W / 2, 0, H / 2);
  const position = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const shore = landDistance({ x: x / SCALE, y: z / SCALE });
    position.setY(i, shore > 0 ? 0 : Math.max(-1.4, shore * 0.012));
    uv.setXY(i, x / W, 1 - z / H);
  }
  geometry.computeVertexNormals();
  const texture = new THREE.CanvasTexture(paintGround(detail === 'high' ? 4096 : 2048));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = detail === 'high' ? 8 : 2;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: texture }));
  mesh.receiveShadow = true;
  return mesh;
}

/** Paints the whole map once: marsh, worn paths, laid stone for the lane, plazas for the towns. */
function paintGround(width: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = Math.round((width * MAP.height) / MAP.width);
  const g = canvas.getContext('2d')!, random = createRandom(7);
  const scale = width / MAP.width;
  g.scale(scale, scale);
  g.fillStyle = '#6d7f49'; g.fillRect(0, 0, MAP.width, MAP.height);

  // Mottled marsh grass.
  const greens = ['#7b8f4f', '#64783f', '#869a58', '#5b7040', '#8c9450', '#73894f'];
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = greens[(random() * greens.length) | 0]; g.globalAlpha = 0.16 + random() * 0.25;
    g.beginPath(); g.ellipse(random() * MAP.width, random() * MAP.height, 30 + random() * 130, 18 + random() * 60, random() * 3, 0, 7); g.fill();
  }
  for (let i = 0; i < 16000; i++) {
    const x = random() * MAP.width, y = random() * MAP.height, s = 8 + random() * 14;
    g.strokeStyle = random() < 0.5 ? '#a3b46a' : '#4b5e35'; g.globalAlpha = 0.45; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (random() - 0.5) * 8, y - s); g.stroke();
  }

  // Trodden earth along the marsh paths.
  g.lineCap = g.lineJoin = 'round';
  const trail = (points: number[][]) => {
    for (const [lineWidth, color, alpha] of [[250, '#8d7c50', 0.35], [170, '#9c8757', 0.55], [90, '#ae9a69', 0.5]] as const) {
      g.lineWidth = lineWidth; g.strokeStyle = color; g.globalAlpha = alpha;
      g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    }
  };
  for (const flip of [(y: number) => y, (y: number) => MAP.height - y]) {
    trail([[1250, 1750], [2350, 1130], [3500, 850], [5000, 790], [6500, 850], [7650, 1130], [8750, 1750]].map(([x, y]) => [x, flip(y)]));
    for (const x of [3080, 5000, 6920]) trail([[x, flip(900)], [x, flip(1800)]]);
  }

  paveLane(g, random);
  for (const team of [0, 1] as const) paveTown(g, random, team);
  shadeShore(g, canvas.width, canvas.height);
  return canvas;
}

function slab(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, random: () => number, base: number[]) {
  const shade = (random() - 0.5) * 26;
  const j = () => (random() - 0.5) * 9;
  g.fillStyle = `rgb(${base.map((c) => Math.round(c + shade)).join(',')})`;
  g.beginPath(); g.moveTo(x + 4 + j(), y + 4 + j()); g.lineTo(x + w - 4 + j(), y + 4 + j()); g.lineTo(x + w - 4 + j(), y + h - 4 + j()); g.lineTo(x + 4 + j(), y + h - 4 + j()); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,248,225,.22)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 8, y + 8); g.lineTo(x + w - 8, y + 8); g.stroke();
}

function paveLane(g: CanvasRenderingContext2D, random: () => number) {
  const half = 330, row = 82;
  g.globalAlpha = 0.85; g.fillStyle = '#6b6248';
  g.beginPath(); g.moveTo(1000, MAP.laneY - half);
  for (let x = 1000; x <= 9000; x += 120) g.lineTo(x, MAP.laneY - half - random() * 50);
  for (let x = 9000; x >= 1000; x -= 120) g.lineTo(x, MAP.laneY + half + random() * 50);
  g.fill();
  g.globalAlpha = 1;
  for (let r = 0; r < (half * 2) / row; r++) for (let x = 1000 - random() * 90; x < 9000;) {
    const w = 90 + random() * 90, y = MAP.laneY - half + r * row;
    const edge = Math.abs(y + row / 2 - MAP.laneY) / half;
    if (random() > (edge - 0.55) * 1.3) slab(g, x, y, w, row, random, [176, 163, 132]);
    x += w;
  }
  // Moss creeping back in.
  for (let i = 0; i < 520; i++) {
    const x = 1000 + random() * 8000, side = random() < 0.5 ? -1 : 1, y = MAP.laneY + side * half * Math.sqrt(random()) * 1.05;
    g.globalAlpha = 0.2 + random() * 0.25; g.fillStyle = random() < 0.5 ? '#74864a' : '#5f7242';
    g.beginPath(); g.ellipse(x, y, 20 + random() * 60, 12 + random() * 30, random() * 3, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}

function paveTown(g: CanvasRenderingContext2D, random: () => number, team: 0 | 1) {
  const cx = team ? MAP.width - 1230 : 1230, home = fountain(team), tint = team ? [188, 156, 126] : [158, 168, 158];
  g.fillStyle = '#5f5a48';
  g.beginPath(); g.arc(cx, MAP.laneY, 640, 0, 7); g.fill();
  g.beginPath(); g.arc(home.x, home.y, 420, 0, 7); g.fill();
  for (let ring = 0; ring < 7; ring++) {
    const r0 = 210 + ring * 60, count = Math.round((r0 * 6.28) / 120);
    for (let i = 0; i < count; i++) {
      const a0 = ((i + (ring % 2) / 2) / count) * 6.283, a1 = a0 + 6.283 / count, pad = 5 / r0;
      const shade = (random() - 0.5) * 24;
      g.fillStyle = ring === 3 ? `#${TEAM_COLOR[team].toString(16)}` : `rgb(${tint.map((c) => Math.round(c + shade)).join(',')})`;
      g.globalAlpha = ring === 3 ? 0.75 : 1;
      g.beginPath(); g.arc(cx, MAP.laneY, r0 + 55, a0 + pad, a1 - pad); g.arc(cx, MAP.laneY, r0 + 3, a1 - pad, a0 + pad, true); g.fill();
    }
  }
  g.globalAlpha = 1;
  for (const [r, color] of [[390, '#8d8672'], [330, `#${TEAM_COLOR[team].toString(16)}`], [290, '#d8cdb0'], [120, '#8d8672']] as const) { g.fillStyle = color; g.beginPath(); g.arc(home.x, home.y, r, 0, 7); g.fill(); }
  g.fillStyle = '#8d8672';
  for (let i = 0; i < 8; i++) { g.save(); g.translate(home.x, home.y); g.rotate(i * 0.785); g.beginPath(); g.moveTo(-26, 0); g.lineTo(0, -270); g.lineTo(26, 0); g.fill(); g.restore(); }
}

/** Darken and wet the ground as it nears the water. */
function shadeShore(g: CanvasRenderingContext2D, width: number, height: number) {
  const w = 500, h = 220, small = document.createElement('canvas');
  small.width = w; small.height = h;
  const s = small.getContext('2d')!, image = s.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = landDistance({ x: ((x + 0.5) / w) * MAP.width, y: ((y + 0.5) / h) * MAP.height }), i = (y * w + x) * 4;
    const sand = Math.max(0, 1 - Math.abs(d - 25) / 65), wet = Math.max(0, Math.min(1, (10 - d) / 40));
    image.data.set(wet > 0.01 ? [70, 74, 58, 90 + wet * 150] : [196, 178, 128, sand * 175], i);
  }
  s.putImageData(image, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, width, height);
}

// ---------------------------------------------------------------- water
function createWater() {
  // Bake distance-to-shore so the shader can draw foam and shallows.
  const w = 256, h = 160, pad = 2000, data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = { x: (x / (w - 1)) * (MAP.width + pad * 2) - pad, y: (y / (h - 1)) * (MAP.height + pad * 2) - pad };
    data[y * w + x] = Math.max(0, Math.min(255, 255 + landDistance(p) * 0.42));
  }
  const shore = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  shore.minFilter = shore.magFilter = THREE.LinearFilter;
  shore.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    uniforms: { uShore: { value: shore }, ...animatedUniforms },
    vertexShader: `varying vec2 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform sampler2D uShore; uniform float uTime; varying vec2 vWorld;
      vec2 hash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
      float cells(vec2 p) {
        vec2 i = floor(p), f = fract(p); float a = 1.0, b = 1.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 o = vec2(x, y); float d = length(o + 0.5 + 0.42 * sin(uTime * 0.7 + 6.28 * hash(i + o)) - f);
          if (d < a) { b = a; a = d; } else if (d < b) b = d;
        }
        return b - a;
      }
      void main() {
        vec2 uv = (vWorld * 100.0 + ${pad}.0) / vec2(${MAP.width + pad * 2}.0, ${MAP.height + pad * 2}.0);
        float shore = texture2D(uShore, clamp(uv, 0.0, 1.0)).r;
        vec3 color = mix(vec3(0.035, 0.17, 0.215), vec3(0.09, 0.36, 0.38), smoothstep(0.1, 0.95, shore));
        float web = 1.0 - smoothstep(0.0, 0.09, cells(vWorld * 0.42 + vec2(uTime * 0.05, 0.0)));
        color += web * mix(0.035, 0.13, shore) * vec3(0.7, 1.0, 0.95);
        float lap = shore + 0.012 * sin(uTime * 1.3 + vWorld.x * 1.7 + sin(vWorld.y * 2.1) * 2.0);
        color = mix(color, vec3(0.78, 0.9, 0.84), smoothstep(0.945, 0.965, lap) * 0.75 + smoothstep(0.02, 0.0, abs(lap - 0.89)) * 0.25);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W + 80, H + 80).rotateX(-Math.PI / 2), material);
  mesh.position.set(W / 2, -0.42, H / 2);
  return mesh;
}

// ---------------------------------------------------------------- plants and props
function createReeds(detail: 'high' | 'low') {
  const blade = (x: number, z: number, h: number, lean: number) => {
    const g = new THREE.ConeGeometry(0.035, h, 3).toNonIndexed();
    g.translate(0, h / 2, 0); g.rotateZ(lean); g.translate(x, 0, z);
    const c = new THREE.Color(0x7f9a45), t = new THREE.Color(0xd2c878), colors: number[] = [];
    for (let i = 0; i < g.attributes.position.count; i++) c.clone().lerp(t, g.attributes.position.getY(i) / 1.5).toArray(colors, i * 3);
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return g;
  };
  const geometry = mergeGeometries([blade(0, 0, 1.45, 0.05), blade(0.1, 0.06, 1.15, -0.2), blade(-0.1, 0.05, 1.25, 0.22), blade(0.03, -0.1, 1.0, -0.1), blade(-0.05, 0.12, 0.85, 0.3)]);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = animatedUniforms.uTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = position;
      float sway = position.y * position.y * 0.09;
      transformed.x += sin(uTime * 1.6 + instanceMatrix[3].x * 0.9 + instanceMatrix[3].z) * sway;`);
  };
  const density = detail === 'high' ? 0.0017 : 0.0009, random = createRandom(11), spots: THREE.Matrix4[] = [];
  for (const r of REEDS) for (let i = 0; i < r.w * r.h * density; i++) {
    const s = 0.8 + random() * 0.5;
    spots.push(new THREE.Matrix4().compose(
      new THREE.Vector3((r.x + random() * r.w) * SCALE, 0, (r.y + random() * r.h) * SCALE),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * 6), new THREE.Vector3(s, s, s)));
  }
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  spots.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.receiveShadow = true;
  return mesh;
}

/** Static scenery, merged into a few meshes: rocks, mooring posts, lamps and the stilt-house towns. */
function createProps() {
  const random = createRandom(23), stone = [0x8b8577, 0x9c9583, 0x777266];
  const shapes = [];
  for (const r of ROCKS) for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + random(), s = r.r * SCALE * (i ? 0.45 + random() * 0.25 : 0.95), off = i ? r.r * SCALE * 0.65 : 0;
    shapes.push({ ...ball(s, stone[i % 3], [r.x * SCALE + Math.cos(a) * off, s * 0.4, r.y * SCALE + Math.sin(a) * off], [1, 1.1 + random() * 0.5, 1]), rot: [random(), random() * 6, 0] as [number, number, number] });
  }
  // Lamp posts march along both edges of the lane.
  for (let x = 1900; x <= 8100; x += 620) for (const side of [-1, 1]) {
    const px = x * SCALE, pz = (MAP.laneY + side * 455) * SCALE;
    if (REEDS.some((r) => Math.abs(r.x + r.w / 2 - x) < r.w / 2 + 60 && Math.sign(r.y - MAP.laneY) === side && Math.abs(r.y - MAP.laneY) < 600)) continue;
    shapes.push(tube(0.05, 0.08, 1.7, 0x4a3b2c, [px, 0.85, pz]), box(0.5, 0.05, 0.05, 0x4a3b2c, [px, 1.65, pz - side * 0.18], [0, Math.PI / 2, 0]), tube(0.1, 0.13, 0.05, 0x3a3f45, [px, 1.56, pz - side * 0.38]), ...glow(ball(0.1, x < 5000 ? 0xa8f0e8 : 0xffc070, [px, 1.44, pz - side * 0.38])));
  }
  // Rotting piles where the old road used to be wider.
  for (let i = 0; i < 260; i++) {
    const p = { x: random() * MAP.width, y: random() * MAP.height }, d = landDistance(p);
    if (d > -30 || d < -190) continue;
    const h = 0.7 + random() * 0.8;
    shapes.push(tube(0.07, 0.09, h, 0x5a4a3a, [p.x * SCALE, h / 2 - 0.5, p.y * SCALE], [random() * 0.2, 0, random() * 0.2], 6));
  }
  for (const team of [0, 1]) for (let i = 0; i < 15; i++) {
    const angle = 1.15 + (i / 14) * (Math.PI * 2 - 2.3), r = 830 + 130 + random() * 130;
    const x = 900 + Math.cos(angle) * r, y = MAP.laneY + Math.sin(angle) * r;
    if (landDistance({ x, y }) > -70 || distToSegment({ x, y }, { x: 1300, y: 1700 }, { x: 2350, y: 1080 }) < 330) continue;
    shapes.push(...stiltHouse((team ? MAP.width - x : x) * SCALE, y * SCALE, team ? -angle + Math.PI : angle, TEAM_COLOR[team], random));
  }
  return [createFactory({ all: { pivot: [0, 0, 0], shapes } })().root];
}

function stiltHouse(x: number, z: number, angle: number, roof: number, random: () => number) {
  const w = 0.9 + random() * 0.5, h = 0.8 + random() * 0.5, wall = [0xd9ccb0, 0xc4b08c, 0xb8bfae][(random() * 3) | 0];
  const yaw = -angle + Math.PI / 2, at = (dx: number, y: number, dz: number): [number, number, number] =>
    [x + dx * Math.cos(yaw) + dz * Math.sin(yaw), y, z - dx * Math.sin(yaw) + dz * Math.cos(yaw)];
  return [
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => tube(0.06, 0.06, 1.3, 0x4a3b2c, at(a * w * 0.42, 0, b * w * 0.42), undefined, 5)),
    box(w * 1.2, 0.1, w * 1.2, 0x5c4a38, at(0, 0.45, 0), [0, yaw, 0]), box(w, h, w, wall, at(0, 0.5 + h / 2, 0), [0, yaw, 0]),
    cone(w * 0.92, 0.75, roof, at(0, 0.87 + h, 0), [0, yaw + Math.PI / 4, 0], 4), box(0.16, 0.34, 0.16, 0x857b6a, at(w * 0.25, 1.1 + h, 0), [0, yaw, 0]),
    ...glow(box(0.2, 0.24, w * 1.02, 0xffd98a, at(0.15, 0.55 + h * 0.5, 0), [0, yaw, 0])),
  ];
}
