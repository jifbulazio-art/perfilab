import * as THREE from 'three';
import type { EdgeProfile } from '../domain/types';

// Tabla de cualquier contorno en planta (rectángulo, círculo, esquinas cortadas) con el
// canto perfilado arriba y abajo (recto, redondeado o chaflán). Mismas UV y grupos que las
// demás tablas: grupo 0 = caras, grupo 1 = canto.

interface Row {
  inset: number;
  z: number;
}

/** Filas del perfil del canto, de abajo hacia arriba, en tramos (cada tramo es una banda). */
function profileBands(T: number, bottom: EdgeProfile, top: EdgeProfile): { a: Row; b: Row; smoothA: boolean; smoothB: boolean }[] {
  const pts: { r: Row; smooth: boolean }[] = [];
  const arcN = (s: number) => Math.max(3, Math.min(10, Math.ceil(s / 1.5)));
  // abajo: desde la cara de abajo hasta el canto recto
  if (bottom.type === 'chaflan' && bottom.size > 0.05) pts.push({ r: { inset: bottom.size, z: 0 }, smooth: false }, { r: { inset: 0, z: bottom.size }, smooth: false });
  else if (bottom.type === 'redondeado' && bottom.size > 0.05) {
    const s = bottom.size;
    const n = arcN(s);
    for (let k = 0; k <= n; k++) {
      const f = ((k / n) * Math.PI) / 2;
      pts.push({ r: { inset: s * (1 - Math.sin(f)), z: s * (1 - Math.cos(f)) }, smooth: k > 0 && k < n ? true : k === n });
    }
  } else pts.push({ r: { inset: 0, z: 0 }, smooth: false });
  // arriba
  const tTop: { r: Row; smooth: boolean }[] = [];
  if (top.type === 'chaflan' && top.size > 0.05) tTop.push({ r: { inset: 0, z: T - top.size }, smooth: false }, { r: { inset: top.size, z: T }, smooth: false });
  else if (top.type === 'redondeado' && top.size > 0.05) {
    const s = top.size;
    const n = arcN(s);
    for (let k = 0; k <= n; k++) {
      const f = ((k / n) * Math.PI) / 2;
      tTop.push({ r: { inset: s * (1 - Math.cos(f)), z: T - s + s * Math.sin(f) }, smooth: k > 0 && k < n ? true : k === 0 });
    }
  } else tTop.push({ r: { inset: 0, z: T }, smooth: false });
  // unir: si el último de abajo y el primero de arriba coinciden en z, no hay tramo recto
  const all = [...pts];
  for (const p of tTop) {
    const last = all[all.length - 1];
    if (Math.abs(last.r.z - p.r.z) < 1e-4 && Math.abs(last.r.inset - p.r.inset) < 1e-4) {
      last.smooth = last.smooth && p.smooth;
      continue;
    }
    all.push(p);
  }
  const bands = [];
  for (let i = 0; i < all.length - 1; i++) bands.push({ a: all[i].r, b: all[i + 1].r, smoothA: all[i].smooth, smoothB: all[i + 1].smooth });
  return bands;
}

/** Contorno corrido hacia adentro `d` mm (inglete en cada vértice). Contorno antihorario. */
function offset(poly: [number, number][], d: number): [number, number][] {
  if (d < 1e-6) return poly;
  const n = poly.length;
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n];
    const b = poly[(i + 1) % n];
    const e1 = norm([p[0] - a[0], p[1] - a[1]]);
    const e2 = norm([b[0] - p[0], b[1] - p[1]]);
    // normal hacia adentro (izquierda) de cada lado
    const n1: [number, number] = [-e1[1], e1[0]];
    const n2: [number, number] = [-e2[1], e2[0]];
    const den = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    const k = den < 0.15 ? d / 0.15 : d / den;
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}
const norm = (v: [number, number]): [number, number] => {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
};

export function shapedBoardGeometry(outline: [number, number][], T: number, top: EdgeProfile, bottom: EdgeProfile, grainX = true): THREE.BufferGeometry {
  // limpiar puntos repetidos y dejar el contorno antihorario
  let poly = outline.filter((p, i) => {
    const q = outline[(i + 1) % outline.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05;
  });
  let area = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    area += a[0] * b[1] - b[0] * a[1];
  });
  if (area < 0) poly = [...poly].reverse();
  const n = poly.length;
  // normales hacia afuera de cada lado y "esquina suave" (giro chico, p. ej. círculo o redondeo)
  const segN: [number, number][] = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const e = norm([q[0] - p[0], q[1] - p[1]]);
    return [e[1], -e[0]];
  });
  const smoothV = poly.map((_, i) => {
    const a = segN[(i + n - 1) % n];
    const b = segN[i];
    return a[0] * b[0] + a[1] * b[1] > Math.cos((32 * Math.PI) / 180);
  });
  const vN = poly.map((_, i) => norm([segN[(i + n - 1) % n][0] + segN[i][0], segN[(i + n - 1) % n][1] + segN[i][1]]));
  // largo acumulado (para la textura del canto)
  const acc: number[] = [0];
  for (let i = 1; i <= n; i++) acc.push(acc[i - 1] + Math.hypot(poly[i % n][0] - poly[i - 1][0], poly[i % n][1] - poly[i - 1][1]));

  const bands = profileBands(T, bottom, top);
  const loops = new Map<number, [number, number][]>();
  const loopAt = (d: number) => {
    const k = Math.round(d * 1000);
    if (!loops.has(k)) loops.set(k, offset(poly, d));
    return loops.get(k)!;
  };
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  // normal de la banda en el plano (afuera, arriba)
  const bandN = (b: (typeof bands)[number]) => {
    const dOut = -(b.b.inset - b.a.inset);
    const dz = b.b.z - b.a.z;
    const l = Math.hypot(dOut, dz) || 1;
    return [dz / l, -dOut / l] as [number, number];
  };
  const bn = bands.map(bandN);
  const rowN = (bi: number, end: 'a' | 'b') => {
    const own = bn[bi];
    const smooth = end === 'a' ? bands[bi].smoothA : bands[bi].smoothB;
    const other = end === 'a' ? bn[bi - 1] : bn[bi + 1];
    if (!smooth || !other) return own;
    const s = norm([own[0] + other[0], own[1] + other[1]]);
    return s;
  };
  const push = (x: number, y: number, z: number, h: [number, number], p: [number, number], u: number) => {
    pos.push(x, y, z - T / 2);
    const v = new THREE.Vector3(h[0] * p[0], h[1] * p[0], p[1]).normalize();
    nor.push(v.x, v.y, v.z);
    uv.push(u, z / T);
  };
  bands.forEach((b, bi) => {
    const LA = loopAt(b.a.inset);
    const LB = loopAt(b.b.inset);
    const pa = rowN(bi, 'a');
    const pb = rowN(bi, 'b');
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const hi = smoothV[i] ? vN[i] : segN[i];
      const hj = smoothV[j] ? vN[j] : segN[i];
      const ui = acc[i];
      const uj = acc[i + 1];
      // dos triángulos: (Ai, Aj, Bj) y (Ai, Bj, Bi)
      push(LA[i][0], LA[i][1], b.a.z, hi, pa, ui);
      push(LA[j][0], LA[j][1], b.a.z, hj, pa, uj);
      push(LB[j][0], LB[j][1], b.b.z, hj, pb, uj);
      push(LA[i][0], LA[i][1], b.a.z, hi, pa, ui);
      push(LB[j][0], LB[j][1], b.b.z, hj, pb, uj);
      push(LB[i][0], LB[i][1], b.b.z, hi, pb, ui);
    }
  });
  const sideCount = pos.length / 3;
  // caras de arriba y de abajo
  const cap = (loop: [number, number][], z: number, up: boolean) => {
    const tris = THREE.ShapeUtils.triangulateShape(loop.map((p) => new THREE.Vector2(p[0], p[1])), []);
    for (const t of tris) {
      const ids = up ? t : [t[0], t[2], t[1]];
      for (const k of ids) {
        const p = loop[k];
        pos.push(p[0], p[1], z - T / 2);
        nor.push(0, 0, up ? 1 : -1);
        uv.push(grainX ? p[0] : p[1], grainX ? p[1] : p[0]);
      }
    }
  };
  cap(loopAt(bands[bands.length - 1].b.inset), T, true);
  cap(loopAt(bands[0].a.inset), 0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.addGroup(sideCount, pos.length / 3 - sideCount, 0);
  g.addGroup(0, sideCount, 1);
  // contornos reales (para dibujar sólo las aristas de verdad después de restar recortes)
  g.userData.loops = [...loops.values()];
  return g;
}

/**
 * Aristas de una tabla con forma (y recortes): las que no son horizontales (esquinas, chaflanes)
 * y las horizontales que caen sobre un contorno real o sobre el borde de un recorte; no las
 * líneas sueltas que deja la triangulación de la resta.
 */
export function shapedEdges(geo: THREE.BufferGeometry, loops: [number, number][][], notches: { c: [number, number]; s: [number, number] }[]): THREE.BufferGeometry {
  const all = new THREE.EdgesGeometry(geo, 25);
  if (!notches.length) return all;
  const segs: [number, number, number, number][] = [];
  for (const L of loops) L.forEach((a, i) => {
    const b = L[(i + 1) % L.length];
    segs.push([a[0], a[1], b[0], b[1]]);
  });
  for (const n of notches) {
    const x0 = n.c[0] - n.s[0] / 2, x1 = n.c[0] + n.s[0] / 2, y0 = n.c[1] - n.s[1] / 2, y1 = n.c[1] + n.s[1] / 2;
    segs.push([x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]);
  }
  const onSeg = (x: number, y: number) =>
    segs.some(([ax, ay, bx, by]) => {
      const dx = bx - ax, dy = by - ay;
      const L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      return Math.hypot(ax + t * dx - x, ay + t * dy - y) < 0.2;
    });
  const p = all.getAttribute('position');
  const keep: number[] = [];
  for (let i = 0; i < p.count; i += 2) {
    const flat = Math.abs(p.getZ(i) - p.getZ(i + 1)) < 1e-3;
    if (flat && !(onSeg(p.getX(i), p.getY(i)) && onSeg(p.getX(i + 1), p.getY(i + 1)) && onSeg((p.getX(i) + p.getX(i + 1)) / 2, (p.getY(i) + p.getY(i + 1)) / 2))) continue;
    keep.push(p.getX(i), p.getY(i), p.getZ(i), p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
  }
  all.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  return out;
}

/** Perfil de canto por defecto: el redondeo de aristas en las dos. */
export const roundProfile = (r: number): EdgeProfile => ({ type: r > 0.05 ? 'redondeado' : 'recto', size: r });
