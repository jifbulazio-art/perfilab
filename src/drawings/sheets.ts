import type { Axis, Catalog, Member, Panel, Project, Vec3 } from '../domain/types';
import { AXES, axisIndex, memberBox, otherAxis, unit } from '../domain/geometry';
import { buildSection } from '../catalog/section';
import type { Model } from '../engine/model';
import { memberCenter } from '../engine/assembly';
import { aggregateHardware } from '../engine/bom';
import { TRIPLE_PLATE } from '../engine/corners';
import type { Cell, P2, Prim, Sheet, View } from './ir';
import { PAPER } from './ir';
import { boardSheets, drawerSheets } from './boardSheets';

// ============================================================================
// Generación de hojas de planos a partir del ensamble (fuente única).
// ============================================================================

interface ViewDir {
  name: string;
  N: Vec3; // hacia el observador
  U: Vec3;
  V: Vec3;
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function viewDir(name: string, n: Vec3): ViewDir {
  const N = norm(n);
  const up: Vec3 = Math.abs(N[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1];
  const U = norm(cross(up, N));
  const V = cross(N, U);
  return { name, N, U, V };
}

export const VIEWS = {
  frente: viewDir('Vista frontal', [0, -1, 0]),
  posterior: viewDir('Vista posterior', [0, 1, 0]),
  lateral: viewDir('Vista lateral izquierda', [-1, 0, 0]),
  superior: viewDir('Vista superior', [0, 0, 1]),
  iso: viewDir('Vista isométrica', [1, -1, 0.82]),
};

const proj = (v: ViewDir, p: Vec3): P2 => [dot(p, v.U), dot(p, v.V)];

function boxCorners(min: Vec3, max: Vec3): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push([x, y, z]);
  return out;
}

/** Caras visibles de una caja para una dirección de vista (polígonos proyectados). */
function boxFaces(v: ViewDir, min: Vec3, max: Vec3): P2[][] {
  const faces: P2[][] = [];
  for (let i = 0; i < 3; i++) {
    const s = v.N[i];
    if (Math.abs(s) < 1e-6) continue;
    const fixed = s > 0 ? max[i] : min[i];
    const a = (i + 1) % 3;
    const b = (i + 2) % 3;
    const pts: Vec3[] = [];
    for (const [ua, ub] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const p: Vec3 = [0, 0, 0];
      p[i] = fixed;
      p[a] = ua ? max[a] : min[a];
      p[b] = ub ? max[b] : min[b];
      pts.push(p);
    }
    faces.push(pts.map((p) => proj(v, p)));
  }
  return faces;
}

interface DrawOpts {
  labels?: boolean;
  explode?: number;
  panels?: boolean;
  highlight?: Set<string>;
}

/** Dibuja el ensamble en una dirección de vista (algoritmo del pintor). */
export function assemblyView(model: Model, cat: Catalog, v: ViewDir, opts: DrawOpts = {}): Prim[] {
  const asm = model.assembly;
  const prims: Prim[] = [];
  const bb = asm.bbox;
  const ctr: Vec3 = [(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, (bb.min[2] + bb.max[2]) / 2];
  const ex = opts.explode ?? 0;
  const offOf = (c: Vec3): Vec3 => [(c[0] - ctr[0]) * ex * 0.6, (c[1] - ctr[1]) * ex * 0.9, (c[2] - ctr[2]) * ex * 0.6];
  const isAxisView = v.N.filter((x) => Math.abs(x) > 0.999).length === 1;
  const pc = (pn: Panel): Vec3 => [pn.min[0] + pn.size[0] / 2, pn.min[1] + pn.size[1] / 2, pn.min[2] + pn.size[2] / 2];
  // explosionada: tablas del mueble suben; las piezas de cajón se separan entre sí y salen hacia adelante
  const panelOffset = (pn: Panel): Vec3 => {
    if (!ex) return [0, 0, 0];
    if (!pn.group) return pn.normal ? offOf(pc(pn)) : [0, 0, ex * 350];
    const parts = asm.panels.filter((q) => q.group === pn.group);
    const gmin = [0, 1, 2].map((i) => Math.min(...parts.map((q) => q.min[i])));
    const gmax = [0, 1, 2].map((i) => Math.max(...parts.map((q) => q.min[i] + q.size[i])));
    const gc = gmin.map((v, i) => (v + gmax[i]) / 2);
    const c = pc(pn);
    const go = offOf(gc as Vec3);
    const o: Vec3 = [go[0] + (c[0] - gc[0]) * ex * 0.9, go[1] - ex * 500 + (c[1] - gc[1]) * ex * 0.9, go[2] + (c[2] - gc[2]) * ex * 0.9];
    if (pn.key.endsWith('-frente') && pn.normal) {
      // el frente se separa del contrafrente, hacia afuera
      const i = pn.normal === 'x' ? 0 : 1;
      o[i] += Math.sign(c[i] - gc[i] || -1) * ex * 450;
    }
    return o;
  };

  type Item = { depth: number; draw: () => void };
  const items: Item[] = [];

  for (const m of asm.members) {
    const p = cat.profiles.find((x) => x.id === m.profileId)!;
    const o = offOf(memberCenter(m));
    const b0 = memberBox(m, p);
    const min: Vec3 = [b0.min[0] + o[0], b0.min[1] + o[1], b0.min[2] + o[2]];
    const max: Vec3 = [b0.max[0] + o[0], b0.max[1] + o[1], b0.max[2] + o[2]];
    const c: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const hl = opts.highlight?.has(m.id);
    items.push({
      depth: dot(c, v.N),
      draw: () => {
        const axisVec = unit(m.axis);
        const endOn = isAxisView && Math.abs(dot(axisVec, v.N)) > 0.999;
        if (endOn) {
          // sección real del perfil vista de punta
          const g = buildSection(p);
          const u = unit(m.widthAxis);
          let vv = unit(otherAxis(m.axis, m.widthAxis));
          if (dot(cross(u, vv), axisVec) < 0) vv = [-vv[0], -vv[1], -vv[2]];
          const base: Vec3 = [m.start[0] + o[0], m.start[1] + o[1], m.start[2] + o[2]];
          const tx = (q: P2): P2 => proj(v, [base[0] + q[0] * u[0] + q[1] * vv[0], base[1] + q[0] * u[1] + q[1] * vv[1], base[2] + q[0] * u[2] + q[1] * vv[2]]);
          prims.push({ t: 'poly', pts: g.outer.map(tx), closed: true, s: hl ? 'highlight' : 'section' });
          for (const bo of g.bores) prims.push({ t: 'circle', c: tx(bo.c), r: bo.r, s: 'thin' });
        } else {
          const faces = isAxisView ? boxFaces(v, min, max).slice(0, 1) : boxFaces(v, min, max);
          for (const f of faces) prims.push({ t: 'poly', pts: f, closed: true, s: hl ? 'highlight' : 'fill' });
          if (isAxisView) {
            // líneas de ranura sobre la cara visible
            const nAxis = AXES[v.N.findIndex((x) => Math.abs(x) > 0.999)];
            const tAxis = otherAxis(m.axis, nAxis);
            const ext = tAxis === m.widthAxis ? p.width : p.height;
            const nSlots = Math.max(1, Math.round(ext / p.module));
            const ti = axisIndex(tAxis);
            for (let k = 0; k < nSlots; k++) {
              const cc = min[ti] + p.module / 2 + k * p.module;
              for (const sg of [-1, 1]) {
                const a: Vec3 = [...min];
                const b: Vec3 = [...max];
                a[ti] = b[ti] = cc + (sg * p.slot.opening) / 2;
                prims.push({ t: 'line', a: proj(v, a), b: proj(v, b), s: 'thin' });
              }
            }
          }
        }
      },
    });
  }

  // cubos de unión (caja del tamaño del perfil) y tapas de escuadra triple en las esquinas
  for (const cn of asm.corners ?? []) {
    if (cn.mode !== 'bloque' && cn.mode !== 'triple') continue;
    const o = offOf(cn.center);
    const h = cn.module / 2;
    let min: Vec3 = [cn.center[0] - h + o[0], cn.center[1] - h + o[1], cn.center[2] - h + o[2]];
    let max: Vec3 = [cn.center[0] + h + o[0], cn.center[1] + h + o[1], cn.center[2] + h + o[2]];
    if (cn.mode === 'triple') {
      // sólo la tapa sobre la punta del parado (los brazos van dentro de las ranuras)
      const t = Math.max(2, cn.module * TRIPLE_PLATE);
      const z0 = cn.center[2] - cn.dirs[2] * h + o[2];
      const z1 = z0 - cn.dirs[2] * t;
      min = [min[0], min[1], Math.min(z0, z1)];
      max = [max[0], max[1], Math.max(z0, z1)];
    }
    const c: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    items.push({
      depth: dot(c, v.N),
      draw: () => {
        const faces = isAxisView ? boxFaces(v, min, max).slice(0, 1) : boxFaces(v, min, max);
        for (const f of faces) prims.push({ t: 'poly', pts: f, closed: true, s: 'fill' });
      },
    });
  }

  if (opts.panels !== false) {
    for (const pn of asm.panels) {
      const o = panelOffset(pn);
      const min: Vec3 = [pn.min[0] + o[0], pn.min[1] + o[1], pn.min[2] + o[2]];
      const max: Vec3 = [pn.min[0] + pn.size[0] + o[0], pn.min[1] + pn.size[1] + o[1], pn.min[2] + pn.size[2] + o[2]];
      const c: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
      items.push({
        depth: v.N[2] > 0.999 ? -1e9 : dot(c, v.N),
        draw: () => {
          if (v.N[2] > 0.999) {
            // vista superior: tabla como contorno (permite ver la estructura)
            const cs = boxCorners(min, max).map((q) => proj(v, q));
            const xs = cs.map((q) => q[0]);
            const ys = cs.map((q) => q[1]);
            prims.push({ t: 'poly', pts: [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], [Math.min(...xs), Math.max(...ys)]], closed: true, s: 'hidden' });
          } else {
            const faces = isAxisView ? boxFaces(v, min, max).slice(0, 1) : boxFaces(v, min, max);
            for (const f of faces) prims.push({ t: 'poly', pts: f, closed: true, s: 'panel' });
          }
        },
      });
    }
  }
  items.sort((a, b) => a.depth - b.depth);
  for (const it of items) it.draw();

  if (opts.labels) {
    for (const m of asm.members) {
      const o = offOf(memberCenter(m));
      const c = memberCenter(m);
      const pp = proj(v, [c[0] + o[0], c[1] + o[1], c[2] + o[2]]);
      prims.push({ t: 'leader', p: pp, dx: 8, dy: -8, text: m.id });
    }
    if (ex) {
      for (const pn of asm.panels) {
        const o = panelOffset(pn);
        const c = pc(pn);
        prims.push({ t: 'leader', p: proj(v, [c[0] + o[0], c[1] + o[1], c[2] + o[2]]), dx: -8, dy: -6, text: pn.id });
      }
    }
  }
  return prims;
}

function levelsDims(values: number[], at: number, vertical: boolean, off: number): Prim[] {
  const vs = [...new Set(values.map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b);
  const out: Prim[] = [];
  for (let i = 0; i < vs.length - 1; i++) {
    if (vs[i + 1] - vs[i] < 0.5) continue;
    out.push(vertical ? { t: 'dim', a: [at, vs[i]], b: [at, vs[i + 1]], off } : { t: 'dim', a: [vs[i], at], b: [vs[i + 1], at], off });
  }
  return out;
}

function generalSheet(model: Model, cat: Catalog): Sheet {
  const asm = model.assembly;
  const { min, max } = asm.bbox;
  const legs = asm.members.filter((m) => m.role === 'pata');
  const panel: Panel | undefined = asm.panels[0];

  // ------------------------------------------------------------ frontal
  const front: View = { title: VIEWS.frente.name, prims: assemblyView(model, cat, VIEWS.frente) };
  front.prims.push({ t: 'dim', a: [min[0], min[2]], b: [max[0], min[2]], off: -10 });
  const zLevels = [min[2], max[2], ...legs.flatMap((l) => [l.start[2], l.start[2] + l.length])];
  if (panel) zLevels.push(panel.min[2]);
  front.prims.push(...levelsDims(zLevels, min[0], true, 12));
  front.prims.push({ t: 'dim', a: [max[0], min[2]], b: [max[0], max[2]], off: -12 });
  const legXs = [...new Set(legs.map((l) => Math.round(l.start[0] * 10) / 10))];
  if (legXs.length > 1) front.prims.push(...levelsDims([min[0], ...legXs, max[0]], max[2], false, -10).map((d) => ({ ...d, off: 8 })));

  // ------------------------------------------------------------ lateral
  const side: View = { title: VIEWS.lateral.name, prims: assemblyView(model, cat, VIEWS.lateral) };
  // en vista lateral izquierda U = -Y
  side.prims.push({ t: 'dim', a: [-max[1], min[2]], b: [-min[1], min[2]], off: -10 });
  const lowZ = asm.members.filter((m) => m.role === 'larguero-inferior' || m.role === 'travesano-inferior').flatMap((m) => {
    const p = cat.profiles.find((x) => x.id === m.profileId)!;
    const b = memberBox(m, p);
    return [b.min[2], b.max[2]];
  });
  if (lowZ.length) side.prims.push(...levelsDims([min[2], ...lowZ], -min[1], true, -12));

  // ------------------------------------------------------------ superior
  const top: View = { title: VIEWS.superior.name, prims: assemblyView(model, cat, VIEWS.superior) };
  top.prims.push({ t: 'dim', a: [min[0], max[1]], b: [max[0], max[1]], off: 10 });
  top.prims.push({ t: 'dim', a: [max[0], min[1]], b: [max[0], max[1]], off: -10 });
  const crossXs = asm.members.filter((m) => m.role === 'travesano-superior').map((m) => m.start[0]);
  if (crossXs.length) top.prims.push(...levelsDims([min[0], ...crossXs, max[0]], min[1], false, -10));

  // ------------------------------------------------------------ posterior
  const back: View = { title: VIEWS.posterior.name, prims: assemblyView(model, cat, VIEWS.posterior) };
  const lowRear = asm.members.filter((m) => m.role === 'larguero-inferior');
  for (const m of lowRear) {
    const p = cat.profiles.find((x) => x.id === m.profileId)!;
    const b = memberBox(m, p);
    back.prims.push({ t: 'dim', a: [-b.max[0], b.min[2]], b: [-b.min[0], b.min[2]], off: 6 });
    back.prims.push({ t: 'dim', a: [-b.min[0], min[2]], b: [-b.min[0], b.min[2]], off: -6 });
  }

  const iso: View = { title: VIEWS.iso.name, prims: assemblyView(model, cat, VIEWS.iso, { labels: true }) };

  const cw = (PAPER.w - 2 * PAPER.margin) / 3;
  const ch = (PAPER.h - 2 * PAPER.margin - 32) / 2;
  const m0 = PAPER.margin;
  const cells: Cell[] = [
    { view: front, x: m0, y: m0, w: cw, h: ch, scaleGroup: 'orto' },
    { view: side, x: m0 + cw, y: m0, w: cw, h: ch, scaleGroup: 'orto' },
    { view: back, x: m0 + 2 * cw, y: m0, w: cw, h: ch, scaleGroup: 'orto' },
    { view: top, x: m0, y: m0 + ch, w: cw, h: ch, scaleGroup: 'orto' },
    { view: iso, x: m0 + cw, y: m0 + ch, w: cw, h: ch },
  ];
  const paper: Prim[] = [];
  const nx = m0 + 2 * cw + 4;
  let ny = m0 + ch + 6;
  paper.push({ t: 'text', p: [nx, ny], text: 'NOTAS', size: 3, s: 'title', paper: true });
  const notes = [
    `Dimensiones generales: ${Math.round(max[0] - min[0])} × ${Math.round(max[1] - min[1])} × ${Math.round(max[2] - min[2])} mm`,
    `Piezas de perfil: ${model.cutList.pieces} · total ${model.cutList.totalMeters.toFixed(2)} m`,
    `Uniones: ${asm.joints.length} · mecanizados: ${model.cutList.holes} perf. + ${model.cutList.threads} roscas`,
    ...asm.notes.slice(0, 3),
  ];
  for (const n of notes) {
    ny += 5;
    for (const line of wrap(n, 62)) {
      paper.push({ t: 'text', p: [nx, ny], text: line, size: 2.4, paper: true });
      ny += 3.6;
    }
  }
  return { id: 'general', title: 'Planos generales', subtitle: 'Vistas y dimensiones generales', cells, paper };
}

function wrap(s: string, n: number): string[] {
  const words = s.split(' ');
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > n) {
      out.push(cur.trim());
      cur = w;
    } else cur += ' ' + w;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// ------------------------------------------------------------ piezas
function pieceViews(m: Member, cat: Catalog): View[] {
  const p = cat.profiles.find((x) => x.id === m.profileId)!;
  const perp = AXES.filter((a) => a !== m.axis);
  const views: View[] = [];
  for (const [nAxis, vAxis] of [
    [perp[0], perp[1]],
    [perp[1], perp[0]],
  ] as [Axis, Axis][]) {
    const H = vAxis === m.widthAxis ? p.width : p.height;
    const L = m.length;
    const prims: Prim[] = [];
    prims.push({ t: 'poly', pts: [[0, -H / 2], [L, -H / 2], [L, H / 2], [0, H / 2]], closed: true, s: 'fill' });
    // ranuras de la cara visible
    const nSlots = Math.max(1, Math.round(H / p.module));
    for (let k = 0; k < nSlots; k++) {
      const c = -H / 2 + p.module / 2 + k * p.module;
      for (const sg of [-1, 1]) prims.push({ t: 'line', a: [0, c + (sg * p.slot.opening) / 2], b: [L, c + (sg * p.slot.opening) / 2], s: 'thin' });
    }
    prims.push({ t: 'line', a: [-6, 0], b: [L + 6, 0], s: 'center' });
    const positions: number[] = [0, L];
    for (const h of m.machining) {
      if (h.kind === 'roscado-extremo') {
        const x0 = h.position === 0 ? 0 : L;
        const d = typeof h.depth === 'number' ? h.depth : 10;
        const x1 = h.position === 0 ? d : L - d;
        prims.push({ t: 'line', a: [x0, -h.diameter / 2], b: [x1, -h.diameter / 2], s: 'thread' });
        prims.push({ t: 'line', a: [x0, h.diameter / 2], b: [x1, h.diameter / 2], s: 'thread' });
        prims.push({ t: 'line', a: [x1, -h.diameter / 2], b: [x1, h.diameter / 2], s: 'thread' });
        continue;
      }
      positions.push(h.position);
      if (h.axis === nAxis) {
        prims.push({ t: 'circle', c: [h.position, h.offset], r: h.diameter / 2, s: 'hole' });
        prims.push({ t: 'line', a: [h.position - h.diameter, h.offset], b: [h.position + h.diameter, h.offset], s: 'center' });
        prims.push({ t: 'line', a: [h.position, h.offset - h.diameter], b: [h.position, h.offset + h.diameter], s: 'center' });
      } else if (h.axis === vAxis) {
        prims.push({ t: 'line', a: [h.position - h.diameter / 2, -H / 2], b: [h.position - h.diameter / 2, H / 2], s: 'hidden' });
        prims.push({ t: 'line', a: [h.position + h.diameter / 2, -H / 2], b: [h.position + h.diameter / 2, H / 2], s: 'hidden' });
      }
    }
    prims.push({ t: 'dim', a: [0, H / 2], b: [L, H / 2], off: 14 });
    const ps = [...new Set(positions.map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b);
    if (ps.length > 2) for (let i = 0; i < ps.length - 1; i++) prims.push({ t: 'dim', a: [ps[i], -H / 2], b: [ps[i + 1], -H / 2], off: -8 });
    prims.push({ t: 'text', p: [-4, 0], text: 'A', size: 3, anchor: 'end', s: 'title' });
    prims.push({ t: 'text', p: [L + 4, 0], text: 'B', size: 3, anchor: 'start', s: 'title' });
    views.push({ title: `Vista según ${nAxis.toUpperCase()} (cara ${nAxis}${nAxis === m.widthAxis ? ' – ancho' : ''})`, prims });
  }
  return views;
}

function sectionView(m: Member, cat: Catalog): View {
  const p = cat.profiles.find((x) => x.id === m.profileId)!;
  const g = buildSection(p);
  const prims: Prim[] = [{ t: 'poly', pts: g.outer, closed: true, s: 'section' }];
  for (const b of g.bores) prims.push({ t: 'circle', c: b.c, r: b.r, s: 'thin' });
  prims.push({ t: 'dim', a: [-p.width / 2, -p.height / 2], b: [p.width / 2, -p.height / 2], off: -6 });
  prims.push({ t: 'dim', a: [p.width / 2, -p.height / 2], b: [p.width / 2, p.height / 2], off: -6 });
  return { title: `Sección ${p.nominal}`, prims };
}

function pieceSheets(model: Model, cat: Catalog): Sheet[] {
  const sheets: Sheet[] = [];
  const per = 2;
  const items = model.cutList.items;
  for (let s = 0; s < items.length; s += per) {
    const chunk = items.slice(s, s + per);
    const cells: Cell[] = [];
    const paper: Prim[] = [];
    const bandH = (PAPER.h - 2 * PAPER.margin - 32) / per;
    chunk.forEach((it, k) => {
      const m = model.assembly.members.find((x) => x.id === it.memberIds[0])!;
      const y0 = PAPER.margin + k * bandH;
      const [v1, v2] = pieceViews(m, cat);
      const ew = 250;
      cells.push({ view: v1, x: PAPER.margin, y: y0 + 8, w: ew, h: bandH / 2 - 2, scaleGroup: `p${k}` });
      cells.push({ view: v2, x: PAPER.margin, y: y0 + 8 + bandH / 2 - 2, w: ew, h: bandH / 2 - 4, scaleGroup: `p${k}` });
      cells.push({ view: sectionView(m, cat), x: PAPER.margin + ew, y: y0 + 8, w: 50, h: 72, scale: 1 });
      const tx = PAPER.margin + ew + 52;
      paper.push({ t: 'text', p: [PAPER.margin, y0 + 5], text: `MARCA ${it.mark} — ${it.qty} × ${it.nominal} L = ${it.length.toLocaleString('es-AR')} mm — piezas ${it.memberIds.join(', ')}`, size: 3.4, s: 'title', paper: true });
      paper.push({ t: 'line', a: [PAPER.margin, y0 + 6.5], b: [PAPER.w - PAPER.margin, y0 + 6.5], s: 'thin' });
      let ty = y0 + 13;
      const row = (t: string, size = 2.3, st?: 'title') => {
        for (const ln of wrap(t, 46)) {
          paper.push({ t: 'text', p: [tx, ty], text: ln, size, s: st, paper: true });
          ty += size + 1.3;
        }
      };
      row(`Perfil: ${it.profileName}`, 2.4, 'title');
      row(`Orientación: eje ${m.axis.toUpperCase()}, ancho según ${m.widthAxis.toUpperCase()}`);
      row(`Extremo A: ${endText(m, 0)}`);
      row(`Extremo B: ${endText(m, 1)}`);
      ty += 1.5;
      row('MECANIZADOS (posición desde extremo A)', 2.4, 'title');
      if (!m.machining.length) row('— sin mecanizados —');
      m.machining.forEach((h, i) => {
        const kind = h.kind === 'roscado-extremo' ? `Rosca ${h.thread} prof. ${h.depth} en extremo ${h.face}` : `${h.kind === 'perforacion-pasante' ? 'Perf. pasante' : h.kind} Ø${h.diameter} eje ${h.axis?.toUpperCase()} @ ${h.position.toFixed(1)} mm${Math.abs(h.offset) > 0.05 ? ` (desp. ${h.offset.toFixed(1)})` : ''}`;
        row(`${i + 1}. ${kind} · ${h.jointId || 'nivelador'}`);
      });
    });
    sheets.push({ id: `piezas-${s / per + 1}`, title: 'Planos de piezas', subtitle: chunk.map((c) => `Marca ${c.mark}`).join(' · '), cells, paper });
  }
  return sheets;
}

function endText(m: Member, i: 0 | 1): string {
  const e = m.ends[i];
  const k = { libre: 'visible (corte recto)', tope: 'a tope contra otra pieza', nivelador: 'pata niveladora', tapon: 'tapón plástico (pie)', oculto: 'oculto bajo la tabla' }[e.kind];
  return `${k}${e.cap ? ' + tapa terminal' : ''}`;
}

// ------------------------------------------------------------ ensamblaje
function assemblySheet(model: Model, cat: Catalog, project: Project): Sheet {
  const exploded: View = { title: 'Vista explosionada', prims: assemblyView(model, cat, VIEWS.iso, { labels: true, explode: 0.55 }) };
  const cells: Cell[] = [{ view: exploded, x: PAPER.margin, y: PAPER.margin, w: 250, h: PAPER.h - 2 * PAPER.margin - 32 }];
  const paper: Prim[] = [];
  const tx = PAPER.margin + 255;
  let ty = PAPER.margin + 6;
  const row = (t: string, size = 2.3, st?: 'title') => {
    for (const ln of wrap(t, 64)) {
      paper.push({ t: 'text', p: [tx, ty], text: ln, size, s: st, paper: true });
      ty += size + 1.2;
    }
  };
  row('SECUENCIA DE ENSAMBLAJE', 3, 'title');
  ty += 1;
  const asm = model.assembly;
  const byGroup = (g: string) => asm.joints.filter((j) => j.group === g).map((j) => j.id);
  const steps: string[] = [];
  steps.push(`Verificar cortes y marcar piezas (${asm.members.map((m) => m.id).join(', ')}).`);
  if (model.cutList.holes || model.cutList.threads) steps.push(`Ejecutar mecanizados: ${model.cutList.holes} perforaciones y ${model.cutList.threads} roscados según planos de piezas.`);
  if (asm.members.some((m) => m.ends.some((e) => e.kind === 'nivelador'))) steps.push('Roscar las patas niveladoras en el extremo inferior de las patas.');
  if (asm.members.some((m) => m.ends.some((e) => e.kind === 'tapon'))) steps.push('Encastrar los tapones plásticos en el extremo inferior de las patas.');
  const isA = (project.params.assembly ?? 'A') !== 'B';
  const tc = byGroup('travesano-larguero');
  const pl = byGroup('pata-larguero');
  const tp = byGroup('travesano-pata');
  const rp = byGroup('refuerzo-pata');
  if (isA) {
    if (tc.length) steps.push(`Armar el bastidor superior apoyado boca abajo: travesaños contra largueros (${tc.join(', ')}). Introducir escuadras internas antes de ajustar.`);
    if (pl.length) steps.push(`Fijar las patas bajo los largueros con tornillo axial vertical (${pl.join(', ')}).`);
  } else {
    if (pl.length || tp.length) steps.push(`Unir largueros y travesaños laterales a las patas (${[...pl, ...tp].join(', ')}).`);
    if (tc.length) steps.push(`Colocar travesaños intermedios entre largueros (${tc.join(', ')}).`);
  }
  if (rp.length) steps.push(`Montar refuerzos inferiores (${rp.join(', ')}). Colocar tuercas en ranuras antes de cerrar marcos.`);
  steps.push('Escuadrar el conjunto (medir diagonales) y ajustar todas las uniones.');
  if (asm.panels.some((p) => p.inset)) {
    const caladas = asm.panels.filter((p) => p.inset);
    const t = caladas[0].inset!;
    steps.splice(Math.max(1, steps.length - 2), 0, `Calar las tablas (${caladas.map((p) => p.id).join(', ')}): lengüeta perimetral de ${t.tongueThickness.toFixed(1)} × ${t.tongueDepth.toFixed(1)} mm continua en todo el perímetro. Insertarlas en las ranuras ANTES de cerrar el último lado del bastidor superior.`);
  } else if (asm.panels.length) steps.push('Apoyar la tabla, centrar voladizos y fijar desde abajo.');
  const dg = [...new Set(asm.panels.map((p) => p.group).filter(Boolean))];
  if (dg.length) steps.push(`Armar ${dg.length === 1 ? 'el cajón' : `los ${dg.length} cajones`} (ver hoja «Cajones»): caja con cola y tornillos, fondo en la ranura, rieles al cajón y al mueble, y por último el frente regulado desde adentro.`);
  steps.forEach((s, i) => row(`${i + 1}. ${s}`));
  ty += 3;
  row('HERRAJES', 3, 'title');
  ty += 1;
  const hw = aggregateHardware(asm, cat);
  for (const [id, e] of hw) {
    const c = cat.components.find((x) => x.id === id);
    if (c) row(`${c.unit === 'm' ? e.qty.toFixed(2) + ' m' : e.qty + ' u'} · ${c.name}`);
  }
  ty += 3;
  row('UNIONES', 3, 'title');
  ty += 1;
  for (const j of asm.joints) {
    const a = asm.members.find((m) => m.key === j.a)?.id;
    const b = asm.members.find((m) => m.key === j.b)?.id;
    row(`${j.id}: ${b} → ${a} · ${j.spec.method === 'tornillo-axial' ? 'tornillo axial' : 'escuadras'}${j.spec.bracketType !== 'ninguna' && j.spec.bracketCount ? ` + ${j.spec.bracketCount} escuadra(s) ${j.spec.bracketType}` : ''}`, 2.1);
    if (ty > PAPER.h - 45) {
      row('…');
      break;
    }
  }
  return { id: 'ensamblaje', title: 'Plano de ensamblaje', subtitle: 'Vista explosionada, secuencia y herrajes', cells, paper };
}

export function buildSheets(model: Model, cat: Catalog, project: Project): Sheet[] {
  if (!model.assembly.members.length && !model.assembly.panels.length) return [];
  return [generalSheet(model, cat), assemblySheet(model, cat, project), ...boardSheets(model, cat), ...drawerSheets(model, cat), ...pieceSheets(model, cat)];
}
