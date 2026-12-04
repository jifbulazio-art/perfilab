import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import type { Member, ProfileModel, Vec3 } from '../domain/types';
import { add, axisIndex, otherAxis, scale, sectionExtents, unit } from '../domain/geometry';
import { memberMatrix } from './profileGeometry';

// ============================================================================
// Agujeros reales en los perfiles: se resta material (CSG) para los accesos de
// cabeza en la ranura y los pasos de tornillo. El resultado conserva los dos
// grupos de material del perfil (0 = cortes, 1 = caras) y las UV.
// ============================================================================

const cache = new Map<string, THREE.BufferGeometry>();
const matCut = new THREE.MeshBasicMaterial();
const matSide = new THREE.MeshBasicMaterial();

interface Hole {
  center: Vec3; // mundo del mueble
  axis: Vec3;
  r: number;
  length: number;
}

export function memberHoles(m: Member, p: ProfileModel): Hole[] {
  const ext = sectionExtents(m, p);
  const out: Hole[] = [];
  for (const h of m.machining) {
    if (!h.axis || h.kind === 'roscado-extremo') continue;
    const third = otherAxis(m.axis, h.axis);
    const c: Vec3 = add(add([...m.start], scale(unit(m.axis), h.position)), scale(unit(third), h.offset));
    const ax = unit(h.axis);
    const half = ext[h.axis] / 2;
    if (h.kind === 'perforacion-acceso') {
      const sign = h.face.startsWith('-') ? -1 : 1;
      const depth = (typeof h.depth === 'number' ? h.depth : 4) + 0.6;
      const face: Vec3 = [...c];
      face[axisIndex(h.axis)] += sign * half;
      out.push({ center: add(face, scale(ax, sign * (0.5 - depth / 2))), axis: ax, r: h.diameter / 2, length: depth + 1 });
    } else if (h.kind === 'perforacion-pasante') {
      out.push({ center: c, axis: ax, r: h.diameter / 2, length: ext[h.axis] + 2 });
    }
  }
  return out;
}

/** Geometría del perfil con los agujeros restados (en el sistema local de la pieza). */
export function drilledGeometry(base: THREE.BufferGeometry, m: Member, p: ProfileModel): THREE.BufferGeometry {
  const holes = memberHoles(m, p);
  if (!holes.length) return base;
  const key = `${base.uuid}|${m.start.join(',')}|${m.axis}|${m.widthAxis}|${holes.map((h) => `${h.center.map((v) => v.toFixed(2)).join(',')}:${h.r}:${h.length.toFixed(1)}`).join(';')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const inv = memberMatrix(m).invert();
    const ev = new Evaluator();
    ev.useGroups = true;
    ev.attributes = ['position', 'normal', 'uv'];
    let res = new Brush(base, [matCut, matSide]);
    res.updateMatrixWorld();
    const up = new THREE.Vector3(0, 1, 0);
    for (const h of holes) {
      const cyl = new Brush(new THREE.CylinderGeometry(h.r, h.r, h.length, 28), matSide);
      // pasar del mundo del mueble al sistema local de la pieza
      const world = new THREE.Matrix4().compose(new THREE.Vector3(...h.center), new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(...h.axis)), new THREE.Vector3(1, 1, 1));
      cyl.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, world));
      cyl.updateMatrixWorld();
      res = ev.evaluate(res, cyl, SUBTRACTION) as Brush;
    }
    const g = res.geometry;
    const mats = (Array.isArray(res.material) ? res.material : [res.material]) as THREE.Material[];
    for (const gr of g.groups) gr.materialIndex = mats[gr.materialIndex ?? 0] === matCut ? 0 : 1;
    if (cache.size > 300) cache.clear();
    cache.set(key, g);
    return g;
  } catch {
    return base; // si la operación falla, se muestra el perfil sin agujeros
  }
}

/**
 * Tabla con recortes rectangulares (local: centrada en la tabla). Grupos: 0 = caras, 1 = cantos.
 * Se arma por celdas (coordenadas comprimidas) en lugar de CSG: así no quedan
 * uniones en T que se ven como líneas sueltas sobre la cara.
 */
export function notchedBoardGeometry(base: THREE.BufferGeometry, notches: { c: [number, number]; s: [number, number] }[], thickness: number): THREE.BufferGeometry {
  if (!notches.length) return base;
  const key = `tabla|${base.uuid}|${notches.map((n) => `${n.c.map((v) => v.toFixed(1))}:${n.s.map((v) => v.toFixed(1))}`).join(';')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  base.computeBoundingBox();
  const bb = base.boundingBox!;
  const sx = bb.max.x - bb.min.x;
  const sy = bb.max.y - bb.min.y;
  const x0 = -sx / 2, x1 = sx / 2, y0 = -sy / 2, y1 = sy / 2;
  const hz = thickness / 2;
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const rects = notches.map((n) => ({ ax: clamp(n.c[0] - n.s[0] / 2, x0, x1), bx: clamp(n.c[0] + n.s[0] / 2, x0, x1), ay: clamp(n.c[1] - n.s[1] / 2, y0, y1), by: clamp(n.c[1] + n.s[1] / 2, y0, y1) }));
  const uniq = (a: number[]) => [...new Set(a.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
  const xs = uniq([x0, x1, ...rects.flatMap((r) => [r.ax, r.bx])]);
  const ys = uniq([y0, y1, ...rects.flatMap((r) => [r.ay, r.by])]);
  const nx = xs.length - 1, ny = ys.length - 1;
  const full: boolean[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      full.push(!rects.some((r) => cx > r.ax && cx < r.bx && cy > r.ay && cy < r.by));
    }
  const filled = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && full[j * nx + i];
  const alongX = sx >= sy;
  const faces: number[] = [], faceN: number[] = [], faceUv: number[] = [];
  const sides: number[] = [], sideN: number[] = [], sideUv: number[] = [];
  const quad = (P: number[][], n: number[], uv: number[][], pos: number[], nor: number[], uvs: number[]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...P[k]);
      nor.push(...n);
      uvs.push(...uv[k]);
    }
  };
  const fuv = (x: number, y: number) => (alongX ? [x + sx / 2, y + sy / 2] : [y + sy / 2, x + sx / 2]);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      if (!filled(i, j)) continue;
      const a = xs[i], b = xs[i + 1], c = ys[j], d = ys[j + 1];
      quad([[a, c, hz], [b, c, hz], [b, d, hz], [a, d, hz]], [0, 0, 1], [fuv(a, c), fuv(b, c), fuv(b, d), fuv(a, d)], faces, faceN, faceUv);
      quad([[a, c, -hz], [a, d, -hz], [b, d, -hz], [b, c, -hz]], [0, 0, -1], [fuv(a, c), fuv(a, d), fuv(b, d), fuv(b, c)], faces, faceN, faceUv);
      const zt = 1, zb = 0;
      if (!filled(i, j - 1)) quad([[a, c, -hz], [b, c, -hz], [b, c, hz], [a, c, hz]], [0, -1, 0], [[a + sx / 2, zb], [b + sx / 2, zb], [b + sx / 2, zt], [a + sx / 2, zt]], sides, sideN, sideUv);
      if (!filled(i, j + 1)) quad([[b, d, -hz], [a, d, -hz], [a, d, hz], [b, d, hz]], [0, 1, 0], [[b + sx / 2, zb], [a + sx / 2, zb], [a + sx / 2, zt], [b + sx / 2, zt]], sides, sideN, sideUv);
      if (!filled(i - 1, j)) quad([[a, d, -hz], [a, c, -hz], [a, c, hz], [a, d, hz]], [-1, 0, 0], [[d + sy / 2, zb], [c + sy / 2, zb], [c + sy / 2, zt], [d + sy / 2, zt]], sides, sideN, sideUv);
      if (!filled(i + 1, j)) quad([[b, c, -hz], [b, d, -hz], [b, d, hz], [b, c, hz]], [1, 0, 0], [[c + sy / 2, zb], [d + sy / 2, zb], [d + sy / 2, zt], [c + sy / 2, zt]], sides, sideN, sideUv);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...faces, ...sides], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([...faceN, ...sideN], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...faceUv, ...sideUv], 2));
  g.addGroup(0, faces.length / 3, 0);
  g.addGroup(faces.length / 3, sides.length / 3, 1);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  if (cache.size > 300) cache.clear();
  cache.set(key, g);
  return g;
}
