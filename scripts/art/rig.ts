import { Document, type Primitive } from '@gltf-transform/core';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { AIM, FINGERS, JOINTS, PARENT, type Pose } from './skeleton';

type V3 = [number, number, number];
/** Where the main joints sit on a model without a skeleton. Units: model height = 1, feet at 0, centred. Right side mirrors left. */
export interface Landmarks {
  pelvis: V3; neck: V3; head: V3; shoulder: V3; elbow: V3; wrist: V3; knuckle: V3; hip: V3; knee: V3; ankle: V3; toe: V3;
  right?: Partial<Record<'shoulder' | 'elbow' | 'wrist' | 'knuckle' | 'hip' | 'knee' | 'ankle' | 'toe', V3>>;
}
export interface RigOptions {
  height: number;
  landmarks?: Landmarks;
  /** For models that already have a skeleton: maps their joint names to ours. Unmapped joints follow their parent. */
  mapJoint?: (name: string) => string | null;
  /** Parts (by mesh or material name) to leave out. */
  drop?: RegExp;
  /** Loose pieces smaller than this share of the height move as one solid plate instead of bending. */
  rigidBelow?: number;
  /** Small units skip finger bones: fewer joints to animate, and nobody can see them. */
  fingers?: boolean;
  /** Shortens limbs after skinning, for bodies made of floating pieces. 1 leaves them alone. */
  limbs?: { arm: number; leg: number };
}
interface Soup { prim: Primitive; positions: Vector3[]; normals: Vector3[] | null; weights: Map<string, number>[] }

const V = (v: V3) => new Vector3(...v);

/** Replaces whatever skeleton a model has with the shared one and returns the same document, ready to export. */
export function rig(doc: Document, mannequin: { doc: Document; pose: Pose }, options: RigOptions) {
  const root = doc.getRoot(), soups: Soup[] = [], ownJoints: Record<string, Vector3> = {};
  const buffer = root.listBuffers()[0];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(), skin = node.getSkin();
    if (!mesh) continue;
    const joints = skin?.listJoints() ?? [], ibm = skin?.getInverseBindMatrices();
    // Skinned meshes live in bind space; stand them up using the hips, snapped to a right angle.
    let toWorld = new Matrix4().fromArray(node.getWorldMatrix());
    const targets: (string | null)[] = [];
    if (skin && ibm && options.mapJoint) {
      const bind = joints.map((_, i) => new Matrix4().fromArray(ibm.getElement(i, [])));
      const named = joints.map((j) => options.mapJoint!(j.getName()));
      const hips = named.indexOf('pelvis');
      toWorld = snapRotation(new Matrix4().fromArray(joints[hips].getWorldMatrix()).multiply(bind[hips]));
      joints.forEach((joint, i) => {
        const name = named[i];
        if (name && !ownJoints[name]) ownJoints[name] = new Vector3().setFromMatrixPosition(bind[i].clone().invert()).applyMatrix4(toWorld);
        let up: any = joint;
        while (up && !options.mapJoint!(up.getName())) up = up.getParentNode();
        targets.push(up ? options.mapJoint!(up.getName()) : 'pelvis');
      });
    }
    const normalMatrix = new Matrix4().extractRotation(toWorld);
    for (const prim of mesh.listPrimitives()) {
      if (options.drop?.test(`${mesh.getName()} ${prim.getMaterial()?.getName()}`) || prim.getMode() !== 4) continue;
      const p = prim.getAttribute('POSITION')!, n = prim.getAttribute('NORMAL'), j = prim.getAttribute('JOINTS_0'), w = prim.getAttribute('WEIGHTS_0');
      const positions: Vector3[] = [], normals: Vector3[] = [], weights: Map<string, number>[] = [];
      for (let i = 0; i < p.getCount(); i++) {
        positions.push(V(p.getElement(i, []) as number[] as V3).applyMatrix4(toWorld));
        if (n) normals.push(V(n.getElement(i, []) as number[] as V3).applyMatrix4(normalMatrix).normalize());
        const mine = new Map<string, number>();
        if (j && w && targets.length) { const ji = j.getElement(i, []), wi = w.getElement(i, []); ji.forEach((k, c) => { if (wi[c] > 0) add(mine, targets[k] ?? 'pelvis', wi[c]); }); }
        weights.push(mine);
      }
      soups.push({ prim, positions, normals: n ? normals : null, weights });
    }
  }

  // Normalise: feet on the ground, centred, requested height.
  const min = new Vector3(Infinity, Infinity, Infinity), max = min.clone().negate();
  for (const s of soups) for (const p of s.positions) { min.min(p); max.max(p); }
  const scale = options.height / (max.y - min.y), origin = new Vector3((min.x + max.x) / 2, min.y, (min.z + max.z) / 2);
  if (ownJoints.pelvis) { origin.x = ownJoints.pelvis.x; origin.z = ownJoints.pelvis.z; }
  const place = (p: Vector3) => p.sub(origin).multiplyScalar(scale);
  for (const s of soups) s.positions.forEach(place);
  Object.values(ownJoints).forEach(place);

  const targets = options.landmarks ? fromLandmarks(options.landmarks, options.height) : ownJoints;
  const rest = fitSkeleton(targets, mannequin.pose);
  if (options.landmarks) {
    const body = fitMannequin(mannequin, rest);
    for (const s of soups) nearestWeights(s, body);
    for (const s of soups) smooth(s, options.height, options.rigidBelow ?? 0.16);
  }
  if (options.fingers === false) for (const s of soups) s.weights = s.weights.map((m) => { const out = new Map<string, number>(); for (const [k, v] of m) add(out, k.replace(FINGER, 'hand'), v); return out; });
  writeSkin(doc, soups, rest, buffer, options.fingers === false ? JOINTS.filter(([n]) => !FINGER.test(n)) : JOINTS);
  if (options.limbs) for (const n of root.listNodes()) {
    const k = /^(lowerarm|hand)_/.test(n.getName()) ? options.limbs.arm : /^(calf|foot)_/.test(n.getName()) ? options.limbs.leg : 1;
    n.setTranslation(n.getTranslation().map((v) => v * k) as V3);
    if (n.getName() === 'pelvis') n.setTranslation([0, n.getTranslation()[1] - (rest.thigh_l.p.y - rest.foot_l.p.y) * (1 - options.limbs.leg), n.getTranslation()[2]]);
  }
  return rest;
}

const FINGER = /^(index|middle|ring|pinky|thumb)_0\d/;
const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

function snapRotation(m: Matrix4) {
  const p = new Vector3(), q = new Quaternion(), s = new Vector3();
  m.decompose(p, q, s);
  const r = new Matrix4().makeRotationFromQuaternion(q), e = r.elements;
  for (let c = 0; c < 3; c++) { let best = 0; for (let k = 1; k < 3; k++) if (Math.abs(e[c * 4 + k]) > Math.abs(e[c * 4 + best])) best = k; const sign = Math.sign(e[c * 4 + best]); for (let k = 0; k < 3; k++) e[c * 4 + k] = k === best ? sign : 0; }
  return new Matrix4().compose(p, new Quaternion().setFromRotationMatrix(r), s);
}

function fromLandmarks(l: Landmarks, height: number) {
  const out: Record<string, Vector3> = {}, at = (v: V3) => V(v).multiplyScalar(height);
  out.pelvis = at(l.pelvis); out.neck_01 = at(l.neck); out.Head = at(l.head);
  const parts = { shoulder: 'upperarm', elbow: 'lowerarm', wrist: 'hand', knuckle: 'middle_01', hip: 'thigh', knee: 'calf', ankle: 'foot', toe: 'ball' } as const;
  for (const [key, joint] of Object.entries(parts) as [keyof typeof parts, string][]) {
    out[`${joint}_l`] = at(l[key]);
    const centre = l.pelvis[0], [x, y, z] = l[key];
    out[`${joint}_r`] = at(l.right?.[key] ?? [2 * centre - x, y, z]);
  }
  return out;
}

/** Moves the shared skeleton's joints onto the body, turning each bone as little as possible. */
function fitSkeleton(known: Record<string, Vector3>, base: Pose): Pose {
  const p: Record<string, Vector3> = {};
  for (const [name, at] of Object.entries(known)) if (name in base) p[name] = at.clone();
  // Simple rigs may lack a neck or elbows; put them where they belong.
  p.neck_01 ??= p.pelvis.clone().lerp(p.Head, 0.85);
  for (const s of ['l', 'r']) p[`lowerarm_${s}`] ??= p[`upperarm_${s}`].clone().lerp(p[`hand_${s}`], 0.5);
  // Spine joints keep the mannequin's spacing between hips and neck.
  const span = (t: number) => p.pelvis.clone().lerp(p.neck_01, t);
  const total = base.neck_01.p.y - base.pelvis.p.y;
  for (const j of ['spine_01', 'spine_02', 'spine_03']) p[j] ??= span((base[j].p.y - base.pelvis.p.y) / total);
  p.Head ??= p.neck_01.clone().add(new Vector3(0, 0.08, 0.01));
  p.root = new Vector3();
  for (const s of ['l', 'r']) {
    p[`clavicle_${s}`] = p.neck_01.clone().lerp(p[`upperarm_${s}`], 0.2).lerp(p.spine_03, 0.1);
    const hand = `hand_${s}`, reach = p[`middle_01_${s}`] ?? p[hand].clone().add(p[hand].clone().sub(p[`lowerarm_${s}`]).multiplyScalar(0.35));
    p[`middle_01_${s}`] = reach;
    const from = base[`middle_01_${s}`].p.clone().sub(base[hand].p), to = reach.clone().sub(p[hand]);
    const turn = new Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()), k = to.length() / from.length();
    for (const f of FINGERS) for (const n of [1, 2, 3]) p[`${f}_0${n}_${s}`] ??= base[`${f}_0${n}_${s}`].p.clone().sub(base[hand].p).multiplyScalar(k).applyQuaternion(turn).add(p[hand]);
    p[`ball_${s}`] ??= p[`foot_${s}`].clone().add(new Vector3(0, -p[`foot_${s}`].y * 0.8, 0.13));
  }
  const pose: Pose = {};
  for (const [name] of JOINTS) {
    const target = AIM[name], q = base[name].q.clone();
    if (target && p[target]) {
      const from = base[target].p.clone().sub(base[name].p).normalize(), to = p[target].clone().sub(p[name]).normalize();
      if (to.lengthSq() > 0) q.premultiply(new Quaternion().setFromUnitVectors(from, to));
    } else if (PARENT[name] && PARENT[name] !== 'root' && !['Head'].includes(name) && !name.startsWith('ball')) {
      const parent = PARENT[name]!; // finger tips and the like turn with their parent
      q.premultiply(pose[parent].q.clone().multiply(base[parent].q.clone().invert()));
    }
    pose[name] = { p: p[name], q };
  }
  return pose;
}

interface Body { positions: Vector3[]; weights: Map<string, number>[] }
/** Reshapes the mannequin to the new skeleton so its skin weights can be copied across. */
function fitMannequin({ doc, pose }: { doc: Document; pose: Pose }, rest: Pose): Body {
  const node = doc.getRoot().listNodes().find((n) => n.getMesh() && n.getSkin())!, joints = node.getSkin()!.listJoints().map((j) => j.getName());
  const known = (name: string): string => (name in rest ? name : known(name.replace('_04_leaf', '_03').replace('ball_leaf', 'ball')));
  const move: Record<string, Matrix4> = {};
  for (const [name] of JOINTS) {
    const target = AIM[name];
    const k = target ? rest[target].p.distanceTo(rest[name].p) / pose[target].p.distanceTo(pose[name].p) : 1;
    const s = Math.min(3, Math.max(0.4, k));
    move[name] = new Matrix4().compose(rest[name].p, rest[name].q, new Vector3(s, s, s)).multiply(new Matrix4().compose(pose[name].p, pose[name].q, new Vector3(1, 1, 1)).invert());
  }
  const body: Body = { positions: [], weights: [] };
  for (const prim of node.getMesh()!.listPrimitives()) {
    const p = prim.getAttribute('POSITION')!, j = prim.getAttribute('JOINTS_0')!, w = prim.getAttribute('WEIGHTS_0')!;
    for (let i = 0; i < p.getCount(); i++) {
      const at = V(p.getElement(i, []) as number[] as V3), out = new Vector3(), weights = new Map<string, number>(), ji = j.getElement(i, []), wi = w.getElement(i, []);
      ji.forEach((k, c) => { if (wi[c] > 0) { const name = known(joints[k]); add(weights, name, wi[c]); out.addScaledVector(at.clone().applyMatrix4(move[name]), wi[c]); } });
      body.positions.push(out); body.weights.push(weights);
    }
  }
  return body;
}

function nearestWeights(soup: Soup, body: Body) {
  const n = body.positions.length, xs = Float32Array.from(body.positions.flatMap((p) => p.toArray()));
  soup.weights = soup.positions.map((p) => {
    const best: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const dx = xs[i * 3] - p.x, dy = xs[i * 3 + 1] - p.y, dz = xs[i * 3 + 2] - p.z, d = dx * dx + dy * dy + dz * dz;
      if (best.length < 6 || d < best[5][0]) { best.push([d, i]); best.sort((a, b) => a[0] - b[0]); best.length = Math.min(6, best.length); }
    }
    const mine = new Map<string, number>();
    for (const [d, i] of best) for (const [k, w] of body.weights[i]) add(mine, k, w / (d + 1e-5));
    return mine;
  });
}

/** Blurs weights along the surface, then makes small loose plates (pauldrons, spikes, buckles) rigid. */
function smooth(s: Soup, height: number, rigidBelow: number) {
  const index = s.prim.getIndices(), count = index ? index.getCount() : s.positions.length, at = (i: number) => (index ? index.getScalar(i) : i);
  const weld = new Map<string, number>(), id = s.positions.map((p) => { const key = p.toArray().map((v) => Math.round(v * 2000)).join(); let k = weld.get(key); if (k === undefined) weld.set(key, k = weld.size); return k; });
  const total = weld.size, links: Set<number>[] = Array.from({ length: total }, () => new Set());
  for (let i = 0; i < count; i += 3) { const [a, b, c] = [id[at(i)], id[at(i + 1)], id[at(i + 2)]]; links[a].add(b).add(c); links[b].add(a).add(c); links[c].add(a).add(b); }
  let w: Map<string, number>[] = Array.from({ length: total }, () => new Map()), where: Vector3[] = [];
  s.weights.forEach((m, i) => { w[id[i]] = normalise(m); where[id[i]] = s.positions[i]; });
  for (let pass = 0; pass < 3; pass++) w = w.map((m, i) => { const out = new Map(m), near = [...links[i]]; for (const n of near) for (const [k, v] of w[n]) add(out, k, v / near.length); return normalise(out); });
  const seen = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (seen[i]) continue;
    const island = [i]; seen[i] = 1;
    for (let k = 0; k < island.length; k++) for (const n of links[island[k]]) if (!seen[n]) { seen[n] = 1; island.push(n); }
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
    island.forEach((k) => { lo.min(where[k]); hi.max(where[k]); });
    if (hi.distanceTo(lo) > rigidBelow * height) continue;
    const mean = new Map<string, number>();
    for (const k of island) for (const [j, v] of w[k]) add(mean, j, v);
    const solid = normalise(mean);
    for (const k of island) w[k] = solid;
  }
  s.weights = id.map((k) => w[k]);
}

function normalise(m: Map<string, number>) {
  const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((t, [, v]) => t + v, 0) || 1;
  return new Map(top.map(([k, v]) => [k, v / sum]));
}

function writeSkin(doc: Document, soups: Soup[], rest: Pose, buffer: any, bones: typeof JOINTS) {
  const root = doc.getRoot(), order = bones.map(([n]) => n);
  root.listAnimations().forEach((a) => a.dispose()); root.listSkins().forEach((s) => s.dispose());
  root.listScenes().forEach((s) => s.dispose()); root.listNodes().forEach((n) => n.dispose());
  const scene = doc.createScene('model'), nodes: Record<string, any> = {};
  const inverse = new Float32Array(order.length * 16), skin = doc.createSkin('body');
  for (const [i, [name, parent]] of bones.entries()) {
    const { p, q } = rest[name], up = parent ? rest[parent] : { p: new Vector3(), q: new Quaternion() }, back = up.q.clone().invert();
    nodes[name] = doc.createNode(name).setTranslation(p.clone().sub(up.p).applyQuaternion(back).toArray()).setRotation(back.multiply(q).normalize().toArray() as any);
    (parent ? nodes[parent] : scene).addChild(nodes[name]);
    skin.addJoint(nodes[name]);
    new Matrix4().compose(p, q, new Vector3(1, 1, 1)).invert().toArray(inverse, i * 16);
  }
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(inverse).setBuffer(buffer)).setSkeleton(nodes.root);
  const mesh = doc.createMesh('body');
  for (const s of soups) {
    const n = s.positions.length, joints = new Uint8Array(n * 4), weights = new Float32Array(n * 4);
    s.weights.forEach((m, i) => [...normalise(m)].forEach(([name, w], c) => { joints[i * 4 + c] = order.indexOf(name); weights[i * 4 + c] = w; }));
    const accessor = (type: 'VEC3' | 'VEC4', array: any) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    for (const semantic of s.prim.listSemantics()) if (/JOINTS|WEIGHTS|TANGENT|COLOR|TEXCOORD_[1-9]/.test(semantic)) s.prim.setAttribute(semantic, null);
    s.prim.setAttribute('POSITION', accessor('VEC3', Float32Array.from(s.positions.flatMap((p) => p.toArray()))));
    if (s.normals) s.prim.setAttribute('NORMAL', accessor('VEC3', Float32Array.from(s.normals.flatMap((p) => p.toArray()))));
    s.prim.setAttribute('JOINTS_0', accessor('VEC4', joints)).setAttribute('WEIGHTS_0', accessor('VEC4', weights));
    mesh.addPrimitive(s.prim.clone());
  }
  root.listMeshes().forEach((m) => { if (m !== mesh) m.dispose(); });
  scene.addChild(doc.createNode('body').setMesh(mesh).setSkin(skin));
}
