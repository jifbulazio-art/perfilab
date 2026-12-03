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
