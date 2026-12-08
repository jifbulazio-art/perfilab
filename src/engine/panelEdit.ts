import type { ExtraPanel, Panel } from '../domain/types';
import { extraGlassGap } from './extraMembers';

// ============================================================================
// Tablas agregadas que dependen de los perfiles que las limitan (apoyadas o
// caladas sobre un vano): para moverlas o estirarlas a mano pasan a tener
// medidas propias, sin cambiar cómo se ven en ese momento.
// - apoyada → contorno propio (rectángulo) a la misma altura;
// - calada  → tabla "entre perfiles" (plano) con las mismas lengüetas.
// ============================================================================

const r1 = (v: number) => Math.round(v * 100) / 100;

/** ¿Hay que convertirla antes de editarla a mano? */
export function needsOwnGeometry(d: ExtraPanel) {
  return !d.plane && !(d.outline && d.outline.length >= 3);
}

/** Cambios para que la tabla tenga medidas propias. `parts`: sus partes en el modelo. */
export function ownGeometryPatch(d: ExtraPanel, parts: Panel[]): Partial<ExtraPanel> | null {
  if (!needsOwnGeometry(d) || !parts.length) return null;
  const glass = parts[0].look.core === 'vidrio' || parts[0].look.core === 'acrilico';
  const lo = [0, 1, 2].map((i) => Math.min(...parts.map((p) => p.min[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...parts.map((p) => p.min[i] + p.size[i])));
  if (d.mount === 'calada') {
    if (parts.length !== 1) return null;
    const p = parts[0];
    const tg: NonNullable<NonNullable<ExtraPanel['plane']>['tongues']> = {};
    let tongueAt: number | undefined;
    for (const s of p.inset?.strips ?? []) {
      tongueAt = s.min[2];
      if (s.min[0] < p.min[0] - 0.01) tg.u0 = r1(p.min[0] - s.min[0]);
      else if (s.min[0] + s.size[0] > p.min[0] + p.size[0] + 0.01) tg.u1 = r1(s.min[0] + s.size[0] - p.min[0] - p.size[0]);
      else if (s.min[1] < p.min[1] - 0.01) tg.v0 = r1(p.min[1] - s.min[1]);
      else if (s.min[1] + s.size[1] > p.min[1] + p.size[1] + 0.01) tg.v1 = r1(s.min[1] + s.size[1] - p.min[1] - p.size[1]);
    }
    const t = p.inset?.tongueThickness;
    return {
      hint: undefined,
      side: undefined,
      plane: { normal: 'z', u: [r1(lo[0]), r1(hi[0])], v: [r1(lo[1]), r1(hi[1])], n0: r1(lo[2]), tongues: tg, ...(t != null ? { tongueT: t, tongueMax: t } : {}), ...(tongueAt != null ? { tongueAt: r1(tongueAt) } : {}) },
    };
  }
  return {
    bounds: undefined,
    hint: undefined,
    side: undefined,
    mount: 'apoyada',
    a: '',
    z: lo[2] - (glass ? extraGlassGap(d) : 0),
    ...(glass ? { glass: d.glass ?? {} } : {}),
    outline: [
      [r1(lo[0]), r1(lo[1])],
      [r1(hi[0]), r1(lo[1])],
      [r1(hi[0]), r1(hi[1])],
      [r1(lo[0]), r1(hi[1])],
    ],
  };
}

/** Corre la tabla (ya con medidas propias) `d` mm sobre el eje k. */
export function movePanelPatch(def: ExtraPanel, k: 0 | 1 | 2, d: number, z0: number): Partial<ExtraPanel> {
  if (def.plane) {
    const P = def.plane;
    const ni = P.normal === 'x' ? 0 : P.normal === 'y' ? 1 : 2;
    if (k === ni) return { plane: { ...P, n0: r1(P.n0 + d), ...(P.tongueAt != null ? { tongueAt: r1(P.tongueAt + d) } : {}) } };
    const iu = P.normal === 'x' ? 1 : 0;
    const w = k === iu ? 'u' : 'v';
    return { plane: { ...P, [w]: [r1(P[w][0] + d), r1(P[w][1] + d)] } };
  }
  // (glass: marca que la altura ya es la del usuario, no la de un proyecto viejo)
  if (k === 2) return { a: '', z: r1(z0 + d), glass: def.glass ?? {}, restOn: undefined };
  return { outline: (def.outline ?? []).map((q) => (k === 0 ? [r1(q[0] + d), q[1]] : [q[0], r1(q[1] + d)]) as [number, number]) };
}
