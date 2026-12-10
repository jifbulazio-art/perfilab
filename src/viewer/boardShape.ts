import * as THREE from 'three';
import polygonClipping from 'polygon-clipping';
import type { EdgeProfile } from '../domain/types';

// Tabla de cualquier contorno en planta (rectángulo, círculo, esquinas cortadas) con el
// canto perfilado arriba y abajo (recto, redondeado o chaflán). Mismas UV y grupos que las
// demás tablas: grupo 0 = caras, grupo 1 = canto.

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

/** Canto de un tramo: cuánto se mete el borde a la altura z (perfil de abajo y de arriba). */
interface EdgeSet {
  top: EdgeProfile;
  bottom: EdgeProfile;
}
function insetAt(e: EdgeSet, z: number, T: number): number {
  const one = (p: EdgeProfile, h: number) => {
    const sz = p.size;
    if (sz <= 0.05 || p.type === 'recto' || h >= sz) return 0;
    if (p.type === 'chaflan') return sz - h;
    const d = sz - h;
    return sz - Math.sqrt(Math.max(0, sz * sz - d * d));
  };
  return Math.max(one(e.bottom, z), one(e.top, T - z));
}
/** Alturas donde cambia el canto (quiebres de chaflán y puntos de los redondeos). */
function rowsOf(sets: EdgeSet[], T: number): number[] {
  const zs = [0, T];
  const arcN = (sz: number) => Math.max(3, Math.min(10, Math.ceil(sz / 1.5)));
  for (const e of sets) {
    for (const [p, up] of [[e.bottom, false], [e.top, true]] as [EdgeProfile, boolean][]) {
      if (p.size <= 0.05 || p.type === 'recto') continue;
      if (p.type === 'chaflan') zs.push(up ? T - p.size : p.size);
      else {
        const n = arcN(p.size);
        for (let k = 1; k <= n; k++) {
          const f = ((k / n) * Math.PI) / 2;
          const h = p.size * (1 - Math.cos(f));
          zs.push(up ? T - h : h);
        }
      }
    }
  }
  const out: number[] = [];
  for (const z of zs.filter((z) => z >= 0 && z <= T).sort((x, y) => x - y)) if (!out.length || z - out[out.length - 1] > 1e-3) out.push(z);
  return out;
}

/**
 * Tabla de cualquier contorno con el canto perfilado arriba y abajo. Cada tramo del contorno
 * puede llevar su propio canto (`cut`): p. ej. los recortes por donde pasan perfiles llevan
 * sólo el redondeo chico general, no el chaflán decorativo del borde. `holes`: agujeros interiores.
 */
export function shapedBoardGeometry(outline: [number, number][], T: number, top: EdgeProfile, bottom: EdgeProfile, grainX = true, holes: [number, number][][] = [], cut?: { top: EdgeProfile; bottom: EdgeProfile; isCut: (a: [number, number], b: [number, number]) => boolean }): THREE.BufferGeometry {
  const clean = (L: [number, number][]) => L.filter((p, i) => {
    const q = L[(i + 1) % L.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05;
  });
  const signed = (L: [number, number][]) => L.reduce((s, a, i) => s + a[0] * L[(i + 1) % L.length][1] - L[(i + 1) % L.length][0] * a[1], 0);
  let poly = clean(outline);
  if (signed(poly) < 0) poly = [...poly].reverse();
  // agujeros en sentido horario: "a la izquierda" sigue siendo hacia la madera
  const holeLoops = holes.map(clean).filter((h) => h.length >= 3).map((h) => (signed(h) > 0 ? [...h].reverse() : h));
  const main: EdgeSet = { top, bottom };
  const cutSet: EdgeSet = cut ? { top: cut.top, bottom: cut.bottom } : main;
  const rows = rowsOf([main, cutSet], T);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const sideOf = (L: [number, number][], isHole: boolean) => {
    const n = L.length;
    const e = L.map((p, i) => norm([L[(i + 1) % n][0] - p[0], L[(i + 1) % n][1] - p[1]]));
    const segN: [number, number][] = e.map((v) => [v[1], -v[0]]); // hacia afuera de la madera
    const sets: EdgeSet[] = L.map((p, i) => (isHole || (cut && cut.isCut(p, L[(i + 1) % n])) ? cutSet : main));
    const smoothV = L.map((_, i) => {
      const a = segN[(i + n - 1) % n];
      const b = segN[i];
      return a[0] * b[0] + a[1] * b[1] > Math.cos((32 * Math.PI) / 180) && sets[(i + n - 1) % n] === sets[i];
    });
    const vN = L.map((_, i) => norm([segN[(i + n - 1) % n][0] + segN[i][0], segN[(i + n - 1) % n][1] + segN[i][1]]));
    const acc: number[] = [0];
    for (let i = 1; i <= n; i++) acc.push(acc[i - 1] + Math.hypot(L[i % n][0] - L[i - 1][0], L[i % n][1] - L[i - 1][1]));
    /** contorno a la altura z: cada lado corrido hacia adentro lo que pide su canto */
    const loopAt = (z: number): [number, number][] =>
      L.map((p, i) => {
        const h = (i + n - 1) % n;
        const d1 = insetAt(sets[h], z, T);
        const d2 = insetAt(sets[i], z, T);
        if (d1 < 1e-6 && d2 < 1e-6) return p;
        const n1: [number, number] = [-segN[h][0], -segN[h][1]];
        const n2: [number, number] = [-segN[i][0], -segN[i][1]];
        // cruce de las dos rectas corridas
        const a1: [number, number] = [p[0] + n1[0] * d1, p[1] + n1[1] * d1];
        const a2: [number, number] = [p[0] + n2[0] * d2, p[1] + n2[1] * d2];
        const cr = e[h][0] * e[i][1] - e[h][1] * e[i][0];
        if (Math.abs(cr) < 1e-4) return [(a1[0] + a2[0]) / 2, (a1[1] + a2[1]) / 2];
        const t = ((a2[0] - a1[0]) * e[i][1] - (a2[1] - a1[1]) * e[i][0]) / cr;
        const q: [number, number] = [a1[0] + e[h][0] * t, a1[1] + e[h][1] * t];
        const lim = 4 * Math.max(d1, d2);
        const dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
        return dd > lim ? [p[0] + ((q[0] - p[0]) * lim) / dd, p[1] + ((q[1] - p[1]) * lim) / dd] : q;
      });
    const loops = rows.map(loopAt);
    /** normal de un lado a la altura z (dentro de la banda, para respetar los quiebres) */
    const tilt = (set: EdgeSet, z: number, into: number): [number, number] => {
      const zz = Math.min(T, Math.max(0, z + into * 1e-3));
      const h = 1e-3;
      const d = (insetAt(set, Math.min(T, zz + h), T) - insetAt(set, Math.max(0, zz - h), T)) / (Math.min(T, zz + h) - Math.max(0, zz - h));
      const l = Math.hypot(1, d);
      return [1 / l, d / l];
    };
    const push = (x: number, y: number, z: number, hz: [number, number], tl: [number, number], u: number) => {
      pos.push(x, y, z - T / 2);
      const v = new THREE.Vector3(hz[0] * tl[0], hz[1] * tl[0], tl[1]).normalize();
      nor.push(v.x, v.y, v.z);
      uv.push(u, z / T);
    };
    for (let r = 0; r < rows.length - 1; r++) {
      const za = rows[r];
      const zb = rows[r + 1];
      const LA = loops[r];
      const LB = loops[r + 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const hi = smoothV[i] ? vN[i] : segN[i];
        const hj = smoothV[j] ? vN[j] : segN[i];
        const ta = tilt(sets[i], za, 1);
        const tb = tilt(sets[i], zb, -1);
        push(LA[i][0], LA[i][1], za, hi, ta, acc[i]);
        push(LA[j][0], LA[j][1], za, hj, ta, acc[i + 1]);
        push(LB[j][0], LB[j][1], zb, hj, tb, acc[i + 1]);
        push(LA[i][0], LA[i][1], za, hi, ta, acc[i]);
        push(LB[j][0], LB[j][1], zb, hj, tb, acc[i + 1]);
        push(LB[i][0], LB[i][1], zb, hi, tb, acc[i]);
      }
    }
    return loops;
  };
  const outer = sideOf(poly, false);
  const inner = holeLoops.map((h) => sideOf(h, true));
  const sideCount = pos.length / 3;
  const cap = (ri: number, z: number, up: boolean) => {
    const loop = outer[ri];
    const hs = inner.map((f) => f[ri]);
    const flat = [...loop, ...hs.flat()];
    const tris = THREE.ShapeUtils.triangulateShape(loop.map((p) => new THREE.Vector2(p[0], p[1])), hs.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1]))));
    for (const t of tris) {
      const ids = up ? t : [t[0], t[2], t[1]];
      for (const k of ids) {
        const p = flat[k];
        pos.push(p[0], p[1], z - T / 2);
        nor.push(0, 0, up ? 1 : -1);
        uv.push(grainX ? p[0] : p[1], grainX ? p[1] : p[0]);
      }
    }
  };
  cap(rows.length - 1, T, true);
  cap(0, 0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.addGroup(sideCount, pos.length / 3 - sideCount, 0);
  g.addGroup(0, sideCount, 1);
  g.userData.loops = [...outer, ...inner].flat();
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

function inPoly(p: [number, number], poly: [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Contorno de la unión de rectángulos (recortes que se cruzan, p. ej. una cruceta). */
function rectUnionLoop(rects: { x0: number; y0: number; x1: number; y1: number }[]): [number, number][] | null {
  const uniq = (a: number[]) => [...new Set(a.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
  const xs = uniq(rects.flatMap((r) => [r.x0, r.x1]));
  const ys = uniq(rects.flatMap((r) => [r.y0, r.y1]));
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const full = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= nx || j >= ny) return false;
    const cx = (xs[i] + xs[i + 1]) / 2;
    const cy = (ys[j] + ys[j + 1]) / 2;
    return rects.some((r) => cx > r.x0 && cx < r.x1 && cy > r.y0 && cy < r.y1);
  };
  // aristas del borde, con el hueco a la derecha (sentido horario alrededor del hueco)
  const next = new Map<string, [number, number]>();
  const k = (p: [number, number]) => `${p[0]},${p[1]}`;
  let edges = 0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      if (!full(i, j)) continue;
      const a: [number, number] = [xs[i], ys[j]], b: [number, number] = [xs[i + 1], ys[j]], c: [number, number] = [xs[i + 1], ys[j + 1]], d: [number, number] = [xs[i], ys[j + 1]];
      if (!full(i, j - 1)) (next.set(k(b), a), edges++);
      if (!full(i + 1, j)) (next.set(k(c), b), edges++);
      if (!full(i, j + 1)) (next.set(k(d), c), edges++);
      if (!full(i - 1, j)) (next.set(k(a), d), edges++);
    }
  const first = next.keys().next().value;
  if (!first) return null;
  const loop: [number, number][] = [];
  let cur = next.get(first)!;
  loop.push(first.split(',').map(Number) as [number, number]);
  for (let g = 0; g < edges + 2 && k(cur) !== first; g++) {
    loop.push(cur);
    const nx2 = next.get(k(cur));
    if (!nx2) return null;
    cur = nx2;
  }
  if (loop.length !== edges) return null; // más de un contorno (anillo): no se arma así
  // sacar puntos alineados
  return loop.filter((p, i) => {
    const a = loop[(i + loop.length - 1) % loop.length];
    const b = loop[(i + 1) % loop.length];
    return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-6;
  });
}

/**
 * Separa los recortes: los que quedan enteros adentro de la tabla (grupos que se cruzan, unidos)
 * pasan a ser agujeros del contorno, con el mismo canto perfilado; los que llegan al borde se restan aparte.
 */
export function splitNotches(outline: [number, number][], notches: { c: [number, number]; s: [number, number] }[], margin: number): { holes: [number, number][][]; rest: { c: [number, number]; s: [number, number] }[] } {
  const rects = notches.map((n) => ({ x0: n.c[0] - n.s[0] / 2, y0: n.c[1] - n.s[1] / 2, x1: n.c[0] + n.s[0] / 2, y1: n.c[1] + n.s[1] / 2 }));
  const par = rects.map((_, i) => i);
  const find = (i: number): number => (par[i] === i ? i : (par[i] = find(par[i])));
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.x0 < b.x1 + 0.01 && b.x0 < a.x1 + 0.01 && a.y0 < b.y1 + 0.01 && b.y0 < a.y1 + 0.01) par[find(i)] = find(j);
    }
  let area = 0;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    area += a[0] * b[1] - b[0] * a[1];
  });
  const safe = offset(area < 0 ? [...outline].reverse() : outline, margin);
  const holes: [number, number][][] = [];
  const rest: { c: [number, number]; s: [number, number] }[] = [];
  const groups = new Map<number, number[]>();
  rects.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
  for (const ids of groups.values()) {
    const rs = ids.map((i) => rects[i]);
    const inside = rs.every((r) => ([[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]] as [number, number][]).every((p) => inPoly(p, safe)));
    const loop = inside ? rectUnionLoop(rs) : null;
    if (loop && loop.length >= 4) holes.push(loop);
    else rest.push(...ids.map((i) => notches[i]));
  }
  return { holes, rest };
}

/**
 * Tabla con forma y recortes, todos con el mismo canto: se restan los recortes del
 * contorno (en planta) y cada pedazo que queda se arma con su canto perfilado
 * (afuera y en los agujeros). Sin CSG. Grupos 0 = caras, 1 = canto.
 */
export function shapedNotchedGeometry(outline: [number, number][], notches: { c: [number, number]; s: [number, number] }[], T: number, top: EdgeProfile, bottom: EdgeProfile, grainX = true, cutEdge: EdgeProfile = { type: 'recto', size: 0 }): THREE.BufferGeometry {
  // ¿el tramo a-b está sobre el contorno original? si no, es borde de un recorte
  const onOutline = (p: [number, number]) => outline.some((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]) < 0.05;
  });
  const isCut = (a: [number, number], b: [number, number]) => !(onOutline(a) && onOutline(b) && onOutline([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]));
  const ring = (r: [number, number][]) => {
    const o = r.slice();
    const a = o[0], b = o[o.length - 1];
    if (a && b && Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) o.pop();
    return o;
  };
  let pieces: [number, number][][][];
  try {
    const rects = notches.map((n) => [[[n.c[0] - n.s[0] / 2, n.c[1] - n.s[1] / 2], [n.c[0] + n.s[0] / 2, n.c[1] - n.s[1] / 2], [n.c[0] + n.s[0] / 2, n.c[1] + n.s[1] / 2], [n.c[0] - n.s[0] / 2, n.c[1] + n.s[1] / 2]]] as [number, number][][]);
    const res = notches.length ? polygonClipping.difference([outline], ...rects) : [[outline]];
    pieces = res.map((pg) => pg.map((r) => ring(r as [number, number][])));
  } catch {
    pieces = [[outline]];
  }
  const parts: THREE.BufferGeometry[] = [];
  for (const pg of pieces) {
    const [outer, ...holes] = pg;
    if (!outer || outer.length < 3) continue;
    // pedazos angostos: el canto no puede ser más grande que lo que da el ancho
    let A = 0;
    let P = 0;
    for (const r of pg)
      r.forEach((a, i) => {
        const b = r[(i + 1) % r.length];
        P += Math.hypot(b[0] - a[0], b[1] - a[1]);
      });
    const area = (r: [number, number][]) => Math.abs(r.reduce((s, a, i) => s + a[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * a[1], 0)) / 2;
    A = area(outer) - holes.reduce((s, h) => s + area(h), 0);
    const lim = Math.max(0, (0.4 * 2 * A) / (P || 1));
    const clamp = (e: EdgeProfile): EdgeProfile => (e.size > lim ? { ...e, size: lim } : e);
    const fit = (tp: EdgeProfile, bt: EdgeProfile): [EdgeProfile, EdgeProfile] => {
      let t = clamp(tp);
      let b = clamp(bt);
      if (t.size + b.size > T - 0.5) {
        const f = (T - 0.5) / (t.size + b.size);
        t = { ...t, size: t.size * f };
        b = { ...b, size: b.size * f };
      }
      return [t, b];
    };
    const [t, b] = fit(top, bottom);
    const [ct, cb] = fit(cutEdge, cutEdge);
    parts.push(shapedBoardGeometry(outer, T, t, b, grainX, holes, { top: ct, bottom: cb, isCut }));
  }
  if (parts.length === 1) return parts[0];
  // unir conservando los dos grupos
  const acc = { f: { p: [] as number[], n: [] as number[], u: [] as number[] }, s: { p: [] as number[], n: [] as number[], u: [] as number[] } };
  for (const g of parts) {
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), uv = g.getAttribute('uv');
    for (const gr of g.groups) {
      const to = gr.materialIndex === 0 ? acc.f : acc.s;
      for (let i = gr.start; i < gr.start + gr.count; i++) {
        to.p.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        to.n.push(nor.getX(i), nor.getY(i), nor.getZ(i));
        to.u.push(uv.getX(i), uv.getY(i));
      }
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute([...acc.f.p, ...acc.s.p], 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute([...acc.f.n, ...acc.s.n], 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute([...acc.f.u, ...acc.s.u], 2));
  out.addGroup(0, acc.f.p.length / 3, 0);
  out.addGroup(acc.f.p.length / 3, acc.s.p.length / 3, 1);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}
