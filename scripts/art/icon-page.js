// Runs in a browser, driven by icons.ts.
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const S = 256, OUT = 128, work = await (await fetch('/work')).json();
const canvas = (w = S, h = w) => Object.assign(document.createElement('canvas'), { width: w, height: h });
let seed = 1;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Smoky painted backdrop: a glow, sweeping brush strokes and a dark rim. */
function backdrop(g, light, dark, cx = 0.5, cy = 0.45) {
  g.fillStyle = dark; g.fillRect(0, 0, S, S);
  const glow = g.createRadialGradient(cx * S, cy * S, 8, cx * S, cy * S, S * 0.72);
  glow.addColorStop(0, light); glow.addColorStop(0.35, light + '88'); glow.addColorStop(1, light + '00');
  g.globalAlpha = 0.8; g.fillStyle = glow; g.fillRect(0, 0, S, S);
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const a = random() * 6.28, r = S * (0.15 + random() * 0.6), w = 0.3 + random() * 0.9;
    g.globalAlpha = 0.05 + random() * 0.1; g.strokeStyle = random() < 0.5 ? light : dark; g.lineWidth = 6 + random() * 26;
    g.beginPath(); g.arc(cx * S, cy * S, r, a, a + w); g.stroke();
  }
  g.globalAlpha = 1;
}
function finish(g) {
  const v = g.createRadialGradient(S / 2, S * 0.45, S * 0.35, S / 2, S / 2, S * 0.78);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(4,3,8,.75)');
  g.fillStyle = v; g.fillRect(0, 0, S, S);
}
async function store(file, source) {
  const small = canvas(OUT), g = small.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, OUT, OUT);
  await window.save(file, small.toDataURL('image/webp', 0.86));
}

// ---------------------------------------------------------------- items
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(S, S); renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;
const environment = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new T.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -10, 10), models = {};
for (const shot of work.shots) {
  seed = [...shot.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 99991, 7) + 1;
  models[shot.model] ??= new GLTFLoader().loadAsync(`/${shot.model}.glb`);
  const source = (await models[shot.model]).scene, scene = new T.Scene(), pivot = new T.Group(), turn = new T.Group();
  scene.environment = environment; scene.environmentIntensity = 0.7;
  const key = new T.DirectionalLight(0xfff0d8, 4), rim = new T.DirectionalLight(shot.glow[0], 6), rim2 = new T.DirectionalLight(shot.glow[0], 3);
  key.position.set(-1.5, 2.5, 3); rim.position.set(2.5, 1, -2.5); rim2.position.set(-2.5, -1.5, -2);
  scene.add(key, rim, rim2, pivot); pivot.add(turn); turn.add(source);
  source.position.set(0, 0, 0); source.rotation.set(0, 0, 0); source.scale.setScalar(1);
  source.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.visible = !(shot.drop && o.name.includes(shot.drop)); o.material.side = T.DoubleSide; } });
  source.updateMatrixWorld(true);
  const box = new T.Box3(); source.traverse((o) => { if (o.isMesh && o.visible) box.expandByObject(o, true); });
  const size = box.getSize(new T.Vector3()), centre = box.getCenter(new T.Vector3()), axes = ['x', 'y', 'z'].sort((a, b) => size[b] - size[a]);
  source.position.copy(centre).negate();
  // Long things lie along the diagonal with their broad side to the camera; everything else stands up.
  const weapon = shot.roll === undefined || Math.abs(shot.roll) > 1;
  if (weapon) { const basis = new T.Matrix4(), v = (a) => new T.Vector3(+(a === 'x'), +(a === 'y'), +(a === 'z')); const up = v(axes[0]), right = v(axes[1]); basis.makeBasis(right, up, right.clone().cross(up)).invert(); turn.quaternion.setFromRotationMatrix(basis); }
  pivot.rotation.set(shot.pitch ?? 0, shot.yaw ?? (weapon ? 0.25 : 0), 0, 'XYZ');
  const tilt = new T.Group(); scene.add(tilt); tilt.add(pivot); tilt.rotation.z = -(shot.roll ?? 0.72);
  scene.updateMatrixWorld(true);
  const seen = new T.Box3().setFromObject(tilt, true), span = seen.getSize(new T.Vector3()), mid = seen.getCenter(new T.Vector3()), k = (0.86 / Math.max(span.x, span.y)) * (shot.zoom ?? 1);
  tilt.scale.setScalar(k); tilt.position.set(-mid.x * k + (shot.shift?.[0] ?? 0), -mid.y * k - (shot.shift?.[1] ?? 0), 0);
  renderer.render(scene, camera);
  const subject = canvas(), sg = subject.getContext('2d');
  sg.drawImage(renderer.domElement, 0, 0);
  if (shot.dye) { sg.globalCompositeOperation = 'color'; sg.globalAlpha = 0.45; sg.fillStyle = shot.dye; sg.fillRect(0, 0, S, S); sg.globalCompositeOperation = 'destination-in'; sg.globalAlpha = 1; sg.drawImage(renderer.domElement, 0, 0); }
  const c = canvas(), g = c.getContext('2d'), tint = `hue-rotate(${shot.hue ?? 0}deg) saturate(${(shot.saturate ?? 1) * 1.15}) brightness(${shot.brightness ?? 1})`;
  backdrop(g, ...shot.glow);
  g.filter = `brightness(0) blur(7px)`; g.globalAlpha = 0.65; g.drawImage(subject, 5, 9);
  g.filter = `${tint} blur(9px) brightness(1.6)`; g.globalAlpha = 0.7; g.drawImage(subject, 0, 0);
  g.filter = `${tint} contrast(1.08)`; g.globalAlpha = 1; g.drawImage(subject, 0, 0);
  g.filter = 'none';
  if (shot.frame === 'legendary') for (let i = 0; i < 26; i++) { const x = random() * S, y = random() * S, r = 1 + random() * 3; g.globalAlpha = 0.3 + random() * 0.6; g.fillStyle = '#fff'; g.shadowColor = shot.glow[0]; g.shadowBlur = 12; g.beginPath(); g.arc(x, y, r * 0.6, 0, 7); g.fill(); }
  g.globalAlpha = 1; g.shadowBlur = 0;
  finish(g);
  await store(`items/${shot.id}`, c);
}

// ---------------------------------------------------------------- abilities
for (const { id, d, light, dark } of work.glyphs) {
  seed = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 99991, 3) + 1;
  const c = canvas(), g = c.getContext('2d'), shape = new Path2D(), k = (S * 0.84) / 512;
  shape.addPath(new Path2D(d), new DOMMatrix([k, 0, 0, k, S * 0.08, S * 0.08]));
  backdrop(g, light, dark, 0.5, 0.55);
  g.fillStyle = 'rgba(6,3,12,.42)'; g.fillRect(0, 0, S, S);
  g.save(); g.translate(5, 8); g.filter = 'blur(6px)'; g.fillStyle = 'rgba(0,0,0,.75)'; g.fill(shape); g.restore();
  g.save(); g.filter = 'blur(12px)'; g.fillStyle = light; g.globalAlpha = 0.95; g.fill(shape); g.restore();
  const body = g.createLinearGradient(S * 0.2, 0, S * 0.75, S);
  body.addColorStop(0, '#fffdf4'); body.addColorStop(0.4, light); body.addColorStop(1, dark);
  g.fillStyle = body; g.fill(shape);
  // Brush strokes and a bright upper edge, kept inside the silhouette.
  g.save(); g.clip(shape);
  for (let i = 0; i < 60; i++) { g.globalAlpha = 0.1 + random() * 0.16; g.strokeStyle = random() < 0.5 ? '#fff' : dark; g.lineWidth = 3 + random() * 12; const x = random() * S, y = random() * S; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 30, y - 10, x + 40 + random() * 50, y - 30 - random() * 40); g.stroke(); }
  g.globalAlpha = 0.9; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; g.translate(1.5, 2.5); g.stroke(shape);
  g.restore();
  for (let i = 0; i < 30; i++) { g.globalAlpha = 0.25 + random() * 0.6; g.fillStyle = light; g.beginPath(); g.arc(random() * S, random() * S, 0.8 + random() * 2.4, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  finish(g);
  await store(`abilities/${id}`, c);
}
document.title = 'done';
