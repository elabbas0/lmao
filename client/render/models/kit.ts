import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * A tiny modelling language. Models are lists of coloured primitives; each named part becomes one
 * merged mesh, so a whole character costs only a handful of draw calls and can still be animated.
 */
type V3 = [number, number, number];
export interface Shape { geo: THREE.BufferGeometry; color: number; at?: V3; rot?: V3; scale?: V3; glow?: boolean }

export const box = (w: number, h: number, d: number, color: number, at?: V3, rot?: V3): Shape => ({ geo: new THREE.BoxGeometry(w, h, d), color, at, rot });
export const ball = (r: number, color: number, at?: V3, scale?: V3, detail = 1): Shape => ({ geo: new THREE.IcosahedronGeometry(r, detail), color, at, scale });
export const tube = (top: number, bottom: number, h: number, color: number, at?: V3, rot?: V3, sides = 8): Shape => ({ geo: new THREE.CylinderGeometry(top, bottom, h, sides), color, at, rot });
export const cone = (r: number, h: number, color: number, at?: V3, rot?: V3, sides = 8): Shape => ({ geo: new THREE.ConeGeometry(r, h, sides), color, at, rot });
export const hoop = (r: number, thick: number, color: number, at?: V3, rot?: V3, arc = Math.PI * 2): Shape => ({ geo: new THREE.TorusGeometry(r, thick, 6, 18, arc), color, at, rot });
/** Mark shapes as self-lit. */
export const glow = (...shapes: Shape[]): Shape[] => shapes.map((s) => ({ ...s, glow: true }));

/** Lit material with a soft rim so characters stand out from the ground. */
const solid = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.78, metalness: 0.05 });
solid.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
    outgoingLight += rim * vec3(0.55, 0.62, 0.6) * 0.45;
    #include <opaque_fragment>`);
};
const lit = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

function merge(shapes: Shape[]) {
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  const list = shapes.map(({ geo, color: hex, at, rot, scale }) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    dummy.position.set(...(at ?? [0, 0, 0])); dummy.rotation.set(...(rot ?? [0, 0, 0])); dummy.scale.set(...(scale ?? [1, 1, 1]));
    dummy.updateMatrix();
    g.applyMatrix4(dummy.matrix);
    color.set(hex);
    const count = g.attributes.position.count, colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  });
  return mergeGeometries(list);
}

export interface PartSpec { pivot: V3; shapes: Shape[]; parent?: string }
export type ModelSpec = Record<string, PartSpec>;
export interface Model { root: THREE.Group; parts: Record<string, THREE.Object3D> }

/** Compile a spec once, then stamp out cheap copies that share geometry. */
export function createFactory(spec: ModelSpec, scale = 1): () => Model {
  const compiled = Object.entries(spec).map(([name, part]) => ({
    name, part,
    solid: part.shapes.some((s) => !s.glow) ? merge(part.shapes.filter((s) => !s.glow)) : null,
    glow: part.shapes.some((s) => s.glow) ? merge(part.shapes.filter((s) => s.glow)) : null,
  }));
  return () => {
    const root = new THREE.Group(), inner = new THREE.Group();
    inner.scale.setScalar(scale);
    root.add(inner);
    const parts: Record<string, THREE.Object3D> = { inner };
    for (const { name, part, solid: body, glow: light } of compiled) {
      const node = new THREE.Group();
      node.position.set(...part.pivot);
      if (body) { const mesh = new THREE.Mesh(body, solid); mesh.castShadow = true; mesh.receiveShadow = true; node.add(mesh); }
      if (light) node.add(new THREE.Mesh(light, lit));
      (part.parent ? parts[part.parent] : inner).add(node);
      parts[name] = node;
    }
    return { root, parts };
  };
}
