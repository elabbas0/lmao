/**
 * Turns downloaded source models into the small, consistently rigged files the game loads.
 *   npm run art -- <folder with sources> [name...]
 * Sources and their authors are listed in CREDITS.md.
 */
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { type Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, metalRough, prune, resample, simplify, textureCompress, unweld, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CAST } from './cast';
import { CLIPS } from './clips';
import { rig } from './rig';
import { buildScenery } from './scenery';
import { buildTextures } from './textures';
import { fromRigify, JOINTS, readPose } from './skeleton';

const [sources, ...only] = process.argv.slice(2);
if (!sources) throw new Error('Usage: npm run art -- <folder with sources> [name...]');
const OUT = 'client/public/models';
mkdirSync(OUT, { recursive: true });
await MeshoptDecoder.ready; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const find = (dir: string, pattern: RegExp) => join(dir, (readdirSync(dir, { recursive: true }) as string[]).find((f) => pattern.test(f))!);

async function finish(doc: Document, name: string, triangles: number, texture: number) {
  let count = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) count += (p.getIndices() ?? p.getAttribute('POSITION')!).getCount() / 3;
  await doc.transform(dedup(), prune(), weld());
  if (count > triangles * 1.1) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: triangles / count, error: 0.004 }));
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [texture, texture], quality: 84 }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${OUT}/${name}.glb`, doc);
  console.log(name, Math.round(count), 'triangles');
}

const animations = join(sources, 'animations');
if (!only.length || only.includes('clips')) {
  // One file with every clip. Joint names and rotations are shared, so any humanoid can play them.
  const target = await io.read(find(animations, /UAL2_Standard\.glb$/)), other = await io.read(find(animations, /AnimationLibrary_Godot_Standard\.glb$/));
  const root = target.getRoot(), nodes = Object.fromEntries(root.listNodes().map((n) => [n.getName(), n])), buffer = root.listBuffers()[0], joints = new Set(JOINTS.map(([n]) => n));
  root.listMeshes().forEach((m) => m.dispose()); root.listSkins().forEach((s) => s.dispose()); root.listMaterials().forEach((m) => m.dispose());
  const originals = root.listAnimations();
  for (const [from, rename] of [[target, (n: string) => n], [other, fromRigify]] as const) for (const clip of from === target ? originals : from.getRoot().listAnimations()) {
    const name = Object.keys(CLIPS).find((k) => CLIPS[k] === clip.getName());
    if (name) {
      const copy = target.createAnimation(name);
      for (const channel of clip.listChannels()) {
        const joint = rename(channel.getTargetNode()!.getName()), path = channel.getTargetPath()!, sampler = channel.getSampler()!;
        // Rotations everywhere, movement only at the hips: limbs keep each body's own proportions.
        if (!joints.has(joint) || joint === 'root' || !(path === 'rotation' || (path === 'translation' && joint === 'pelvis'))) continue;
        // Fingers hold one relaxed grip per clip; animating thirty of them would triple the download.
        const still = /_0\d_[lr]$/.test(joint), frame = Math.floor(sampler.getInput()!.getCount() / 2);
        const accessor = (a: any) => target.createAccessor().setType(a.getType()).setArray(still ? Float32Array.from(a.getElementSize() === 1 ? [0] : a.getElement(sampler.getInterpolation() === 'CUBICSPLINE' ? frame * 3 + 1 : frame, [])) : a.getArray()!.slice()).setNormalized(a.getNormalized()).setBuffer(buffer);
        const s = target.createAnimationSampler().setInput(accessor(sampler.getInput())).setOutput(accessor(sampler.getOutput())).setInterpolation(still ? 'STEP' : sampler.getInterpolation());
        copy.addSampler(s).addChannel(target.createAnimationChannel().setTargetNode(nodes[joint]).setTargetPath(path).setSampler(s));
      }
    }
  }
  for (const clip of originals) { for (const s of clip.listSamplers()) { s.getInput()?.dispose(); s.getOutput()?.dispose(); s.dispose(); } clip.listChannels().forEach((c) => c.dispose()); clip.dispose(); }
  await target.transform(resample({ tolerance: 0.004 }), prune({ keepLeaves: true }), dedup());
  for (const s of root.listAnimations().flatMap((a) => a.listSamplers())) {
    const out = s.getOutput()!, a = out.getArray()!;
    if (out.getType() === 'VEC4' && a instanceof Float32Array) out.setArray(Int16Array.from(a, (v) => Math.round(v * 32767))).setNormalized(true);
  }
  await target.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${OUT}/clips.glb`, target);
  console.log('clips', root.listAnimations().map((a) => a.getName()).join(' '));
}

const mannequin = await io.read(find(animations, /UAL2_Standard\.glb$/)), pose = readPose(mannequin);
for (const [name, entry] of Object.entries(CAST)) {
  if (only.length && !only.includes(name)) continue;
  const doc = await io.read(join(sources, 'models', `${entry.source}.glb`));
  await doc.transform(metalRough(), unweld(), weld());
  rig(doc, { doc: mannequin, pose }, entry);
  await finish(doc, name, entry.triangles, entry.texture);
}

if (!only.length || only.some((n) => n === 'scenery' || n === 'forest')) await buildScenery(io, sources, finish, only.includes('forest'));
if (!only.length || only.includes('textures')) await buildTextures(sources);
