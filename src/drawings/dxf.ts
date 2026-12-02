import type { P2, Prim, Sheet } from './ir';
import { primBounds } from './ir';
import { fmtDim } from './svg';

// ============================================================================
// Exportación DXF (R12 ASCII) a ESCALA REAL 1:1 en mm. Cada vista se ubica
// una a continuación de la otra con su título. Capas: CONTORNO, OCULTAS,
// EJES, COTAS, TEXTOS, MECANIZADOS.
// ============================================================================

const LAYER: Record<string, string> = {
  visible: 'CONTORNO',
  fill: 'CONTORNO',
  section: 'CONTORNO',
  panel: 'TABLA',
  highlight: 'CONTORNO',
  hidden: 'OCULTAS',
  thin: 'RANURAS',
  center: 'EJES',
  hole: 'MECANIZADOS',
  thread: 'MECANIZADOS',
  label: 'TEXTOS',
  title: 'TEXTOS',
};

class Dxf {
  out: string[] = [];
  g(code: number, v: string | number) {
    this.out.push(String(code), typeof v === 'number' ? (Math.round(v * 10000) / 10000).toString() : v);
  }
  line(a: P2, b: P2, layer: string) {
    this.g(0, 'LINE');
    this.g(8, layer);
    this.g(10, a[0]);
    this.g(20, a[1]);
    this.g(30, 0);
    this.g(11, b[0]);
    this.g(21, b[1]);
    this.g(31, 0);
  }
  circle(c: P2, r: number, layer: string) {
    this.g(0, 'CIRCLE');
    this.g(8, layer);
    this.g(10, c[0]);
    this.g(20, c[1]);
    this.g(30, 0);
    this.g(40, r);
  }
  text(p: P2, h: number, s: string, layer: string, rot = 0, align: 'start' | 'middle' | 'end' = 'start') {
    this.g(0, 'TEXT');
    this.g(8, layer);
    this.g(10, p[0]);
    this.g(20, p[1]);
    this.g(30, 0);
    this.g(40, h);
    this.g(1, s.normalize('NFD').replace(/[̀-ͯ]/g, ''));
    if (rot) this.g(50, rot);
    if (align !== 'start') {
      this.g(72, align === 'middle' ? 1 : 2);
      this.g(11, p[0]);
      this.g(21, p[1]);
      this.g(31, 0);
    }
  }
}

function emit(d: Dxf, prims: Prim[], o: P2, k: number) {
  const T = (p: P2): P2 => [p[0] + o[0], p[1] + o[1]];
  for (const p of prims) {
    if (p.t === 'line') d.line(T(p.a), T(p.b), LAYER[p.s] ?? '0');
    else if (p.t === 'poly') {
      for (let i = 0; i < p.pts.length - (p.closed ? 0 : 1); i++) d.line(T(p.pts[i]), T(p.pts[(i + 1) % p.pts.length]), LAYER[p.s] ?? '0');
    } else if (p.t === 'circle') d.circle(T(p.c), p.r, LAYER[p.s] ?? '0');
    else if (p.t === 'text' && !p.paper) d.text(T(p.p), p.size * k, p.text, 'TEXTOS', 0, p.anchor);
    else if (p.t === 'leader') {
      const e: P2 = [p.p[0] + p.dx * k, p.p[1] - p.dy * k];
      d.line(T(p.p), T(e), 'TEXTOS');
      d.text(T(e), 2.5 * k, p.text, 'TEXTOS');
    } else if (p.t === 'dim') {
      const dx = p.b[0] - p.a[0];
      const dy = p.b[1] - p.a[1];
      const L = Math.hypot(dx, dy);
      if (L < 1e-6) continue;
      const nn: P2 = [-dy / L, dx / L];
      const off = p.off * k;
      const a2: P2 = [p.a[0] + nn[0] * off, p.a[1] + nn[1] * off];
      const b2: P2 = [p.b[0] + nn[0] * off, p.b[1] + nn[1] * off];
      d.line(T(p.a), T(a2), 'COTAS');
      d.line(T(p.b), T(b2), 'COTAS');
      d.line(T(a2), T(b2), 'COTAS');
      let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (ang > 90) ang -= 180;
      if (ang <= -90) ang += 180;
      const sg = Math.sign(p.off) || 1;
      const mid: P2 = [(a2[0] + b2[0]) / 2 + nn[0] * sg * 1.2 * k, (a2[1] + b2[1]) / 2 + nn[1] * sg * 1.2 * k];
      d.text(T(mid), 2.5 * k, p.text ?? fmtDim(L), 'COTAS', ang, 'middle');
    }
  }
}

export function sheetsToDxf(sheets: Sheet[]): string {
  const d = new Dxf();
  d.g(0, 'SECTION');
  d.g(2, 'HEADER');
  d.g(9, '$INSUNITS');
  d.g(70, 4);
  d.g(0, 'ENDSEC');
  d.g(0, 'SECTION');
  d.g(2, 'ENTITIES');
  let y = 0;
  for (const sh of sheets) {
    let x = 0;
    let rowH = 0;
    d.text([0, y + 40], 30, `${sh.title} - ${sh.subtitle}`, 'TEXTOS');
    for (const c of sh.cells) {
      const b = primBounds(c.view.prims);
      const w = b.max[0] - b.min[0];
      const h = b.max[1] - b.min[1];
      const k = Math.max(1, Math.max(w, h) / 120); // factor de tamaño de texto/cotas
      const o: P2 = [x - b.min[0] + 30 * k, y - b.max[1] - 30 * k];
      emit(d, c.view.prims, o, k);
      d.text([x + 30 * k, y - h - 55 * k], 5 * k, c.view.title, 'TEXTOS');
      x += w + 120 * k;
      rowH = Math.max(rowH, h + 120 * k);
    }
    y -= rowH + 150;
  }
  d.g(0, 'ENDSEC');
  d.g(0, 'EOF');
  return d.out.join('\n');
}
