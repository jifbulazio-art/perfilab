import type { Severity, Vec3, Warning } from '../domain/types';
import type { Model } from './model';
import { memberCenter } from './assembly';

// ============================================================================
// Dónde está cada advertencia en el modelo: piezas a resaltar y puntos a marcar
// (centro de la unión o del tornillo involucrado).
// ============================================================================

export interface WarnSpot {
  members: string[]; // keys
  panels: string[]; // keys
  points: { p: Vec3; severity: Severity }[];
}

export function locateWarnings(model: Model, ws: Warning[]): WarnSpot {
  const a = model.assembly;
  const out: WarnSpot = { members: [], panels: [], points: [] };
  for (const w of ws) {
    let hasPoint = false;
    const jointRefs = w.refs.filter((r) => a.joints.some((j) => j.id === r));
    for (const r of w.refs) {
      const m = a.members.find((x) => x.id === r || x.key === r);
      if (m) {
        out.members.push(m.key);
        continue;
      }
      const j = a.joints.find((x) => x.id === r);
      if (j) {
        if (jointRefs.length === 1) out.members.push(j.a, j.b);
        const sc = a.screws.filter((s) => s.jointId === j.id);
        if (sc.length && jointRefs.length > 1) {
          // choque entre uniones: se marca cada tornillo
          for (const s of sc) out.points.push({ p: [(s.from[0] + s.to[0]) / 2, (s.from[1] + s.to[1]) / 2, (s.from[2] + s.to[2]) / 2], severity: w.severity });
        } else out.points.push({ p: j.point, severity: w.severity });
        hasPoint = true;
        continue;
      }
      const pn = a.panels.find((x) => x.id === r || x.key === r);
      if (pn) {
        out.panels.push(pn.key);
        out.points.push({ p: [pn.min[0] + pn.size[0] / 2, pn.min[1] + pn.size[1] / 2, pn.min[2] + pn.size[2]], severity: w.severity });
        hasPoint = true;
      }
    }
    if (!hasPoint) {
      for (const r of w.refs) {
        const m = a.members.find((x) => x.id === r || x.key === r);
        if (m) out.points.push({ p: memberCenter(m), severity: w.severity });
      }
    }
  }
  out.members = [...new Set(out.members)];
  out.panels = [...new Set(out.panels)];
  return out;
}

/** Centro y radio para acercar la cámara a una marca. */
export function spotFocus(model: Model, spot: WarnSpot): { center: Vec3; radius: number } | null {
  const pts: Vec3[] = [...spot.points.map((x) => x.p)];
  for (const k of spot.members) {
    const m = model.assembly.members.find((x) => x.key === k);
    if (m && !spot.points.length) pts.push(memberCenter(m));
  }
  if (!pts.length) return null;
  const c: Vec3 = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length) as Vec3;
  const r = Math.max(60, ...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
  return { center: c, radius: r };
}
