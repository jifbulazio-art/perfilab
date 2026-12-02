// Representación intermedia de dibujo técnico, independiente del formato de
// salida (SVG en pantalla, PDF, DXF). Coordenadas de vista en mm del modelo,
// eje Y hacia arriba.

export type P2 = [number, number];
export type Style = 'visible' | 'hidden' | 'thin' | 'center' | 'fill' | 'panel' | 'section' | 'hole' | 'thread' | 'label' | 'title' | 'highlight';

export type Prim =
  | { t: 'line'; a: P2; b: P2; s: Style }
  | { t: 'poly'; pts: P2[]; closed: boolean; s: Style }
  | { t: 'circle'; c: P2; r: number; s: Style }
  | { t: 'text'; p: P2; text: string; size: number; anchor?: 'start' | 'middle' | 'end'; s?: Style; paper?: boolean }
  /** cota alineada; `off` en mm de papel, positivo hacia la izquierda de a→b */
  | { t: 'dim'; a: P2; b: P2; off: number; text?: string }
  /** etiqueta con línea de referencia: punto del modelo + desplazamiento en papel */
  | { t: 'leader'; p: P2; dx: number; dy: number; text: string };

export interface View {
  title: string;
  prims: Prim[];
}

export interface Cell {
  view: View;
  x: number;
  y: number;
  w: number;
  h: number;
  /** escala fija 1:n (si se omite, se ajusta) */
  scale?: number;
  /** grupo de escala común (vistas que deben compartir escala) */
  scaleGroup?: string;
}

export interface Sheet {
  id: string;
  title: string;
  subtitle: string;
  cells: Cell[];
  /** primitivas en coordenadas de papel (mm, Y hacia abajo) */
  paper: Prim[];
}

export const PAPER = { w: 420, h: 297, margin: 10 };
export const STD_SCALES = [1, 2, 2.5, 5, 10, 15, 20, 25, 50, 100];

export function primBounds(prims: Prim[]): { min: P2; max: P2 } {
  const min: P2 = [Infinity, Infinity];
  const max: P2 = [-Infinity, -Infinity];
  const g = (p: P2) => {
    min[0] = Math.min(min[0], p[0]);
    min[1] = Math.min(min[1], p[1]);
    max[0] = Math.max(max[0], p[0]);
    max[1] = Math.max(max[1], p[1]);
  };
  for (const p of prims) {
    if (p.t === 'line') (g(p.a), g(p.b));
    else if (p.t === 'poly') p.pts.forEach(g);
    else if (p.t === 'circle') (g([p.c[0] - p.r, p.c[1] - p.r]), g([p.c[0] + p.r, p.c[1] + p.r]));
    else if (p.t === 'dim') (g(p.a), g(p.b));
    else if (p.t === 'leader') g(p.p);
    else if (p.t === 'text' && !p.paper) g(p.p);
  }
  if (!Number.isFinite(min[0])) return { min: [0, 0], max: [1, 1] };
  return { min, max };
}

/** Escala normalizada (1:n) más grande que entra en la celda dejando margen para cotas. */
export function fitScale(view: View, w: number, h: number, pad = 22): number {
  const b = primBounds(view.prims);
  const vw = Math.max(b.max[0] - b.min[0], 1);
  const vh = Math.max(b.max[1] - b.min[1], 1);
  const f = Math.min((w - 2 * pad) / vw, (h - 2 * pad - 6) / vh);
  return STD_SCALES.find((n) => 1 / n <= f) ?? 100;
}
