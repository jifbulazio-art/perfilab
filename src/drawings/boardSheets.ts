import type { Catalog, Panel } from '../domain/types';
import { drawerInterior } from '../engine/drawers';
import { panelFace, panelThickness, planeAxes } from '../domain/geometry';
import type { Model } from '../engine/model';
import type { Cell, Prim, Sheet, View } from './ir';
import { PAPER } from './ir';
import { assemblyView, VIEWS } from './sheets';

// ============================================================================
// Planos de tablas (despiece de maderas / vidrios) y resumen de cajones.
// ============================================================================

const r1 = (v: number) => Math.round(v * 10) / 10;
const fmt = (v: number) => r1(v).toLocaleString('es-AR');

export interface BoardRow {
  mark: string;
  qty: number;
  ids: string[];
  label: string;
  cut: [number, number];
  t: number;
  materialId: string;
  material: string;
  group: string;
  works: string[];
  pn: Panel;
}

const isGlass = (id: string) => /^vidrio|^espejo|acrilico/.test(id);

function boardWorks(pn: Panel): string[] {
  const w = [...(pn.works ?? [])];
  if (pn.inset) w.push(`Calado perimetral: lengüeta ${r1(pn.inset.tongueThickness)} × ${r1(pn.inset.tongueDepth)} mm (rebaje ${r1(pn.inset.rebateTop)} arriba / ${r1(pn.inset.rebateBottom)} abajo), continua en todo el perímetro`);
  if (pn.notches?.length) w.push(`${pn.notches.length} recorte(s) para que pasen perfiles`);
  if (pn.outline && !pn.shapeNote) w.push(`Forma libre de ${pn.outline.length} lados (medida = rectángulo que la contiene)`);
  if (pn.edgeRadius && !pn.edgeProfile) w.push(`Redondeo de aristas R${r1(pn.edgeRadius)}`);
  const lk = pn.look;
  if (lk?.edge?.type === 'tapacanto-madera') w.push(`Tapacanto ${lk.edge.species}`);
  else if (lk?.edge?.type === 'tapacanto-melamina') w.push('Tapacanto melamínico');
  return w;
}

/** Tablas iguales (medida, espesor, material, trabajos y conjunto) agrupadas con una marca. */
export function boardRows(model: Model, cat: Catalog): BoardRow[] {
  const map = new Map<string, BoardRow>();
  for (const pn of model.assembly.panels) {
    const f = pn.inset ? pn.inset.cutSize : pn.cut ?? panelFace(pn);
    const cut: [number, number] = [r1(Math.max(...f)), r1(Math.min(...f))];
    const t = r1(panelThickness(pn));
    const works = boardWorks(pn);
    const group = pn.group ?? '';
    const sig = [cut.join('x'), t, pn.materialId, group, works.join('|'), pn.outline ? pn.key : ''].join('§');
    const e = map.get(sig);
    if (e) {
      e.qty++;
      e.ids.push(pn.id);
      e.label = e.label.replace(/ (izquierd|derech)[oa]$/, '');
      continue;
    }
    const label = group && pn.label.startsWith(group) ? pn.label.slice(group.length).replace(/^[\s:·–-]+/, '') : pn.label;
    map.set(sig, { mark: '', qty: 1, ids: [pn.id], label, cut, t, materialId: pn.materialId, material: cat.surfaces.find((s) => s.id === pn.materialId)?.name ?? pn.materialId, group, works, pn });
  }
  const rows = [...map.values()].sort((a, b) => (a.group ? 1 : 0) - (b.group ? 1 : 0) || a.group.localeCompare(b.group) || a.material.localeCompare(b.material) || b.t - a.t || b.cut[0] * b.cut[1] - a.cut[0] * a.cut[1]);
  rows.forEach((r, i) => (r.mark = `T${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ''}`));
  return rows;
}

/** Placa comercial típica según el material (mm). */
function sheetSize(materialId: string): [number, number] | null {
  if (isGlass(materialId)) return null;
  if (/multilaminado|fenolico/.test(materialId)) return [2440, 1220];
  if (/pino|paraiso|macizo|eucalipto|guatambu/.test(materialId)) return null;
  return [2600, 1830];
}

/** Estimación de placas con un acomodo simple por franjas (corte 4 mm, borde 10 mm). */
export function estimateSheets(pieces: [number, number][], size: [number, number]): number {
  const kerf = 4;
  const W = size[0] - 20;
  const H = size[1] - 20;
  const ps = pieces.map(([a, b]) => [Math.max(a, b), Math.min(a, b)] as [number, number]).filter(([a, b]) => (a <= W && b <= H) || (a <= H && b <= W)).sort((p, q) => q[1] - p[1] || q[0] - p[0]);
  const sheets: { y: number; shelves: { h: number; x: number }[] }[] = [];
  for (const [a, b] of ps) {
    let placed = false;
    for (const s of sheets) {
      for (const sh of s.shelves) {
        if (b <= sh.h && sh.x + a <= W) {
          sh.x += a + kerf;
          placed = true;
          break;
        }
      }
      if (placed) break;
      if (s.y + b <= H) {
        s.shelves.push({ h: b, x: a + kerf });
        s.y += b + kerf;
        placed = true;
        break;
      }
    }
    if (!placed) sheets.push({ y: b + kerf, shelves: [{ h: b, x: a + kerf }] });
  }
  return sheets.length;
}

function boardView(r: BoardRow): View {
  const pn = r.pn;
  const [L, W] = r.cut;
  const prims: Prim[] = [];
  if (pn.outline && !pn.normal) {
    const xs = pn.outline.map((p) => p[0]);
    const ys = pn.outline.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const rot = Math.max(...xs) - x0 < Math.max(...ys) - y0;
    const pts = pn.outline.map(([x, y]) => (rot ? [y - y0, x - x0] : [x - x0, y - y0]) as [number, number]);
    prims.push({ t: 'poly', pts, closed: true, s: 'panel' });
    prims.push({ t: 'poly', pts: [[0, 0], [L, 0], [L, W], [0, W]], closed: true, s: 'thin' });
  } else prims.push({ t: 'poly', pts: [[0, 0], [L, 0], [L, W], [0, W]], closed: true, s: 'panel' });
  // calado: línea del hombro de la lengüeta
  if (pn.inset) {
    const face = panelFace(pn);
    const d = Math.max(0, (Math.max(...pn.inset.cutSize) - Math.max(...face)) / 2);
    const e = Math.max(0, (Math.min(...pn.inset.cutSize) - Math.min(...face)) / 2);
    if (d > 0.5 || e > 0.5) prims.push({ t: 'poly', pts: [[d, e], [L - d, e], [L - d, W - e], [d, W - e]], closed: true, s: 'hidden' });
  }
  // ranura del fondo (cajones)
  if ((pn.works ?? []).some((w) => /^Ranura/.test(w)) && pn.group) {
    const m = (pn.works ?? []).join(' ').match(/a (\d+(?:[.,]\d+)?) mm del canto/);
    const off = m ? parseFloat(m[1].replace(',', '.')) : 10;
    prims.push({ t: 'line', a: [0, off], b: [L, off], s: 'hidden' });
    prims.push({ t: 'line', a: [0, off + 4], b: [L, off + 4], s: 'hidden' });
  }
  // recortes para perfiles (sólo tablas acostadas)
  if (pn.notches?.length && !pn.normal) {
    const [ia, ib] = planeAxes('z');
    const rot = pn.size[ia] < pn.size[ib];
    for (const n of pn.notches) {
      const a = [n.min[0] - pn.min[0], n.min[1] - pn.min[1], n.max[0] - pn.min[0], n.max[1] - pn.min[1]];
      const [x0, y0, x1, y1] = rot ? [a[1], a[0], a[3], a[2]] : a;
      prims.push({ t: 'poly', pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], closed: true, s: 'visible' });
    }
  }
  prims.push({ t: 'dim', a: [0, 0], b: [L, 0], off: -7 });
  prims.push({ t: 'dim', a: [L, 0], b: [L, W], off: -7 });
  return { title: `${r.mark} · ${r.qty} u · e = ${fmt(r.t)} mm`, prims };
}

export function boardSheets(model: Model, cat: Catalog): Sheet[] {
  const rows = boardRows(model, cat);
  if (!rows.length) return [];
  const out: Sheet[] = [];
  const m0 = PAPER.margin;

  // ---------------------------------------------------------- listado
  const cols = [
    { h: 'Marca', w: 14 },
    { h: 'Cant.', w: 11 },
    { h: 'Pieza', w: 52 },
    { h: 'Corte (largo × ancho)', w: 38 },
    { h: 'Esp.', w: 12 },
    { h: 'Material', w: 70 },
    { h: 'Trabajos / notas', w: 0 },
  ];
  const tableW = PAPER.w - 2 * m0;
  cols[cols.length - 1].w = tableW - cols.slice(0, -1).reduce((s, c) => s + c.w, 0);
  const worksChars = Math.floor(cols[cols.length - 1].w / 1.15);
  const bottom = PAPER.h - m0 - 34;
  let page: Prim[] = [];
  let y = 0;
  let pageNo = 0;
  const header = () => {
    page = [];
    y = m0 + 6;
    page.push({ t: 'text', p: [m0, y], text: pageNo === 0 ? 'DESPIECE DE TABLAS' : 'DESPIECE DE TABLAS (cont.)', size: 3.4, s: 'title', paper: true });
    y += 6;
    let x = m0;
    for (const c of cols) {
      page.push({ t: 'text', p: [x + 1, y], text: c.h, size: 2.3, s: 'title', paper: true });
      x += c.w;
    }
    y += 1.5;
    page.push({ t: 'line', a: [m0, y], b: [m0 + tableW, y], s: 'visible' });
    y += 3.6;
  };
  const flush = () => {
    out.push({ id: `tablas-lista-${pageNo + 1}`, title: 'Despiece de tablas', subtitle: 'Cantidades, medidas de corte, espesores y trabajos', cells: [], paper: page });
    pageNo++;
  };
  const wrapT = (s: string, n: number) => {
    const words = s.split(' ');
    const res: string[] = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > n) {
        if (cur.trim()) res.push(cur.trim());
        cur = w;
      } else cur += ' ' + w;
    }
    if (cur.trim()) res.push(cur.trim());
    return res;
  };
  header();
  let lastGroup: string | null = null;
  for (const r of rows) {
    const workLines = r.works.flatMap((w) => wrapT(w, worksChars));
    const pieceLines = wrapT(`${r.label} (${r.ids.join(', ')})`, 30);
    const matLines = wrapT(r.material, 42);
    const nLines = Math.max(1, workLines.length, pieceLines.length, matLines.length);
    const need = nLines * 3 + 2 + (r.group !== lastGroup ? 6 : 0);
    if (y + need > bottom) {
      flush();
      header();
      lastGroup = null;
    }
    if (r.group !== lastGroup) {
      page.push({ t: 'text', p: [m0, y + 1], text: r.group ? r.group.toUpperCase() : 'MUEBLE', size: 2.6, s: 'title', paper: true });
      y += 5;
      lastGroup = r.group;
    }
    const cells: (string[])[] = [[r.mark], [String(r.qty)], pieceLines, [`${fmt(r.cut[0])} × ${fmt(r.cut[1])}`], [fmt(r.t)], matLines, workLines.length ? workLines : ['—']];
    let x = m0;
    cells.forEach((lines, ci) => {
      lines.forEach((ln, li) => page.push({ t: 'text', p: [x + 1, y + li * 3], text: ln, size: 2.2, s: ci === 0 ? 'title' : undefined, paper: true }));
      x += cols[ci].w;
    });
    y += nLines * 3 + 0.4;
    page.push({ t: 'line', a: [m0, y - 1.8], b: [m0 + tableW, y - 1.8], s: 'thin' });
    y += 1.2;
  }

  // resumen por material / espesor
  const byMat = new Map<string, { mat: string; id: string; t: number; n: number; area: number; pieces: [number, number][] }>();
  for (const r of rows) {
    const k = `${r.materialId}§${r.t}`;
    const e = byMat.get(k) ?? { mat: r.material, id: r.materialId, t: r.t, n: 0, area: 0, pieces: [] };
    e.n += r.qty;
    e.area += (r.qty * r.cut[0] * r.cut[1]) / 1e6;
    for (let i = 0; i < r.qty; i++) e.pieces.push(r.cut);
    byMat.set(k, e);
  }
  const sumLines: string[] = [];
  for (const e of byMat.values()) {
    const sz = sheetSize(e.id);
    const plates = sz ? estimateSheets(e.pieces, sz) : 0;
    sumLines.push(`${e.mat} · ${fmt(e.t)} mm → ${e.n} pieza(s), ${e.area.toFixed(2)} m²${sz ? ` · aprox. ${plates} placa(s) de ${sz[0]} × ${sz[1]}` : isGlass(e.id) ? ' · se pide cortado a medida' : ''}`);
  }
  const total = rows.reduce((s, r) => s + r.qty, 0);
  if (y + (sumLines.length + 2) * 3.4 + 4 > bottom) {
    flush();
    header();
  }
  y += 3;
  page.push({ t: 'text', p: [m0, y], text: `RESUMEN — ${total} tabla(s), ${rows.length} medida(s) distinta(s)`, size: 2.8, s: 'title', paper: true });
  y += 4.5;
  for (const s of sumLines) {
    page.push({ t: 'text', p: [m0, y], text: s, size: 2.3, paper: true });
    y += 3.4;
  }
  page.push({ t: 'text', p: [m0, y + 1], text: 'Las placas son una estimación (acomodo simple con 4 mm de corte); el corte real lo optimiza el proveedor. Medidas en mm.', size: 2, paper: true });
  flush();

  // ---------------------------------------------------------- dibujos
  const per = 6;
  const cw = (PAPER.w - 2 * m0) / 3;
  const ch = (PAPER.h - 2 * m0 - 32) / 2;
  for (let s = 0; s < rows.length; s += per) {
    const chunk = rows.slice(s, s + per);
    const cells: Cell[] = [];
    const paper: Prim[] = [];
    chunk.forEach((r, k) => {
      const cx = m0 + (k % 3) * cw;
      const cy = m0 + Math.floor(k / 3) * ch;
      cells.push({ view: boardView(r), x: cx, y: cy, w: cw, h: ch - 16 });
      let ty = cy + ch - 13;
      const lines = [`${r.group ? r.group + ' — ' : ''}${r.label}`, `${r.material}`, ...r.works].flatMap((w) => wrapT(w, 74)).slice(0, 4);
      for (const ln of lines) {
        paper.push({ t: 'text', p: [cx + 3, ty], text: ln, size: 2, paper: true });
        ty += 2.9;
      }
    });
    out.push({ id: `tablas-${s / per + 1}`, title: 'Planos de tablas', subtitle: chunk.map((r) => r.mark).join(' · '), cells, paper });
  }
  return out;
}

// ------------------------------------------------------------ cajones
export function drawerSheets(model: Model, cat: Catalog): Sheet[] {
  const asm = model.assembly;
  const groups = [...new Set(asm.panels.map((p) => p.group).filter((g): g is string => !!g))];
  if (!groups.length) return [];
  const rows = boardRows(model, cat);
  const m0 = PAPER.margin;
  const paper: Prim[] = [];
  const colW = (PAPER.w - 2 * m0) * 0.42;
  const cells: Cell[] = [];
  const vw = PAPER.w - 2 * m0 - colW - 4;
  const vh = (PAPER.h - 2 * m0 - 32) / Math.min(groups.length, 3);
  groups.slice(0, 3).forEach((g, k) => {
    const pns = asm.panels.filter((p) => p.group === g);
    const min = [0, 1, 2].map((i) => Math.min(...pns.map((q) => q.min[i]))) as [number, number, number];
    const max = [0, 1, 2].map((i) => Math.max(...pns.map((q) => q.min[i] + q.size[i]))) as [number, number, number];
    const sub = { ...model, assembly: { ...asm, members: [], joints: [], panels: pns, bbox: { min, max } } } as unknown as Model;
    cells.push({ view: { title: `${g} — explosionada`, prims: assemblyView(sub, cat, VIEWS.iso, { labels: true, explode: 0.6 }) }, x: m0 + colW + 4, y: m0 + k * vh, w: vw, h: vh });
  });
  let col = 0;
  let y = m0 + 6;
  const bottom = PAPER.h - m0 - 34;
  const sheets: Sheet[] = [];
  const push = (text: string, size = 2.3, st?: 'title') => {
    const n = Math.floor(colW / (size * 0.5));
    if (text.length > n) {
      const lead = text.match(/^\s*/)![0];
      let cur = '';
      for (const w of text.trim().split(' ')) {
        if ((cur + ' ' + w).length > n - lead.length - 2) {
          push(lead + cur.trim(), size, st);
          cur = '  ' + w;
        } else cur += ' ' + w;
      }
      if (cur.trim()) push(lead + cur.trimEnd(), size, st);
      return;
    }
    if (y > bottom) {
      if (col === 0) {
        col = 1;
        y = m0 + 6;
      } else {
        sheets.push({ id: `cajones-${sheets.length + 1}`, title: 'Cajones', subtitle: 'Piezas, rieles y tornillos por cajón', cells: sheets.length ? [] : cells, paper: paper.splice(0) });
        col = 0;
        y = m0 + 6;
      }
    }
    paper.push({ t: 'text', p: [m0 + col * colW, y], text, size, s: st, paper: true });
    y += size + 1.3;
  };
  for (const g of groups) {
    const parts = rows.filter((r) => r.group === g);
    const slides = (asm.slides ?? []).filter((s) => s.drawer === g);
    push(g.toUpperCase(), 3, 'title');
    const front = parts.find((r) => /frente/i.test(r.label));
    if (front) push(`Frente ${fmt(front.cut[0])} × ${fmt(front.cut[1])} mm`, 2.3);
    const gp = asm.panels.filter((p) => p.group === g);
    const fr = gp.find((p) => p.key.endsWith('-frente'));
    const ins = drawerInterior(gp, fr?.normal === 'x' ? 'x-' : 'y-');
    if (ins) push(`Espacio útil adentro: ${fmt(ins.w)} ancho × ${fmt(ins.d)} profundo × ${fmt(ins.h)} alto mm`, 2.3, 'title');
    push('Maderas', 2.5, 'title');
    for (const r of parts) push(`  ${r.mark} · ${r.qty} × ${r.label} (${r.ids.join(', ')}): ${fmt(r.cut[0])} × ${fmt(r.cut[1])} × ${fmt(r.t)} mm — ${r.material}`, 2.1);
    push('Herrajes', 2.5, 'title');
    if (slides.length) push(`  Rieles: largo ${slides[0].length} mm`, 2.1);
    for (const h of asm.hardware.filter((h) => h.reason.startsWith(`${g}:`))) {
      const c = cat.components.find((x) => x.id === h.itemId);
      push(`  ${h.qty} ${c?.unit === 'm' ? 'm' : 'u'} · ${c?.name ?? h.itemId} — ${h.reason.slice(g.length + 1).trim()}`, 2.1);
    }
    y += 3;
  }
  push('Armado: costados con cola + 2 tornillos por esquina; el fondo entra en la ranura antes de cerrar la trasera; el frente se atornilla desde adentro al contrafrente; rieles a 3 tornillos por lado.', 2.1);
  sheets.push({ id: `cajones-${sheets.length + 1}`, title: 'Cajones', subtitle: 'Piezas, rieles y tornillos por cajón', cells: sheets.length ? [] : cells, paper });
  return sheets;
}
