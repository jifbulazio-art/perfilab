import type { Catalog, Member, Panel, Warning } from '../domain/types';
import { sectionExtents } from '../domain/geometry';
import { pointInPolygon } from './extraMembers';

// ============================================================================
// Tablas y perfiles que se cruzan: cualquier perfil que entra en el volumen de
// una tabla le hace un recorte (con 1 mm de holgura). Si un perfil la atraviesa
// de lado a lado, la tabla queda dividida en partes, cada una con su cuerpo.
// También detecta tablas superpuestas (error).
// ============================================================================

type RawMember = Omit<Member, 'id' | 'machining'>;
type Rng = [number, number];
type Notch = { min: [number, number]; max: [number, number] };

const CLEAR = 1;

function box(m: RawMember, cat: Catalog): [Rng, Rng, Rng] {
  const p = cat.profiles.find((x) => x.id === m.profileId);
  const e = p ? sectionExtents(m, p) : { x: 40, y: 40, z: 40 };
  const r = (i: 0 | 1 | 2): Rng => {
    const ax = (['x', 'y', 'z'] as const)[i];
    return ax === m.axis ? [m.start[i], m.start[i] + m.length] : [m.start[i] - e[ax] / 2, m.start[i] + e[ax] / 2];
  };
  return [r(0), r(1), r(2)];
}

const ov = (a: Rng, b: Rng) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);

/** Recortes que hacen los perfiles en el cuerpo de la tabla (coordenadas absolutas, recortados a la tabla). */
function memberNotches(pn: Panel, members: RawMember[], cat: Catalog): Notch[] {
  const bx: Rng = [pn.min[0], pn.min[0] + pn.size[0]];
  const by: Rng = [pn.min[1], pn.min[1] + pn.size[1]];
  const bz: Rng = [pn.min[2], pn.min[2] + pn.size[2]];
  const out: Notch[] = [];
  for (const m of members) {
    const [mx, my, mz] = box(m, cat);
    if (ov(mz, bz) <= 0.5 || ov(mx, bx) <= 0.5 || ov(my, by) <= 0.5) continue;
    const n: Notch = { min: [Math.max(bx[0], mx[0] - CLEAR), Math.max(by[0], my[0] - CLEAR)], max: [Math.min(bx[1], mx[1] + CLEAR), Math.min(by[1], my[1] + CLEAR)] };
    if (pn.outline && !touchesPolygon(n, pn.outline)) continue;
    out.push(n);
  }
  return out;
}

function touchesPolygon(n: Notch, poly: [number, number][]) {
  const pts: [number, number][] = [n.min, [n.max[0], n.min[1]], n.max, [n.min[0], n.max[1]], [(n.min[0] + n.max[0]) / 2, (n.min[1] + n.max[1]) / 2]];
  return pts.some((c) => pointInPolygon(c, poly)) || poly.some((p) => p[0] > n.min[0] && p[0] < n.max[0] && p[1] > n.min[1] && p[1] < n.max[1]);
}

const contains = (a: Notch, b: Notch) => a.min[0] <= b.min[0] + 0.01 && a.min[1] <= b.min[1] + 0.01 && a.max[0] >= b.max[0] - 0.01 && a.max[1] >= b.max[1] - 0.01;

/** Parte la tabla rectangular en los pedazos que quedan conectados después de los recortes. */
function splitRect(pn: Panel, notches: Notch[]): Panel[] {
  const x0 = pn.min[0], x1 = pn.min[0] + pn.size[0], y0 = pn.min[1], y1 = pn.min[1] + pn.size[1];
  const uniq = (a: number[]) => [...new Set(a.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
  const xs = uniq([x0, x1, ...notches.flatMap((n) => [n.min[0], n.max[0]])]).filter((v) => v >= x0 - 1e-6 && v <= x1 + 1e-6);
  const ys = uniq([y0, y1, ...notches.flatMap((n) => [n.min[1], n.max[1]])]).filter((v) => v >= y0 - 1e-6 && v <= y1 + 1e-6);
  const nx = xs.length - 1, ny = ys.length - 1;
  const full = (i: number, j: number) => {
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    return !notches.some((n) => cx > n.min[0] && cx < n.max[0] && cy > n.min[1] && cy < n.max[1]);
  };
  const comp: number[] = new Array(nx * ny).fill(-1);
  let nc = 0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      if (comp[j * nx + i] >= 0 || !full(i, j)) continue;
      const stack = [[i, j]];
      comp[j * nx + i] = nc;
      while (stack.length) {
        const [a, b] = stack.pop()!;
        for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const c = a + da, d = b + db;
          if (c < 0 || d < 0 || c >= nx || d >= ny || comp[d * nx + c] >= 0 || !full(c, d)) continue;
          comp[d * nx + c] = nc;
          stack.push([c, d]);
        }
      }
      nc++;
    }
  if (nc <= 1) return [{ ...pn, notches: notches.length ? notches : undefined }];
  const parts: Panel[] = [];
  for (let k = 0; k < nc; k++) {
    let ia = nx, ib = -1, ja = ny, jb = -1;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        if (comp[j * nx + i] === k) {
          ia = Math.min(ia, i);
          ib = Math.max(ib, i);
          ja = Math.min(ja, j);
          jb = Math.max(jb, j);
        }
    const holes: Notch[] = [];
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) if (comp[j * nx + i] !== k) holes.push({ min: [xs[i], ys[j]], max: [xs[i + 1], ys[j + 1]] });
    const min: Panel['min'] = [xs[ia], ys[ja], pn.min[2]];
    const size: Panel['size'] = [xs[ib + 1] - xs[ia], ys[jb + 1] - ys[ja], pn.size[2]];
    if (size[0] < 1 || size[1] < 1) continue;
    let inset = pn.inset;
    if (inset) {
      // lengüetas: sólo los tramos que bordean este pedazo
      const strips = inset.strips
        .map((st) => {
          const along = st.size[0] >= st.size[1] ? 0 : 1;
          const o = 1 - along;
          const a0 = Math.max(st.min[along], min[along]);
          const a1 = Math.min(st.min[along] + st.size[along], min[along] + size[along]);
          if (a1 - a0 < 1) return null;
          if (st.min[o] > min[o] + size[o] + 1 || st.min[o] + st.size[o] < min[o] - 1) return null;
          const m2 = [...st.min] as typeof st.min;
          const s2 = [...st.size] as typeof st.size;
          m2[along] = a0;
          s2[along] = a1 - a0;
          return { min: m2, size: s2, edge: st.edge };
        })
        .filter((x): x is NonNullable<typeof x> => !!x);
      inset = { ...inset, strips, cutSize: [size[0] + (inset.cutSize[0] - pn.size[0]), size[1] + (inset.cutSize[1] - pn.size[1])] };
    }
    parts.push({ ...pn, min, size, inset, notches: holes.length ? holes : undefined });
  }
  return parts.map((p, i) => ({ ...p, id: `${pn.id}.${i + 1}`, key: i === 0 ? pn.key : `${pn.key}~${i + 1}`, label: `${pn.label} · parte ${i + 1} de ${parts.length}` }));
}

export function cutPanelsByMembers(panels: Panel[], members: RawMember[], cat: Catalog, warnings: Warning[]): Panel[] {
  const out: Panel[] = [];
  for (const pn of panels) {
    // tablas paradas: no se recortan por los perfiles (van entre ellos o contra su cara)
    if (pn.normal) {
      out.push(pn);
      continue;
    }
    const own = pn.notches ?? [];
    const extra = memberNotches(pn, members, cat).filter((n) => !own.some((o) => contains(o, n)));
    const all = [...own.filter((o) => !extra.some((n) => contains(n, o))), ...extra];
    if (!extra.length) {
      out.push(pn);
      continue;
    }
    if (pn.outline) {
      out.push({ ...pn, notches: all });
      continue;
    }
    const parts = splitRect(pn, all);
    if (parts.length > 1) warnings.push({ severity: 'info', code: 'tabla-dividida', message: `${pn.id}: un perfil la atraviesa de lado a lado; queda en ${parts.length} partes (${parts.map((p) => p.id).join(', ')}).`, refs: parts.map((p) => p.key) });
    out.push(...parts);
  }
  return out;
}

/** Punto dentro del cuerpo de la tabla (sin recortes). */
function inside(pn: Panel, x: number, y: number) {
  if (x <= pn.min[0] || x >= pn.min[0] + pn.size[0] || y <= pn.min[1] || y >= pn.min[1] + pn.size[1]) return false;
  if (pn.outline && !pointInPolygon([x, y], pn.outline)) return false;
  return !(pn.notches ?? []).some((n) => x > n.min[0] && x < n.max[0] && y > n.min[1] && y < n.max[1]);
}

/** Tablas que ocupan el mismo lugar → error (no se decide cuál sobra). */
export function overlappingPanels(panels: Panel[], warnings: Warning[]) {
  for (let i = 0; i < panels.length; i++)
    for (let j = i + 1; j < panels.length; j++) {
      const a = panels[i];
      const b = panels[j];
      const oz = ov([a.min[2], a.min[2] + a.size[2]], [b.min[2], b.min[2] + b.size[2]]);
      const ox: Rng = [Math.max(a.min[0], b.min[0]) + 1, Math.min(a.min[0] + a.size[0], b.min[0] + b.size[0]) - 1];
      const oy: Rng = [Math.max(a.min[1], b.min[1]) + 1, Math.min(a.min[1] + a.size[1], b.min[1] + b.size[1]) - 1];
      if (oz <= 0.5 || ox[1] <= ox[0] || oy[1] <= oy[0]) continue;
      const N = 24;
      let hit = false;
      for (let u = 0; u <= N && !hit; u++)
        for (let v = 0; v <= N && !hit; v++) {
          const x = ox[0] + ((ox[1] - ox[0]) * u) / N;
          const y = oy[0] + ((oy[1] - oy[0]) * v) / N;
          if (inside(a, x, y) && inside(b, x, y)) hit = true;
        }
      if (hit)
        warnings.push({ severity: 'error', code: 'tablas-superpuestas', message: `${a.id} y ${b.id} están superpuestas (ocupan el mismo lugar). Probablemente sobra una: eliminala o ajustala.`, refs: [a.key, b.key] });
    }
}
