import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODELS = [
  'odrun', 'sefa', 'wick', 'nerrin', 'iola', 'melee', 'caster', 'golem', 'ogre',
  'hammer', 'staff', 'blade', 'crossbow', 'shortsword', 'wand', 'axe', 'ballista',
  'tower', 'crystal', 'crystals', 'obelisk', 'pillar', 'lion', 'gate', 'ruins', 'forest',
] as const;
export type ModelName = (typeof MODELS)[number];
const TEXTURES = ['grass', 'dirt', 'cobble', 'slabs', 'cliff', 'cobble-normal', 'slabs-normal', 'cliff-normal'] as const;

const models = {} as Record<ModelName, THREE.Group>;
const textures = {} as Record<(typeof TEXTURES)[number], THREE.Texture>;
const clips: Record<string, THREE.AnimationClip> = {};
export const model = (name: ModelName) => models[name];
export const texture = (name: (typeof TEXTURES)[number]) => textures[name];
export const clip = (name: string) => clips[name];

/** Fetch everything the game draws. `onProgress` gets a share from 0 to 1. */
export async function loadAssets(onProgress: (share: number) => void) {
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), images = new THREE.TextureLoader();
  // Load textures inside models as images. The default fetches blob: addresses, which strict security policies refuse.
  gltf.register((parser) => { parser.textureLoader = new THREE.TextureLoader(); return { name: 'LMAO_image_textures' }; });
  let done = 0;
  const total = MODELS.length + TEXTURES.length + 1;
  const count = <T>(job: Promise<T>) => job.then((value) => { onProgress(++done / total); return value; });
  await Promise.all([
    ...MODELS.map(async (name) => { models[name] = (await count(gltf.loadAsync(`./models/${name}.glb`))).scene; }),
    ...TEXTURES.map(async (name) => {
      const t = textures[name] = await count(images.loadAsync(`./textures/${name}.webp`));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      if (!name.endsWith('normal')) t.colorSpace = THREE.SRGBColorSpace;
    }),
    count(gltf.loadAsync('./models/clips.glb')).then((file) => { for (const c of file.animations) clips[c.name] = c; }),
  ]);
}
