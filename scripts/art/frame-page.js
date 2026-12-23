// Runs in a browser, driven by frames.ts. Units are CSS pixels, y pointing down.
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const SCALE = 2;
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const room = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
const load = async (file, srgb) => { const t = await new T.TextureLoader().loadAsync('/' + file); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1 / 340, 1 / 340); t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; };
const [rustN, rustR, leatherN] = await Promise.all([load('rusty_metal_04_nor_gl.jpg'), load('rusty_metal_04_rough.jpg'), load('brown_leather_nor_gl.jpg')]);

const metal = (color, extra) => new T.MeshStandardMaterial({ color, metalness: 1, roughness: 0.75, roughnessMap: rustR, normalMap: rustN, normalScale: new T.Vector2(0.55, 0.55), ...extra });
const iron = metal(0x596067, { roughness: 0.9 }), dark = metal(0x2f3338, { roughness: 0.95, normalScale: new T.Vector2(0.35, 0.35) });
const brass = metal(0x8f6a35, { roughness: 0.72 }), bright = metal(0xc9964a, { roughness: 0.5 });
const pit = new T.MeshStandardMaterial({ color: 0x0c0e11, metalness: 0.2, roughness: 0.95, normalMap: leatherN, normalScale: new T.Vector2(0.35, 0.35) });
const enamel = (color) => new T.MeshPhysicalMaterial({ color, metalness: 0.5, roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.5, normalMap: rustN, normalScale: new T.Vector2(0.25, 0.25) });
const gem = (color) => new T.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.5, metalness: 0, roughness: 0.3, flatShading: true });

/** A box with cut corners, as a path. */
function cut(x, y, w, h, c, path = new T.Shape()) {
  path.moveTo(x + c, -y); path.lineTo(x + w - c, -y); path.lineTo(x + w, -y - c); path.lineTo(x + w, -y - h + c); path.lineTo(x + w - c, -y - h); path.lineTo(x + c, -y - h); path.lineTo(x, -y - h + c); path.lineTo(x, -y - c); path.closePath();
  return path;
}
const disc = (x, y, r, path = new T.Shape()) => { path.absarc(x, -y, r, 0, Math.PI * 2, false); return path; };
const outline = (points) => new T.Shape(points.map(([x, y]) => new T.Vector2(x, -y)));

class Frame {
  constructor(w, h) { this.w = w; this.h = h; this.group = new T.Group(); }
  solid(shape, material, z, depth, bevel = 2) {
    const mesh = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: Math.max(0.01, depth - bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 40 }), material);
    mesh.position.z = z; mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    return this;
  }
  /** A raised edge around a hole. */
  rim(outer, inner, material, z, depth, bevel = 1.5) { outer.holes.push(inner); return this.solid(outer, material, z, depth, bevel); }
  /** A sunken cut-corner box with a metal edge. */
  well(x, y, w, h, c = 4, material = brass, z = 12) { this.solid(cut(x, y, w, h, c), pit, z - 1, 0.2, 0); return this.rim(cut(x - 4, y - 4, w + 8, h + 8, c + 2), cut(x, y, w, h, c, new T.Path()), material, z, 6); }
  jewel(x, y, r, color, z = 14) {
    this.rim(outline([[x, y - r * 1.55], [x + r * 1.55, y], [x, y + r * 1.55], [x - r * 1.55, y]]), new T.Path([[x, y - r], [x + r, y], [x, y + r], [x - r, y]].map(([a, b]) => new T.Vector2(a, -b))), bright, z, 6, 1.2);
    const stone = new T.Mesh(new T.OctahedronGeometry(r * 1.05), gem(color)); stone.position.set(x, -y, z + 5); stone.scale.set(1.25, 1.25, 0.8); this.group.add(stone);
    return this;
  }
  rivet(x, y, r = 3, z = 12) { const m = new T.Mesh(new T.SphereGeometry(r, 16, 10), bright); m.position.set(x, -y, z); m.scale.z = 0.6; m.castShadow = true; this.group.add(m); return this; }
  /** Two curling horns growing out of a corner. `sx`, `sy` point into the frame. */
  flourish(x, y, sx, sy, size, z = 14) {
    for (const flip of [false, true]) {
      const p = (a, b) => (flip ? [x + b * size * sx, -(y + a * size * sy)] : [x + a * size * sx, -(y + b * size * sy)]);
      const s = new T.Shape(); s.moveTo(...p(0.05, 0.05)); s.bezierCurveTo(...p(0.4, -0.12), ...p(0.85, -0.1), ...p(1.25, 0.09)); s.bezierCurveTo(...p(0.95, 0.06), ...p(0.8, 0.12), ...p(0.72, 0.26)); s.bezierCurveTo(...p(0.62, 0.14), ...p(0.42, 0.13), ...p(0.24, 0.24)); s.closePath();
      this.solid(s, bright, z, 5, 1.4);
    }
    return this;
  }
  render() {
    const { w, h } = this, scene = new T.Scene(), camera = new T.OrthographicCamera(0, w, 0, -h, -200, 200);
    scene.environment = room; scene.environmentIntensity = 0.55;
    const sun = new T.DirectionalLight(0xffe9cc, 3.4); sun.position.set(w / 2 - 60, 90 - h / 2, 130); sun.target.position.set(w / 2, -h / 2, 0); sun.castShadow = true;
    const span = Math.max(w, h) / 2 + 40; Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 400 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 5; sun.shadow.bias = -0.001; sun.shadow.normalBias = 0.6;
    const cool = new T.DirectionalLight(0x86a8d8, 0.9); cool.position.set(w, -h * 2, 120); cool.target.position.set(w / 2, -h / 2, 0);
    camera.position.z = 100;
    scene.add(sun, sun.target, cool, cool.target, this.group);
    renderer.setSize(w * SCALE, h * SCALE, false); renderer.setClearColor(0, 0);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  }
}

const RUBY = 0xd01f2f, frames = {};

// ---------------------------------------------------------------- the console along the bottom
{
  const f = new Frame(940, 176), y0 = 26;
  // Backing plate with raised shoulders, brass edge, darker face.
  const body = (g) => outline([[14 + g, 60 + g], [28 + g, 46 + g], [176, 46 + g], [196, 20 + g], [322, 20 + g], [344, 34 + g], [748, 34 + g], [766, 46 + g], [912 - g, 46 + g], [926 - g, 60 + g], [926 - g, 176 + 20], [14 + g, 176 + 20]]);
  f.solid(body(0), brass, 0, 8, 3).solid(body(5), dark, 3, 7, 2.5).solid(body(11), iron, 5, 5.5, 1.5).solid(body(13), dark, 6, 5, 1);
  f.well(30, 62, 142, 106, 5, iron);                                             // stats
  f.well(332, 116, 414, 20, 4, brass).well(332, 143, 414, 16, 4, brass);         // health and mana
  f.solid(cut(326, 40, 426, 68, 8), pit, 10, 0.4, 0);                            // ability tray
  f.rim(cut(322, 36, 434, 76, 10), cut(327, 41, 424, 66, 7, new T.Path()), iron, 10, 5);
  f.well(768, 60, 142, 92, 4, iron);                                             // items
  // Portrait medallion.
  f.solid(disc(259, 94, 76), dark, 8, 10, 4).rim(disc(259, 94, 74), disc(259, 94, 58, new T.Path()), brass, 14, 9, 3).rim(disc(259, 94, 64), disc(259, 94, 57, new T.Path()), bright, 20, 5, 1.6);
  f.solid(disc(259, 94, 58), pit, 13, 0.4, 0);
  for (const a of [-0.78, 0.78, Math.PI - 0.78, Math.PI + 0.78]) { const x = 259 + Math.cos(a) * 69, y = 94 + Math.sin(a) * 69; f.rivet(x, y, 4, 24); }
  f.jewel(259, 20, 7, RUBY, 26);
  // Wings beside the medallion and at the ends.
  f.flourish(28, 58, 1, 1, 26).flourish(912, 58, -1, 1, 26);
  f.jewel(21, 53, 5, RUBY).jewel(919, 53, 5, RUBY);
  for (const x of [540]) f.jewel(x, 34, 5, RUBY, 18);
  frames.console = f.render();
}

// ---------------------------------------------------------------- panel border (nine-slice, 44 px corners)
{
  const n = 176, f = new Frame(n, n);
  const ring = (a, b, c1, c2, m, z, d, bevel) => f.rim(cut(a, a, n - 2 * a, n - 2 * a, c1), cut(b, b, n - 2 * b, n - 2 * b, c2, new T.Path()), m, z, d, bevel);
  ring(5, 17, 10, 6, dark, 0, 8, 2.5); ring(4, 8.5, 11, 8, brass, 4, 6, 1.6); ring(14, 17.5, 7, 6, brass, 4, 6, 1.4);
  for (const [x, y, sx, sy] of [[11, 11, 1, 1], [n - 11, 11, -1, 1], [11, n - 11, 1, -1], [n - 11, n - 11, -1, -1]]) { f.flourish(x - sx * 3, y - sy * 3, sx, sy, 27, 9); f.jewel(x + sx * 1, y + sy * 1, 4.2, RUBY, 12); }
  frames.panel = f.render();
}
/** A slim edge for tooltips, small boxes and the minimap (nine-slice, 14 px). */
{
  const n = 64, f = new Frame(n, n);
  f.rim(cut(1, 1, n - 2, n - 2, 7), cut(6, 6, n - 12, n - 12, 4, new T.Path()), dark, 0, 6, 1.6).rim(cut(0.5, 0.5, n - 1, n - 1, 7), cut(3, 3, n - 6, n - 6, 6, new T.Path()), brass, 3, 4.5, 1);
  frames.edge = f.render();
}

// ---------------------------------------------------------------- buttons (nine-slice, 16 px)
for (const [name, face] of [['button', dark], ['button-primary', enamel(0x7a0c14)]]) {
  const w = 160, h = 52, f = new Frame(w, h);
  f.solid(cut(1, 1, w - 2, h - 2, 10), brass, 0, 7, 2).solid(cut(5, 5, w - 10, h - 10, 7), iron, 4, 4.5, 1).solid(cut(6.5, 6.5, w - 13, h - 13, 6), face, 5, 5.5, 2.4);
  frames[name] = f.render();
}

// ---------------------------------------------------------------- slot rims laid over icons
{
  const n = 64, f = new Frame(n, n);
  f.rim(cut(0.5, 0.5, n - 1, n - 1, 7), cut(5, 5, n - 10, n - 10, 4, new T.Path()), brass, 0, 7, 2);
  frames.slot = f.render();
  const g = new Frame(n, n);
  g.rim(disc(32, 32, 31.5), disc(32, 32, 26.5, new T.Path()), brass, 0, 7, 2);
  frames['slot-round'] = g.render();
  const i = new Frame(n, n);
  i.rim(cut(0.5, 0.5, n - 1, n - 1, 5), cut(4, 4, n - 8, n - 8, 3, new T.Path()), iron, 0, 5, 1.6);
  frames['slot-iron'] = i.render();
}

// ---------------------------------------------------------------- scoreboard plate at the top of the screen
{
  const f = new Frame(440, 60), body = (g) => outline([[0 + g * 1.6, -20], [440 - g * 1.6, -20], [440 - g * 1.6, 30 - g * 0.4], [420 - g, 44 - g], [286, 44 - g], [268, 58 - g], [172, 58 - g], [154, 44 - g], [20 + g, 44 - g], [0 + g * 1.6, 30 - g * 0.4]]);
  f.solid(body(0), brass, 0, 7, 2.5).solid(body(4), dark, 3, 6, 2).solid(body(8), pit, 8, 0.6, 0);
  f.jewel(20, 32, 4, 0x2f8dff).jewel(420, 32, 4, 0xff3b2a);
  frames.topbar = f.render();
}

window.frames = frames;
