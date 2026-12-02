import type { Cell, P2, Prim, Sheet, Style } from './ir';
import { PAPER, fitScale, primBounds } from './ir';

const STY: Record<Style, string> = {
  visible: 'stroke="#111" stroke-width="0.35" fill="none"',
  hidden: 'stroke="#333" stroke-width="0.2" stroke-dasharray="2 1" fill="none"',
  thin: 'stroke="#555" stroke-width="0.12" fill="none"',
  center: 'stroke="#777" stroke-width="0.12" stroke-dasharray="5 1 1 1" fill="none"',
  fill: 'stroke="#111" stroke-width="0.3" fill="#ffffff" stroke-linejoin="round"',
  panel: 'stroke="#6b5a45" stroke-width="0.25" fill="#f4efe6" stroke-linejoin="round"',
  section: 'stroke="#111" stroke-width="0.22" fill="#d9dfe6" stroke-linejoin="round"',
  hole: 'stroke="#c0392b" stroke-width="0.3" fill="#ffffff"',
  thread: 'stroke="#c0392b" stroke-width="0.2" stroke-dasharray="1.2 0.8" fill="none"',
  label: 'fill="#111"',
  title: 'fill="#111" font-weight="bold"',
  highlight: 'stroke="#b35c00" stroke-width="0.4" fill="#ffe2b3"',
};
const DIM = '#1f5fbf';
const FONT = 'font-family="Helvetica, Arial, sans-serif"';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n = (v: number) => (Math.round(v * 1000) / 1000).toString();
export const fmtDim = (v: number) => (Math.round(v * 10) / 10).toLocaleString('es-AR', { maximumFractionDigits: 1, useGrouping: false });

export interface Placement {
  scale: number; // 1:n
  tx: (p: P2) => P2;
  cell: Cell;
}

/** Calcula escala y transformación de cada celda (escala común por grupo). */
export function placeCells(sheet: Sheet): Placement[] {
  const groupScale = new Map<string, number>();
  for (const c of sheet.cells) {
    if (c.scale || !c.scaleGroup) continue;
    const s = fitScale(c.view, c.w, c.h);
    groupScale.set(c.scaleGroup, Math.max(groupScale.get(c.scaleGroup) ?? 0, s));
  }
  return sheet.cells.map((c) => {
    const scale = c.scale ?? (c.scaleGroup ? groupScale.get(c.scaleGroup)! : fitScale(c.view, c.w, c.h));
    const b = primBounds(c.view.prims);
    const vc: P2 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2];
    const pc: P2 = [c.x + c.w / 2, c.y + c.h / 2 - 3];
    return { scale, cell: c, tx: (p: P2) => [pc[0] + (p[0] - vc[0]) / scale, pc[1] - (p[1] - vc[1]) / scale] };
  });
}

function dimSvg(a: P2, b: P2, A: P2, B: P2, off: number, text?: string): string {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  if (L < 1e-6) return '';
  const nP: P2 = [-dy / L, -dx / L]; // normal "izquierda" del modelo expresada en papel (Y invertida)
  const a2: P2 = [A[0] + nP[0] * off, A[1] + nP[1] * off];
  const b2: P2 = [B[0] + nP[0] * off, B[1] + nP[1] * off];
  const sg = Math.sign(off) || 1;
  const ext = (P: P2, Q: P2) => `<line x1="${n(P[0] + nP[0] * sg * 1)}" y1="${n(P[1] + nP[1] * sg * 1)}" x2="${n(Q[0] + nP[0] * sg * 1.5)}" y2="${n(Q[1] + nP[1] * sg * 1.5)}" stroke="${DIM}" stroke-width="0.12"/>`;
  const u: P2 = [(b2[0] - a2[0]) / Math.hypot(b2[0] - a2[0], b2[1] - a2[1]), (b2[1] - a2[1]) / Math.hypot(b2[0] - a2[0], b2[1] - a2[1])];
  const arrow = (P: P2, dir: number) => {
    const s = 2.2;
    const w = 0.7;
    const p1: P2 = [P[0] + u[0] * s * dir + nP[0] * w, P[1] + u[1] * s * dir + nP[1] * w];
    const p2: P2 = [P[0] + u[0] * s * dir - nP[0] * w, P[1] + u[1] * s * dir - nP[1] * w];
    return `<path d="M${n(P[0])},${n(P[1])} L${n(p1[0])},${n(p1[1])} L${n(p2[0])},${n(p2[1])} Z" fill="${DIM}" stroke="none"/>`;
  };
  let ang = (Math.atan2(b2[1] - a2[1], b2[0] - a2[0]) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang <= -90) ang += 180;
  const paperLen = Math.hypot(b2[0] - a2[0], b2[1] - a2[1]);
  const mid: P2 = [(a2[0] + b2[0]) / 2 + nP[0] * sg * 1.1, (a2[1] + b2[1]) / 2 + nP[1] * sg * 1.1];
  const label = text ?? fmtDim(L);
  const small = paperLen < 8;
  return [
    ext(A, a2),
    ext(B, b2),
    `<line x1="${n(a2[0])}" y1="${n(a2[1])}" x2="${n(b2[0])}" y2="${n(b2[1])}" stroke="${DIM}" stroke-width="0.15"/>`,
    small ? '' : arrow(a2, 1) + arrow(b2, -1),
    `<text x="${n(mid[0])}" y="${n(mid[1])}" ${FONT} font-size="${small ? 1.8 : 2.4}" fill="${DIM}" text-anchor="middle" dominant-baseline="${sg > 0 ? 'auto' : 'hanging'}" transform="rotate(${n(ang)} ${n(mid[0])} ${n(mid[1])})">${esc(label)}</text>`,
  ].join('');
}

function primSvg(p: Prim, tx: (p: P2) => P2, scale: number): string {
  switch (p.t) {
    case 'line': {
      const a = tx(p.a);
      const b = tx(p.b);
      return `<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" ${STY[p.s]}/>`;
    }
    case 'poly': {
      const pts = p.pts.map((q) => tx(q).map(n).join(',')).join(' ');
      return p.closed ? `<polygon points="${pts}" ${STY[p.s]}/>` : `<polyline points="${pts}" ${STY[p.s]}/>`;
    }
    case 'circle': {
      const c = tx(p.c);
      return `<circle cx="${n(c[0])}" cy="${n(c[1])}" r="${n(Math.max(p.r / scale, 0.15))}" ${STY[p.s]}/>`;
    }
    case 'text': {
      const q = p.paper ? p.p : tx(p.p);
      return `<text x="${n(q[0])}" y="${n(q[1])}" ${FONT} font-size="${p.size}" text-anchor="${p.anchor ?? 'start'}" ${STY[p.s ?? 'label']}>${esc(p.text)}</text>`;
    }
    case 'dim':
      return dimSvg(p.a, p.b, tx(p.a), tx(p.b), p.off, p.text);
    case 'leader': {
      const P = tx(p.p);
      const E: P2 = [P[0] + p.dx, P[1] + p.dy];
      return `<circle cx="${n(P[0])}" cy="${n(P[1])}" r="0.5" fill="#b35c00"/><line x1="${n(P[0])}" y1="${n(P[1])}" x2="${n(E[0])}" y2="${n(E[1])}" stroke="#b35c00" stroke-width="0.15"/><text x="${n(E[0] + 0.6)}" y="${n(E[1] - 0.4)}" ${FONT} font-size="2.2" fill="#b35c00" font-weight="bold">${esc(p.text)}</text>`;
    }
  }
}

export interface SheetMeta {
  project: string;
  index: number;
  total: number;
  date: string;
}

export function sheetToSvg(sheet: Sheet, meta: SheetMeta): string {
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${PAPER.w}mm" height="${PAPER.h}mm" viewBox="0 0 ${PAPER.w} ${PAPER.h}">`);
  out.push(`<rect x="0" y="0" width="${PAPER.w}" height="${PAPER.h}" fill="#ffffff"/>`);
  out.push(`<rect x="5" y="5" width="${PAPER.w - 10}" height="${PAPER.h - 10}" fill="none" stroke="#111" stroke-width="0.5"/>`);
  for (const pl of placeCells(sheet)) {
    const c = pl.cell;
    out.push(`<g>`);
    for (const p of c.view.prims) out.push(primSvg(p, pl.tx, pl.scale));
    out.push(`<text x="${n(c.x + c.w / 2)}" y="${n(c.y + c.h - 2)}" ${FONT} font-size="2.6" text-anchor="middle" fill="#111" font-weight="bold">${esc(c.view.title.toUpperCase())}  ·  ${scaleLabel(pl.scale)}</text>`);
    out.push(`</g>`);
  }
  for (const p of sheet.paper) out.push(primSvg(p, (q) => q, 1));
  // cajetín
  const bw = 190;
  const bh = 24;
  const bx = PAPER.w - 5 - bw;
  const by = PAPER.h - 5 - bh;
  out.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="#fff" stroke="#111" stroke-width="0.4"/>`);
  out.push(`<line x1="${bx}" y1="${by + 9}" x2="${bx + bw}" y2="${by + 9}" stroke="#111" stroke-width="0.2"/>`);
  out.push(`<line x1="${bx + 130}" y1="${by + 9}" x2="${bx + 130}" y2="${by + bh}" stroke="#111" stroke-width="0.2"/>`);
  out.push(`<text x="${bx + 3}" y="${by + 6.3}" ${FONT} font-size="4" font-weight="bold" fill="#111">${esc(meta.project)}</text>`);
  out.push(`<text x="${bx + 3}" y="${by + 14.5}" ${FONT} font-size="3.2" font-weight="bold" fill="#111">${esc(sheet.title)}</text>`);
  out.push(`<text x="${bx + 3}" y="${by + 20}" ${FONT} font-size="2.4" fill="#333">${esc(sheet.subtitle)}</text>`);
  out.push(`<text x="${bx + 133}" y="${by + 14}" ${FONT} font-size="2.4" fill="#333">Unidades: mm · ${esc(meta.date)}</text>`);
  out.push(`<text x="${bx + 133}" y="${by + 20}" ${FONT} font-size="2.6" font-weight="bold" fill="#111">Hoja ${meta.index}/${meta.total} · A3</text>`);
  out.push(`<text x="10" y="${PAPER.h - 7}" ${FONT} font-size="2" fill="#777">Generado por PerfiLab a partir del modelo paramétrico. Verificar medidas antes de fabricar.</text>`);
  out.push('</svg>');
  return out.join('\n');
}

export const scaleLabel = (s: number) => (s === 1 ? '1:1' : `1:${String(s).replace('.', ',')}`);
