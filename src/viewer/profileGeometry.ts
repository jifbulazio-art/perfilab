import * as THREE from 'three';
import type { Axis, Member, ProfileModel } from '../domain/types';
import { buildSection, sectionKey } from '../catalog/section';
import { otherAxis, unit } from '../domain/geometry';

const shapeCache = new Map<string, THREE.Shape>();
const geomCache = new Map<string, THREE.ExtrudeGeometry>();

export function profileShape(p: ProfileModel): THREE.Shape {
  const k = sectionKey(p);
  const hit = shapeCache.get(k);
  if (hit) return hit;
  const g = buildSection(p);
  const s = new THREE.Shape(g.outer.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const b of g.bores) {
    const h = new THREE.Path();
    h.absarc(b.c[0], b.c[1], b.r, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  shapeCache.set(k, s);
  return s;
}

/** Geometría extruida (sección real con ranuras y orificios) a lo largo de +Z local. */
export function profileGeometry(p: ProfileModel, length: number): THREE.ExtrudeGeometry {
  const k = `${sectionKey(p)}|${length.toFixed(2)}`;
  const hit = geomCache.get(k);
  if (hit) return hit;
  const g = new THREE.ExtrudeGeometry(profileShape(p), { depth: Math.max(length, 0.1), bevelEnabled: false, curveSegments: 10 });
  g.computeVertexNormals();
  if (geomCache.size > 400) geomCache.clear();
  geomCache.set(k, g);
  return g;
}

/** Matriz que lleva el sistema local de la sección (X=ancho, Y=alto, Z=eje) al
 *  sistema del mueble (Z arriba). */
export function memberMatrix(m: Pick<Member, 'axis' | 'widthAxis' | 'start'>): THREE.Matrix4 {
  const w = new THREE.Vector3(...unit(m.axis));
  const u = new THREE.Vector3(...unit(m.widthAxis));
  const heightAxis: Axis = otherAxis(m.axis, m.widthAxis);
  let v = new THREE.Vector3(...unit(heightAxis));
  if (new THREE.Vector3().crossVectors(u, v).dot(w) < 0) v = v.negate();
  const mat = new THREE.Matrix4().makeBasis(u, v, w);
  mat.setPosition(m.start[0], m.start[1], m.start[2]);
  return mat;
}
