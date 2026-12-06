import type { Catalog, ExtraMember, Member, Project, Vec3 } from '../domain/types';
import { axisIndex, memberBox, sectionExtents } from '../domain/geometry';
import type { Model } from './model';

// ============================================================================
// Cambiar el perfil de varias piezas a la vez sin que el mueble se desarme:
// - cada pieza conserva las caras que dan al exterior del mueble (si una pata
//   está en la esquina, su esquina exterior queda donde estaba);
// - las piezas que llegan con su extremo a una que cambió se alargan o acortan
//   hasta su nueva cara, así siguen unidas.
// Vale para piezas sueltas (después de "Comenzar"); en las agregadas relativas
// sólo cambia el perfil (se acomodan solas).
// ============================================================================

type Geo = { start: Vec3; length: number; profileId: string };

/** Rol de la pieza base → perfil de las opciones generales. */
export const ROLE_PROFILE: Record<string, 'legs' | 'rails' | 'cross' | 'lower'> = {
  pata: 'legs',
  'larguero-superior': 'rails',
  'travesano-superior': 'cross',
  'larguero-inferior': 'lower',
  'travesano-inferior': 'lower',
};

export function changeProfiles(project: Project, model: Model, keys: string[], profileId: string, cat: Catalog): Project {
  const prof = cat.profiles.find((p) => p.id === profileId);
  if (!prof) return project;
  const members = model.assembly.members;
  const defs = project.extraMembers ?? [];
  const defOf = (k: string) => defs.find((d) => `extra-${d.id}` === k);
  const sel = new Set(keys);
  const geo = new Map<string, Geo>();
  for (const m of members) geo.set(m.key, { start: [...m.start] as Vec3, length: m.length, profileId: m.profileId });

  // caja del mueble (sólo perfiles)
  const lo: Vec3 = [Infinity, Infinity, Infinity];
  const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const m of members) {
    const p = cat.profiles.find((x) => x.id === m.profileId);
    if (!p) continue;
    const b = memberBox(m, p);
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], b.min[k]);
      hi[k] = Math.max(hi[k], b.max[k]);
    }
  }

  // 1) sección nueva, conservando las caras exteriores
  for (const m of members) {
    if (!sel.has(m.key) || m.profileId === profileId) continue;
    const old = cat.profiles.find((x) => x.id === m.profileId);
    if (!old) continue;
    const eo = sectionExtents(m, old);
    const en = sectionExtents(m, prof);
    const g = geo.get(m.key)!;
    g.profileId = profileId;
    for (const ax of ['x', 'y', 'z'] as const) {
      if (ax === m.axis) continue;
      const k = axisIndex(ax);
      const a = m.start[k] - eo[ax] / 2;
      const b = m.start[k] + eo[ax] / 2;
      if (Math.abs(a - lo[k]) < 1) g.start[k] = a + en[ax] / 2;
      else if (Math.abs(b - hi[k]) < 1) g.start[k] = b - en[ax] / 2;
    }
  }

  // 2) los extremos apoyados sobre otra pieza llegan hasta su cara nueva
  const box = (k: string) => {
    const m = members.find((x) => x.key === k)!;
    const g = geo.get(k)!;
    const p = cat.profiles.find((x) => x.id === g.profileId)!;
    return memberBox({ ...m, start: g.start, length: g.length } as Member, p);
  };
  for (const j of model.assembly.joints) {
    const d = defOf(j.b);
    if (!d || d.kind !== 'fijo') continue;
    if (!geo.has(j.a) || !geo.has(j.b)) continue;
    const m = members.find((x) => x.key === j.b)!;
    const i = axisIndex(m.axis);
    const g = geo.get(j.b)!;
    const ba = box(j.a);
    if (j.bEnd === 1) {
      g.length = Math.max(5, ba.min[i] - g.start[i]);
    } else {
      const end = g.start[i] + g.length;
      g.start[i] = ba.max[i];
      g.length = Math.max(5, end - g.start[i]);
    }
  }

  // 3) se vuelcan a las definiciones
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const next: ExtraMember[] = defs.map((d) => {
    const k = `extra-${d.id}`;
    const g = geo.get(k);
    if (!g) return d;
    if (d.kind === 'fijo') {
      const m = members.find((x) => x.key === k)!;
      const moved = g.start.some((v, q) => Math.abs(v - m.start[q]) > 1e-6) || Math.abs(g.length - m.length) > 1e-6;
      if (!moved && g.profileId === d.profileId) return d;
      return { ...d, start: g.start.map(r) as Vec3, length: r(g.length), profileId: g.profileId };
    }
    return sel.has(k) ? { ...d, profileId } : d;
  });
  // piezas base (sin "Comenzar"): el perfil es el de su grupo en las opciones generales
  let params = project.params;
  for (const m of members) {
    if (!sel.has(m.key) || m.key.startsWith('extra-')) continue;
    const slot = ROLE_PROFILE[m.role];
    if (!slot) continue;
    params = { ...params, profiles: { ...((params.profiles as Record<string, string>) ?? {}), [slot]: profileId } };
  }
  return { ...project, extraMembers: next, params };
}
