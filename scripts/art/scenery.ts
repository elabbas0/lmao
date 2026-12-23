import { join } from 'node:path';
import { Document, type NodeIO, type Node, type Primitive } from '@gltf-transform/core';
import { copyToDocument, metalRough, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Box3, Matrix4, Vector3 } from 'three';

type Finish = (doc: Document, name: string, triangles: number, texture: number) => Promise<void>;
interface Piece { source: string; triangles: number; /** Size in metres along the longest side, or height for buildings. */ size: number; by?: 'height' | 'longest'; drop?: RegExp }

/** Buildings and landmarks, stood on the ground and scaled by height. */
const BUILDINGS: Record<string, Piece> = {
  tower: { source: 'defense-tower-done-on-a-phone-with-space-50c96950', triangles: 3000, size: 6.2, drop: /Ground/ },
  obelisk: { source: 'obelisk-stylized-3f3ba2b7', triangles: 1000, size: 3.4 },
  crystal: { source: 'crystal-bundle-e61b1eaa', triangles: 100, size: 5, drop: /pPlane/ },
  crystals: { source: 'glowing-crystals-cb97c1da', triangles: 740, size: 1.6 },
  pillar: { source: 'stone-rock-column-pillar-c7bc1670', triangles: 650, size: 3.2 },
  lion: { source: 'lion-statue-optimized-62662d27', triangles: 3000, size: 2.6 },
  gate: { source: 'dwarf-dungeon-gate-c213a02f', triangles: 900, size: 4.5 },
  ruins: { source: 'ruined-rock-fence-75e2716c', triangles: 500, size: 0.9 },
  ballista: { source: 'roman-ballista-free-game-asset-a92a4eb4', triangles: 2600, size: 1.35 },
};
/** Held gear: centred on the origin, longest side along +Y. Grips are set in `client/render/looks.ts`. */
const WEAPONS: Record<string, Piece> = {
  hammer: { source: 'corrupted-hammer-free-97d5735b', triangles: 1600, size: 1.9 },
  staff: { source: 'stylized-wood-staff-be964c8b', triangles: 1800, size: 2.2 },
  blade: { source: 'ancient-sword-of-the-abyssal-queen-61983db0', triangles: 1500, size: 1.7 },
  crossbow: { source: 'crossbow-29266724', triangles: 1500, size: 1.1 },
  shortsword: { source: 'long-sword-17c5c889', triangles: 700, size: 1.0 },
  wand: { source: 'wizards-staff-5f68edbd', triangles: 550, size: 1.3 },
  axe: { source: 'stylized-axe-2f2a7440', triangles: 1200, size: 2.4 },
};
/** The forest kit, packed into one file so its few textures are shared. */
const FOREST = ['CommonTree_1', 'CommonTree_3', 'CommonTree_5', 'GiantPine_1', 'GiantPine_3', 'Pine_1', 'Pine_3', 'TwistedTree_1', 'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Rock_Big_1', 'Rock_Big_2',
  'Bush_Common_Flowers', 'Bush_Large', 'Fern_1', 'Plant_1', 'Plant_7', 'Mushroom_Common', 'Grass_Common_Tall', 'Grass_Wispy_Tall', 'Grass_Common_Short', 'Clover_1', 'Flower_3_Group', 'Pebble_Round_1', 'Pebble_Round_3'];
const TREE = /Tree|Pine/;

/** Bakes node transforms into the vertices, so every model is one node with plain meshes. */
function flattenInto(doc: Document, fit: (box: Box3) => Matrix4, drop?: RegExp) {
  const root = doc.getRoot(), box = new Box3(), found: { node: Node; matrix: Matrix4 }[] = [];
  for (const node of root.listNodes()) {
    if (!node.getMesh() || drop?.test(`${node.getName()} ${node.getMesh()!.getName()} ${node.getMesh()!.listPrimitives()[0].getMaterial()?.getName()}`)) continue;
    const matrix = new Matrix4().fromArray(node.getWorldMatrix());
    found.push({ node, matrix });
    for (const p of node.getMesh()!.listPrimitives()) { const a = p.getAttribute('POSITION')!; for (let i = 0; i < a.getCount(); i++) box.expandByPoint(new Vector3(...(a.getElement(i, []) as number[] as [number, number, number])).applyMatrix4(matrix)); }
  }
  const place = fit(box), buffer = root.listBuffers()[0], mesh = doc.createMesh('mesh');
  for (const { node, matrix } of found) {
    const m = place.clone().multiply(matrix), turn = new Matrix4().extractRotation(m);
    for (const p of node.getMesh()!.listPrimitives()) {
      const copy = p.clone();
      for (const [name, by] of [['POSITION', m], ['NORMAL', turn]] as const) {
        const a = p.getAttribute(name);
        if (!a) continue;
        const out = new Float32Array(a.getCount() * 3);
        for (let i = 0; i < a.getCount(); i++) { const v = new Vector3(...(a.getElement(i, []) as number[] as [number, number, number])).applyMatrix4(by); if (name === 'NORMAL') v.normalize(); v.toArray(out, i * 3); }
        copy.setAttribute(name, doc.createAccessor().setType('VEC3').setArray(out).setBuffer(buffer));
      }
      for (const s of copy.listSemantics()) if (/TANGENT|JOINTS|WEIGHTS|TEXCOORD_[1-9]/.test(s)) copy.setAttribute(s, null);
      mesh.addPrimitive(copy);
    }
  }
  root.listAnimations().forEach((a) => a.dispose()); root.listSkins().forEach((s) => s.dispose());
  root.listScenes().forEach((s) => s.dispose()); root.listNodes().forEach((n) => n.dispose());
  root.listMeshes().forEach((m) => { if (m !== mesh) m.dispose(); });
  doc.createScene().addChild(doc.createNode('model').setMesh(mesh));
  return doc;
}

const stand = (size: number) => (box: Box3) => {
  const c = box.getCenter(new Vector3()), k = size / (box.max.y - box.min.y);
  return new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
};
const hold = (size: number) => (box: Box3) => {
  const c = box.getCenter(new Vector3()), d = box.getSize(new Vector3()), long = d.x > d.y && d.x > d.z ? 'x' : d.z > d.y ? 'z' : 'y', k = size / d[long];
  const upright = long === 'x' ? new Matrix4().makeRotationZ(Math.PI / 2) : long === 'z' ? new Matrix4().makeRotationX(-Math.PI / 2) : new Matrix4();
  return new Matrix4().makeScale(k, k, k).multiply(upright).multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z));
};

export async function buildScenery(io: NodeIO, sources: string, finish: Finish, forestOnly = false) {
  if (!forestOnly) for (const [set, fit, texture] of [[BUILDINGS, stand, 1024], [WEAPONS, hold, 512]] as const) for (const [name, piece] of Object.entries(set)) {
    const doc = await io.read(join(sources, 'models', `${piece.source}.glb`));
    await doc.transform(metalRough());
    await finish(flattenInto(doc, fit(piece.size), piece.drop), name, piece.triangles, name === 'tower' ? 1024 : Math.min(512, texture));
  }
  const pack = new Document(), scene = pack.createScene();
  pack.createBuffer();
  for (const name of FOREST) {
    const doc = await io.read(join(sources, 'forest', `${name}.gltf`));
    for (const m of doc.getRoot().listMaterials()) m.setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null).setMetallicFactor(0).setRoughnessFactor(1);
    flattenInto(doc, () => new Matrix4());
    await doc.transform(weld());
    const mesh = doc.getRoot().listMeshes()[0];
    let count = 0;
    for (const p of mesh.listPrimitives()) count += p.getIndices()!.getCount() / 3;
    const tree = TREE.test(name), budget = tree ? 300 : /Rock/.test(name) ? 500 : 300;
    if (tree || /Bush/.test(name)) for (const p of mesh.listPrimitives()) if (/Leaves/.test(p.getMaterial()!.getName())) thinLeaves(doc, p, tree ? 850 : 420);
    if (tree) for (const p of mesh.listPrimitives()) if (/Bark/.test(p.getMaterial()!.getName())) roughOut(p, 260);
    if (tree || count > budget) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tree ? 0.12 : budget / count, error: tree ? 0.03 : 0.02 }));
    await doc.transform(prune());
    const map = copyToDocument(pack, doc, [mesh]);
    scene.addChild(pack.createNode(name).setMesh(map.get(mesh) as any));
  }
  const buffer = pack.getRoot().listBuffers()[0];
  pack.getRoot().listAccessors().forEach((a) => a.setBuffer(buffer));
  await finish(pack, 'forest', Infinity, 512);
}

/** Foliage is hundreds of loose leaf cards. Keep an even sample of them and enlarge each to fill the gaps. */
function thinLeaves(doc: Document, prim: Primitive, triangles: number) {
  const index = prim.getIndices()!, position = prim.getAttribute('POSITION')!, parent = Array.from({ length: position.getCount() }, (_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const at = (i: number) => new Vector3(...(position.getElement(i, []) as number[] as [number, number, number]));
  const spot = new Map<string, number>();
  for (let i = 0; i < parent.length; i++) { const key = at(i).toArray().map((v) => v.toFixed(3)).join(); const twin = spot.get(key); if (twin === undefined) spot.set(key, i); else parent[find(i)] = find(twin); }
  for (let i = 0; i < index.getCount(); i += 3) for (const k of [1, 2]) parent[find(index.getScalar(i + k))] = find(index.getScalar(i));
  const cards = new Map<number, number[]>();
  for (let i = 0; i < index.getCount(); i += 3) { const id = find(index.getScalar(i)); if (!cards.has(id)) cards.set(id, []); cards.get(id)!.push(index.getScalar(i), index.getScalar(i + 1), index.getScalar(i + 2)); }
  const keep = Math.min(1, (triangles * 3) / index.getCount());
  if (keep === 1) return;
  const all = [...cards.values()], grow = Math.min(1.9, keep ** -0.42), out: number[] = [], moved = Float32Array.from(position.getArray()!), done = new Set<number>();
  for (let k = 0; k < all.length; k++) {
    if (Math.floor(k * keep) === Math.floor((k + 1) * keep)) continue;
    const unique = [...new Set(all[k])], centre = unique.reduce((sum, i) => sum.add(at(i)), new Vector3()).divideScalar(unique.length);
    for (const i of unique) if (!done.has(i)) { done.add(i); at(i).sub(centre).multiplyScalar(grow).add(centre).toArray(moved, i * 3); }
    out.push(...all[k]);
  }
  position.setArray(moved);
  index.setArray(Uint32Array.from(out));
}

/** Trunks are mostly hidden under leaves, so shape matters more than clean edges. */
function roughOut(prim: Primitive, triangles: number) {
  const index = prim.getIndices()!, position = Float32Array.from(prim.getAttribute('POSITION')!.getArray()!);
  const [rough] = MeshoptSimplifier.simplifySloppy(Uint32Array.from(index.getArray()!), position, 3, null, triangles * 3, 1);
  index.setArray(rough);
}
