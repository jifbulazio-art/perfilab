// Forma en planta de una tabla (círculo, esquinas redondeadas o con chaflán) y perfil del canto.
import type { CornerCut, EdgeProfile, ExtraPanel, Panel } from '../domain/types';

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Contorno de un círculo inscripto en la caja (centro, diámetro = lado menor). */
export function circleOutline(cx: number, cy: number, d: number, seg = 96): [number, number][] {
  const r = d / 2;
  return Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * Math.PI * 2;
    return [r1(cx + r * Math.cos(a)) , r1(cy + r * Math.sin(a))] as [number, number];
  });
}

/** Rectángulo con cada esquina viva, redondeada o en chaflán. Esquinas: [x0y0, x1y0, x1y1, x0y1]. */
export function cornerOutline(x0: number, y0: number, x1: number, y1: number, corners: CornerCut[]): [number, number][] {
  const w = x1 - x0;
  const h = y1 - y0;
  const max = Math.min(w, h) / 2 - 0.5;
  const C: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  // direcciones hacia las esquinas vecinas: (anterior, siguiente) en sentido antihorario
  const out: [number, number][] = [];
  C.forEach((p, i) => {
    const c = corners[i];
    const s = c && c.type !== 'recta' ? Math.max(0, Math.min(c.size, max)) : 0;
    if (s < 0.5) return void out.push(p);
    const prev = C[(i + 3) % 4];
    const next = C[(i + 1) % 4];
    const dp = [Math.sign(prev[0] - p[0]), Math.sign(prev[1] - p[1])];
    const dn = [Math.sign(next[0] - p[0]), Math.sign(next[1] - p[1])];
    const a: [number, number] = [p[0] + dp[0] * s, p[1] + dp[1] * s];
    const b: [number, number] = [p[0] + dn[0] * s, p[1] + dn[1] * s];
    if (c.type === 'chaflan') return void out.push(a, b);
    // arco de radio s con centro en p + (dp + dn)·s
    const cx = p[0] + (dp[0] + dn[0]) * s;
    const cy = p[1] + (dp[1] + dn[1]) * s;
    const a0 = Math.atan2(a[1] - cy, a[0] - cx);
    let a1 = Math.atan2(b[1] - cy, b[0] - cx);
    while (a1 < a0) a1 += Math.PI * 2;
    if (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
    const n = Math.max(4, Math.ceil(s / 6));
    for (let k = 0; k <= n; k++) {
      const t = a0 + ((a1 - a0) * k) / n;
      out.push([r1(cx + s * Math.cos(t)), r1(cy + s * Math.sin(t))]);
    }
  });
  return out;
}

const cornerTxt = (c: CornerCut) => (c.type === 'radio' ? `R${r1(c.size)}` : `chaflán ${r1(c.size)}`);
const edgeTxt = (e: EdgeProfile) => (e.type === 'recto' ? 'recta' : e.type === 'redondeado' ? `redondeada R${r1(e.size)}` : `chaflán ${r1(e.size)}×45°`);

/** ¿Admite forma en planta? (acostada, no calada) */
export const shapeAllowed = (d: Pick<ExtraPanel, 'mount' | 'plane'>) => d.mount !== 'calada' && (!d.plane || d.plane.normal === 'z');

/** Aplica la forma y el perfil del canto de la definición a la tabla ya resuelta. */
export function applyPanelShape(pn: Panel, d: ExtraPanel): Panel {
  let out = pn;
  const T = pn.normal === 'x' ? pn.size[0] : pn.normal === 'y' ? pn.size[1] : pn.size[2];
  if (d.edgeTop || d.edgeBottom) {
    const base: EdgeProfile = { type: (pn.edgeRadius ?? 0) > 0.05 ? 'redondeado' : 'recto', size: pn.edgeRadius ?? 0 };
    const lim = (e: EdgeProfile): EdgeProfile => ({ ...e, size: Math.max(0, Math.min(e.size, T * 0.9)) });
    let top = lim(d.edgeTop ?? base);
    let bottom = lim(d.edgeBottom ?? base);
    // entre las dos no pueden comerse todo el espesor
    const sum = (top.type === 'recto' ? 0 : top.size) + (bottom.type === 'recto' ? 0 : bottom.size);
    if (sum > T - 0.5) {
      const k = (T - 0.5) / sum;
      top = { ...top, size: top.size * k };
      bottom = { ...bottom, size: bottom.size * k };
    }
    const works = [...(pn.works ?? [])];
    if (top.type !== 'recto' && top.size > 0.05) works.push(`Arista de arriba ${edgeTxt(top)}`);
    if (bottom.type !== 'recto' && bottom.size > 0.05) works.push(`Arista de abajo ${edgeTxt(bottom)}`);
    out = { ...out, edgeProfile: { top, bottom }, works };
  }
  // la tabla tiene que ser un rectángulo acostado (las formas libres ya tienen su contorno)
  const rectOutline = !pn.outline || (pn.outline.length === 4 && pn.outline.every((q) => (Math.abs(q[0] - pn.min[0]) < 0.05 || Math.abs(q[0] - pn.min[0] - pn.size[0]) < 0.05) && (Math.abs(q[1] - pn.min[1]) < 0.05 || Math.abs(q[1] - pn.min[1] - pn.size[1]) < 0.05)));
  if (!shapeAllowed(d) || pn.normal || pn.inset || !rectOutline) return out;
  const [x0, y0] = pn.min;
  const x1 = x0 + pn.size[0];
  const y1 = y0 + pn.size[1];
  if (d.shape === 'circulo') {
    const dia = Math.min(pn.size[0], pn.size[1]);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    return { ...out, min: [cx - dia / 2, cy - dia / 2, pn.min[2]], size: [dia, dia, pn.size[2]], outline: circleOutline(cx, cy, dia), shapeNote: `circular Ø${r1(dia)}`, works: [...(out.works ?? []), `Corte circular Ø${r1(dia)} (router o sierra caladora)`] };
  }
  const cs = d.corners ?? [];
  if (cs.some((c) => c && c.type !== 'recta' && c.size >= 0.5)) {
    const names = ['frente izq.', 'frente der.', 'fondo der.', 'fondo izq.'];
    const parts = cs.map((c, i) => (c && c.type !== 'recta' && c.size >= 0.5 ? `${names[i]} ${cornerTxt(c)}` : '')).filter(Boolean);
    const same = cs.length === 4 && cs.every((c) => c && c.type === cs[0].type && Math.abs(c.size - cs[0].size) < 0.05);
    const note = same ? `esquinas ${cornerTxt(cs[0])}` : `esquinas: ${parts.join(', ')}`;
    return { ...out, outline: cornerOutline(x0, y0, x1, y1, cs), shapeNote: note, works: [...(out.works ?? []), `Esquinas ${same ? cornerTxt(cs[0]) : parts.join(', ')}`] };
  }
  return out;
}
