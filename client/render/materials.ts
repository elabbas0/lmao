import * as THREE from 'three';
import { MAP } from '../../game/map';

/** World units per metre: the simulation thinks in hundreds, the renderer in ones. */
export const SCALE = 0.01;

/** A fog texture that hides nothing. */
export const CLEAR: THREE.Texture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
CLEAR.needsUpdate = true;

/** Values every material shares. */
export const shared = {
  uTime: { value: 0 },
  /** What our team can see: alpha 0 is visible, higher is hidden. */
  uFog: { value: CLEAR },
};

export interface Finish {
  /** Light along the silhouette, so characters stand out from the ground. */
  rim?: number; rimStrength?: number;
  /** Recolours painted team cloth: 'red' turns blue areas red, 'blue' turns red areas blue. */
  team?: 'red' | 'blue';
  /** Replaces the hue while keeping light and dark. */
  dye?: number;
  /** Leans pale areas (armour) towards this colour. */
  tint?: number;
  /** Moves with the wind; the higher above the root, the more. */
  sway?: number;
  /** Not dimmed by fog of war (menus). */
  lit?: boolean;
  glow?: number;
}

/** Adds the game's look to a standard material: fog of war, rim light, wind and team colours. */
export function dress<T extends THREE.Material>(material: T, finish: Finish): T {
  const uniforms = { uTime: shared.uTime, uFog: shared.uFog, uRim: { value: new THREE.Color(finish.rim ?? 0) }, uTint: { value: new THREE.Color(finish.tint ?? 0) }, uDye: { value: new THREE.Color(finish.dye ?? 0) }, uFlash: { value: 0 } };
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `uniform float uTime; varying vec2 vGround;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${finish.sway ? `
        #ifdef USE_INSTANCING
          vec2 at = instanceMatrix[3].xz;
        #else
          vec2 at = modelMatrix[3].xz;
        #endif
        float bend = max(0.0, position.y + 0.5) * ${finish.sway.toFixed(3)};
        transformed.x += (sin(uTime * 1.3 + at.x * 0.7 + at.y * 0.4) + 0.5 * sin(uTime * 2.9 + at.x * 1.9 + position.x * 3.0)) * bend;
        transformed.z += cos(uTime * 1.1 + at.y * 0.8) * bend * 0.6;` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 ground = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ground = instanceMatrix * ground;
        #endif
        vGround = (modelMatrix * ground).xz;`);
    shader.fragmentShader = `uniform sampler2D uFog; uniform vec3 uRim, uDye, uTint; uniform float uFlash; varying vec2 vGround;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${finish.team ? `{ vec3 c = diffuseColor.rgb; float k = ${finish.team === 'red' ? 'smoothstep(0.02, 0.16, c.b - max(c.r, c.g * 0.92))' : 'smoothstep(0.05, 0.2, c.r - max(c.g, c.b)) * (1.0 - smoothstep(0.03, 0.12, c.g - c.b))'};
          diffuseColor.rgb = mix(c, ${finish.team === 'red' ? 'vec3(c.b * 1.05, c.r * 0.55, c.r * 0.5)' : 'vec3(c.b * 0.35, c.r * 0.4 + c.g * 0.3, c.r * 1.2)'}, k); }` : ''}
        ${finish.tint !== undefined ? '{ vec3 c = diffuseColor.rgb; float pale = 1.0 - smoothstep(0.05, 0.3, max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))); diffuseColor.rgb = mix(c, c * uTint * 1.6 + uTint * 0.06, pale * 0.5); }' : ''}
        ${finish.dye !== undefined ? 'diffuseColor.rgb = uDye * (0.22 + 2.1 * dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)));' : ''}`)
      .replace('#include <opaque_fragment>', `
        ${finish.rim !== undefined ? `{ float edge = 1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))); outgoingLight += uRim * pow(edge, 2.6) * ${(finish.rimStrength ?? 1).toFixed(2)} * (0.55 + 0.45 * normal.y); }` : ''}
        ${finish.glow ? `outgoingLight += diffuseColor.rgb * ${finish.glow.toFixed(2)};` : ''}
        outgoingLight += uFlash * vec3(0.55, 0.42, 0.36);
        ${finish.lit ? '' : `{ float hidden = texture2D(uFog, vec2(vGround.x / ${(MAP.width * SCALE).toFixed(1)}, 1.0 - vGround.y / ${(MAP.height * SCALE).toFixed(1)})).a;
          float grey = dot(outgoingLight, vec3(0.3, 0.55, 0.15));
          outgoingLight = mix(outgoingLight, mix(vec3(grey), outgoingLight, 0.55) * vec3(0.3, 0.37, 0.52), hidden); }`}
        #include <opaque_fragment>`);
  };
  // Materials with the same recipe can share one compiled program.
  const key = JSON.stringify({ ...finish, rim: finish.rim !== undefined, tint: finish.tint !== undefined, dye: finish.dye !== undefined });
  material.customProgramCacheKey = () => key;
  return material;
}

/** Turn a loaded glTF material into ours. Painted textures do the talking, so metal is kept low. */
export function repaint(source: THREE.Material, finish: Finish & { metal?: number }) {
  const from = source as THREE.MeshStandardMaterial, dyed = finish.dye !== undefined;
  const material = new THREE.MeshStandardMaterial({
    map: from.map, normalMap: from.normalMap, color: from.color, roughness: Math.max(0.45, from.roughness), roughnessMap: from.roughnessMap, metalness: from.metalness * (finish.metal ?? 0.35), metalnessMap: from.metalnessMap,
    emissive: dyed ? 0 : from.emissive, emissiveMap: dyed ? null : from.emissiveMap, emissiveIntensity: from.emissiveMap ? 1.4 : 1,
    alphaTest: from.alphaTest || (from.transparent && from.map ? 0.4 : 0), side: from.side, vertexColors: from.vertexColors,
  });
  return dress(material, finish);
}
