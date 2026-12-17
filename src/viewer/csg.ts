import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three-stdlib';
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
export function notchedBoardGeometry(base: THREE.BufferGeometry, notches: { c: [number, number]; s: [number, number] }[], thickness: number, grainX?: boolean): THREE.BufferGeometry {
  if (!notches.length) return base;
  const key = `tabla|${base.uuid}|${grainX}|${notches.map((n) => `${n.c.map((v) => v.toFixed(1))}:${n.s.map((v) => v.toFixed(1))}`).join(';')}`;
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
  const alongX = grainX ?? sx >= sy;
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

const matFace = new THREE.MeshBasicMaterial();
const matEdge = new THREE.MeshBasicMaterial();

/**
 * Recortes rectangulares (para que pasen perfiles) restados a una tabla de cualquier forma
 * (círculo, esquinas, canto perfilado): conserva el contorno y el canto. Grupos 0 = caras, 1 = canto.
 */
export function subtractNotches(base: THREE.BufferGeometry, notches: { c: [number, number]; s: [number, number] }[], thickness: number): THREE.BufferGeometry {
  if (!notches.length) return base;
  const key = `resta|${base.uuid}|${notches.map((n) => `${n.c.map((v) => v.toFixed(1))}:${n.s.map((v) => v.toFixed(1))}`).join(';')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let g = base;
  try {
    const ev = new Evaluator();
    ev.useGroups = true;
    ev.attributes = ['position', 'normal', 'uv'];
    let res = new Brush(base, [matFace, matEdge]);
    res.updateMatrixWorld();
    for (const n of notches) {
      const box = new Brush(new THREE.BoxGeometry(n.s[0], n.s[1], thickness + 4), matEdge);
      box.position.set(n.c[0], n.c[1], 0);
      box.updateMatrixWorld();
      res = ev.evaluate(res, box, SUBTRACTION) as Brush;
    }
    const mats = (Array.isArray(res.material) ? res.material : [res.material]) as THREE.Material[];
    for (const gr of res.geometry.groups) gr.materialIndex = mats[gr.materialIndex ?? 0] === matFace ? 0 : 1;
    g = res.geometry;
  } catch {
    /* sin recortes si falla: se ve la tabla entera */
  }
  if (cache.size > 300) cache.clear();
  cache.set(key, g);
  return g;
}

/**
 * Tabla de forma libre (contorno local, centrado en la tabla) con recortes
 * rectangulares. Grupos: 0 = caras, 1 = cantos. UV en mm como las otras tablas.
 */
export function polygonBoardGeometry(outline: [number, number][], thickness: number, notches: { c: [number, number]; s: [number, number] }[], grainX = true): THREE.BufferGeometry {
  const key = `poly|${grainX}|${outline.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(';')}|${thickness}|${notches.map((n) => `${n.c.map((v) => v.toFixed(1))}:${n.s.map((v) => v.toFixed(1))}`).join(';')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  // sentido antihorario para que las normales queden hacia afuera
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const pts = area < 0 ? [...outline].reverse() : outline;
  const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  let g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(sh, { depth: thickness, bevelEnabled: false });
  g.translate(0, 0, -thickness / 2);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const nz = Math.abs(nor.getZ(i));
    const pz = (pos.getZ(i) + thickness / 2) / thickness;
    if (nz > 0.7) uv.setXY(i, grainX ? pos.getX(i) : pos.getY(i), grainX ? pos.getY(i) : pos.getX(i));
    else if (Math.abs(nor.getX(i)) > Math.abs(nor.getY(i))) uv.setXY(i, pos.getY(i), pz);
    else uv.setXY(i, pos.getX(i), pz);
  }
  uv.needsUpdate = true;
  if (notches.length) {
    try {
      const ev = new Evaluator();
      ev.useGroups = true;
      ev.attributes = ['position', 'normal', 'uv'];
      let res = new Brush(g, [matFace, matEdge]);
      res.updateMatrixWorld();
      for (const n of notches) {
        const box = new Brush(new THREE.BoxGeometry(n.s[0], n.s[1], thickness + 4), matEdge);
        box.position.set(n.c[0], n.c[1], 0);
        box.updateMatrixWorld();
        res = ev.evaluate(res, box, SUBTRACTION) as Brush;
      }
      const mats = (Array.isArray(res.material) ? res.material : [res.material]) as THREE.Material[];
      for (const gr of res.geometry.groups) gr.materialIndex = mats[gr.materialIndex ?? 0] === matFace ? 0 : 1;
      g = res.geometry;
    } catch {
      /* sin recortes si falla */
    }
  }
  if (cache.size > 300) cache.clear();
  cache.set(key, g);
  return g;
}

/**
 * Aristas de una tabla de forma libre: sólo el contorno real (polígono y
 * recortes), sin las líneas internas que deja la triangulación.
 */
export function boardOutlineEdges(outline: [number, number][], notches: { c: [number, number]; s: [number, number] }[], geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const all = new THREE.EdgesGeometry(geo, 30);
  const segs: [number, number, number, number][] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    segs.push([a[0], a[1], b[0], b[1]]);
  });
  for (const n of notches) {
    const x0 = n.c[0] - n.s[0] / 2, x1 = n.c[0] + n.s[0] / 2, y0 = n.c[1] - n.s[1] / 2, y1 = n.c[1] + n.s[1] / 2;
    segs.push([x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]);
  }
  const onBoundary = (x: number, y: number) =>
    segs.some(([ax, ay, bx, by]) => {
      const dx = bx - ax, dy = by - ay;
      const L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      return Math.hypot(ax + t * dx - x, ay + t * dy - y) < 0.05;
    });
  const p = all.getAttribute('position');
  const keep: number[] = [];
  for (let i = 0; i < p.count; i += 2) {
    const z0 = p.getZ(i), z1 = p.getZ(i + 1);
    const flat = Math.abs(z0 - z1) < 1e-3;
    if (flat) {
      const mx = (p.getX(i) + p.getX(i + 1)) / 2, my = (p.getY(i) + p.getY(i + 1)) / 2;
      if (!onBoundary(mx, my)) continue;
    }
    keep.push(p.getX(i), p.getY(i), z0, p.getX(i + 1), p.getY(i + 1), z1);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  all.dispose();
  return out;
}

/** redondeo (lijado) del borde de los agujeros y cajeados, en mm */
export const HOLE_FILLET = 0.8;

export interface BoardHole {
  c: [number, number];
  r: number;
  cb?: { r: number; depth: number };
}

/** Agujeros pasantes (con cajeado desde arriba) restados a una tabla acostada (local: centrada, espesor en z). */
export function subtractHoles(base: THREE.BufferGeometry, holes: BoardHole[], thickness: number): THREE.BufferGeometry {
  if (!holes.length) return base;
  const key = `agujeros|${base.uuid}|${thickness}|${holes.map((h) => `${h.c.map((v) => v.toFixed(1))}:${h.r}:${h.cb ? `${h.cb.r}/${h.cb.depth}` : ''}`).join(';')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let g = base;
  try {
    const ev = new Evaluator();
    ev.useGroups = true;
    ev.attributes = ['position', 'normal', 'uv'];
    let res = new Brush(base, [matFace, matEdge]);
    res.updateMatrixWorld();
    const cut = (r: number, h: number, z: number, x: number, y: number) => {
      const b = new Brush(new THREE.CylinderGeometry(r, r, h, 32), matEdge);
      b.rotation.set(Math.PI / 2, 0, 0);
      b.position.set(x, y, z);
      b.updateMatrixWorld();
      res = ev.evaluate(res, b, SUBTRACTION) as Brush;
    };
    // borde lijado: cono chico arriba de cada borde visible
    const rim = (r: number, zTop: number, x: number, y: number) => {
      const f = HOLE_FILLET;
      const b = new Brush(new THREE.CylinderGeometry(r + f + 0.5, r, f + 0.5, 32), matEdge);
      b.rotation.set(Math.PI / 2, 0, 0);
      b.position.set(x, y, zTop - f + (f + 0.5) / 2);
      b.updateMatrixWorld();
      res = ev.evaluate(res, b, SUBTRACTION) as Brush;
    };
    for (const h of holes) {
      cut(h.r, thickness + 4, 0, h.c[0], h.c[1]);
      if (h.cb) cut(h.cb.r, h.cb.depth + 2, thickness / 2 - h.cb.depth / 2 + 1, h.c[0], h.c[1]);
      if (h.cb && h.cb.r - h.r > 2 * HOLE_FILLET) rim(h.r, thickness / 2 - h.cb.depth, h.c[0], h.c[1]);
      rim(h.cb ? h.cb.r : h.r, thickness / 2, h.c[0], h.c[1]);
    }
    const mats = (Array.isArray(res.material) ? res.material : [res.material]) as THREE.Material[];
    for (const gr of res.geometry.groups) gr.materialIndex = mats[gr.materialIndex ?? 0] === matFace ? 0 : 1;
    g = res.geometry;
  } catch {
    /* sin agujeros si falla */
  }
  if (cache.size > 300) cache.clear();
  cache.set(key, g);
  return g;
}

/** Suma a las aristas de la tabla los círculos de los agujeros y cajeados. */
export function withHoleEdges(edges: THREE.BufferGeometry, holes: BoardHole[], thickness: number): THREE.BufferGeometry {
  if (!holes.length) return edges;
  const pos = Array.from((edges.getAttribute('position') as THREE.BufferAttribute).array as Float32Array);
  const ring = (x: number, y: number, r: number, z: number) => {
    const n = 32;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const b = ((k + 1) / n) * Math.PI * 2;
      pos.push(x + r * Math.cos(a), y + r * Math.sin(a), z, x + r * Math.cos(b), y + r * Math.sin(b), z);
    }
  };
  const t = thickness / 2;
  for (const h of holes) {
    ring(h.c[0], h.c[1], h.r, -t);
    if (h.cb) {
      ring(h.c[0], h.c[1], h.cb.r + HOLE_FILLET, t);
      ring(h.c[0], h.c[1], h.cb.r, t - h.cb.depth);
      ring(h.c[0], h.c[1], h.r + (h.cb.r - h.r > 2 * HOLE_FILLET ? HOLE_FILLET : 0), t - h.cb.depth);
    } else ring(h.c[0], h.c[1], h.r + HOLE_FILLET, t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/**
 * Tabla de cantos rectos con agujeros y cajeados armada sin CSG (sin grietas en
 * la cara): una capa de abajo con los agujeros de paso y una de arriba, del alto
 * del cajeado, con los agujeros grandes. Local: centrada, espesor en z. Grupos 0 = caras, 1 = cantos.
 */
export function holedBoardGeometry(outline: [number, number][], thickness: number, holes: BoardHole[], grainX = true): THREE.BufferGeometry {
  const key = `perforada|${grainX}|${thickness}|${outline.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(';')}|${holes.map((h) => `${h.c.map((v) => v.toFixed(1))}:${h.r}:${h.cb ? `${h.cb.r}/${h.cb.depth}` : ''}`).join(';')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const pts = area < 0 ? [...outline].reverse() : outline;
  const cb = Math.max(0, ...holes.map((h) => h.cb?.depth ?? 0));
  const slab = (z0: number, depth: number, radius: (h: BoardHole) => number) => {
    const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    for (const h of holes) {
      const path = new THREE.Path();
      path.absarc(h.c[0], h.c[1], radius(h), 0, Math.PI * 2, true);
      sh.holes.push(path);
    }
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 32 }).toNonIndexed();
    g.translate(0, 0, z0);
    g.computeVertexNormals();
    return g;
  };
  // borde lijado de los agujeros: se saca la tapa de arriba de la capa, se bajan las paredes de los
  // agujeros visibles HOLE_FILLET y se agrega una tapa nueva con los agujeros agrandados + el cuarto de caña
  const fillet = (g: THREE.BufferGeometry, topZ: number, radius: (h: BoardHole) => number, vis: (h: BoardHole) => boolean) => {
    const f = HOLE_FILLET;
    const fh = holes.filter((h) => vis(h) && radius(h) > f);
    if (!fh.length) return g;
    const pos = g.getAttribute('position');
    const caps: number[] = [];
    const sides: number[] = [];
    for (const gr of g.groups) {
      for (let i = gr.start; i < gr.start + gr.count; i += 3) {
        const tri: number[] = [];
        let allTop = true;
        for (let k = 0; k < 3; k++) {
          let z = pos.getZ(i + k);
          const x = pos.getX(i + k), y = pos.getY(i + k);
          if (Math.abs(z - topZ) > 1e-4) allTop = false;
          else if (gr.materialIndex !== 0 && fh.some((h) => Math.abs(Math.hypot(x - h.c[0], y - h.c[1]) - radius(h)) < 0.05)) z = topZ - f;
          tri.push(x, y, z);
        }
        if (gr.materialIndex === 0 && allTop) continue;
        (gr.materialIndex === 0 ? caps : sides).push(...tri);
      }
    }
    // tapa nueva
    const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    for (const h of holes) {
      const path = new THREE.Path();
      path.absarc(h.c[0], h.c[1], radius(h) + (fh.includes(h) ? f : 0), 0, Math.PI * 2, true);
      sh.holes.push(path);
    }
    const cap = new THREE.ShapeGeometry(sh, 32).toNonIndexed();
    const cp = cap.getAttribute('position');
    for (let i = 0; i < cp.count; i += 3) {
      const a = [0, 1, 2].map((k) => [cp.getX(i + k), cp.getY(i + k)]);
      const cr = (a[1][0] - a[0][0]) * (a[2][1] - a[0][1]) - (a[1][1] - a[0][1]) * (a[2][0] - a[0][0]);
      for (const k of cr >= 0 ? [0, 1, 2] : [0, 2, 1]) caps.push(a[k][0], a[k][1], topZ);
    }
    cap.dispose();
    // cuarto de caña: mismos puntos que la pared (getPoints(32) del mismo arco)
    const steps = 4;
    for (const h of fh) {
      const R = radius(h);
      const path = new THREE.Path();
      path.absarc(h.c[0], h.c[1], R, 0, Math.PI * 2, true);
      const ring = path.getPoints(32);
      const at = (q: THREE.Vector2, j: number): [number, number, number] => {
        const phi = (j / steps) * (Math.PI / 2);
        const dx = q.x - h.c[0], dy = q.y - h.c[1];
        const L = Math.hypot(dx, dy) || 1;
        const rr = R + f - f * Math.cos(phi);
        return [h.c[0] + (dx / L) * rr, h.c[1] + (dy / L) * rr, topZ - f + f * Math.sin(phi)];
      };
      for (let k = 0; k < ring.length - 1; k++) {
        for (let j = 0; j < steps; j++) {
          const a = at(ring[k], j), b = at(ring[k + 1], j), c = at(ring[k + 1], j + 1), d = at(ring[k], j + 1);
          // normal hacia el eje del agujero y hacia arriba
          const mx = (a[0] + c[0]) / 2 - h.c[0], my = (a[1] + c[1]) / 2 - h.c[1];
          const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
          const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const out = -(nx * mx + ny * my) + nz >= 0;
          const quad = out ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
          for (const v of quad) sides.push(...v);
        }
      }
    }
    g.dispose();
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute([...caps, ...sides], 3));
    out.addGroup(0, caps.length / 3, 0);
    out.addGroup(caps.length / 3, sides.length / 3, 1);
    out.computeVertexNormals();
    return out;
  };
  const parts =
    cb > 0
      ? [fillet(slab(-thickness / 2, thickness - cb, (h) => h.r), thickness / 2 - cb, (h) => h.r, (h) => !!h.cb && h.cb.r - h.r > 2 * HOLE_FILLET), fillet(slab(thickness / 2 - cb, cb, (h) => (h.cb ? h.cb.r : h.r)), thickness / 2, (h) => (h.cb ? h.cb.r : h.r), () => true)]
      : [fillet(slab(-thickness / 2, thickness, (h) => h.r), thickness / 2, (h) => h.r, () => true)];
  // unir conservando los grupos (0 = tapas, 1 = cantos y paredes de los agujeros)
  const P: number[] = [], N: number[] = [], U: number[] = [];
  const sides: { p: number[]; n: number[]; u: number[] } = { p: [], n: [], u: [] };
  for (const g of parts) {
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    for (const gr of g.groups) {
      const to = gr.materialIndex === 0 ? { p: P, n: N, u: U } : sides;
      for (let i = gr.start; i < gr.start + gr.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        to.p.push(x, y, z);
        to.n.push(nor.getX(i), nor.getY(i), nor.getZ(i));
        const pz = (z + thickness / 2) / thickness;
        if (gr.materialIndex === 0) to.u.push(grainX ? x : y, grainX ? y : x);
        else to.u.push(Math.abs(nor.getX(i)) > Math.abs(nor.getY(i)) ? y : x, pz);
      }
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute([...P, ...sides.p], 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute([...N, ...sides.n], 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute([...U, ...sides.u], 2));
  out.addGroup(0, P.length / 3, 0);
  out.addGroup(P.length / 3, sides.p.length / 3, 1);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  if (cache.size > 300) cache.clear();
  cache.set(key, out);
  return out;
}

/**
 * Cubo de unión triple (bloque externo), en posición canónica: centrado en el origen, con las caras
 * libres (con tapita) hacia −x, −y, −z y las caras que tocan los perfiles hacia +x, +y, +z.
 * Cada cara libre tiene un avellanado grande que llega más allá del centro: los tres se cruzan y
 * dejan el hueco interior típico. Desde el fondo de cada uno sale el paso del tornillo hacia la cara
 * opuesta (donde está el perfil). Aristas con el mismo radio que el perfil.
 */
export function cornerBlockGeometry(module: number, r: number, boreR: number, holeR: number, wall: number): THREE.BufferGeometry {
  const key = `cubo|${module}|${r}|${boreR}|${holeR}|${wall}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const h = module / 2;
  const box = new RoundedBoxGeometry(module, module, module, 3, Math.max(0.1, Math.min(r, h - 0.1)));
  const ev = new Evaluator();
  ev.attributes = ['position', 'normal'];
  ev.useGroups = false;
  let res = new Brush(box);
  res.updateMatrixWorld();
  const depth = module - wall; // desde la cara libre hasta el fondo del avellanado
  const axes: [Vec3, THREE.Euler][] = [
    [[1, 0, 0], new THREE.Euler(0, 0, Math.PI / 2)],
    [[0, 1, 0], new THREE.Euler(0, 0, 0)],
    [[0, 0, 1], new THREE.Euler(Math.PI / 2, 0, 0)],
  ];
  for (const [a, rot] of axes) {
    const bore = new Brush(new THREE.CylinderGeometry(boreR, boreR, depth + 1, 40));
    bore.rotation.copy(rot);
    bore.position.set(...(a.map((v) => v * (-h - 0.5 + (depth + 1) / 2)) as Vec3));
    bore.updateMatrixWorld();
    res = ev.evaluate(res, bore, SUBTRACTION) as Brush;
    const hole = new Brush(new THREE.CylinderGeometry(holeR, holeR, wall + 2, 24));
    hole.rotation.copy(rot);
    hole.position.set(...(a.map((v) => v * (h - wall / 2)) as Vec3));
    hole.updateMatrixWorld();
    res = ev.evaluate(res, hole, SUBTRACTION) as Brush;
  }
  const g = res.geometry;
  cache.set(key, g);
  return g;
}
