import type { Assembly, Catalog, Joint, Member, Project, Vec3 } from '../domain/types';
import { axisIndex, memberBox } from '../domain/geometry';
import { getTypology } from '../typologies/registry';
import { ROLE_ORDER } from '../typologies/rectFrame';
import { checkInterference, resolveJoints } from './joints';
import { resolveFreeScrews } from './freeScrews';
import { applyExtraMembers } from './extraMembers';
import type { JointSpec } from '../domain/types';

/**
 * Construye el ensamble completo (fuente única de verdad) a partir del
 * proyecto y del catálogo: genera la geometría de la tipología, aplica
 * overrides, asigna identificadores y resuelve uniones.
 */
export function buildAssembly(project: Project, catalog: Catalog): Assembly {
  const typ = getTypology(project.typologyId);
  if (!typ.generate) {
    return { typologyId: typ.id, members: [], joints: [], panels: [], hardware: [], screws: [], brackets: [], warnings: [{ severity: 'info', code: 'tipologia-pendiente', message: `La tipología "${typ.name}" está pendiente de implementación.`, refs: [] }], bbox: { min: [0, 0, 0], max: [0, 0, 0] }, notes: [] };
  }
  const removed = new Set(project.removed);
  let gen = typ.generate(project.params, catalog, { removed });
  // perfiles agregados que van de larguero a larguero a la altura del bastidor: dividen la tabla calada
  if (gen.panels.some((pn) => pn.inset) && project.extraMembers?.length) {
    const probe = gen.members.filter((m) => !removed.has(m.key));
    const probeJoints = [...gen.joints];
    applyExtraMembers(project.extraMembers, probe, probeJoints, catalog, { method: 'tornillo-axial', bracketType: 'ninguna', bracketCount: 0 }, []);
    const zTop = gen.panels[0].min[2] + gen.panels[0].size[2];
    const dividers = probe
      .filter((m) => m.key.startsWith('extra-') && m.axis === 'y' && m.start[2] > gen.panels[0].min[2] - 25 && m.start[2] < zTop + 25)
      .map((m) => m.start[0]);
    if (dividers.length) gen = typ.generate(project.params, catalog, { removed, dividers });
  }

  // ---------------------------------------------- piezas (orden estable → IDs)
  const raw = gen.members.filter((m) => !removed.has(m.key));
  const genJoints = [...gen.joints];
  const extraSpec: JointSpec = ((project.params.joints as Record<string, JointSpec> | undefined)?.lowerLeg) ?? { method: 'tornillo-axial', bracketType: 'interna', bracketCount: 1 };
  applyExtraMembers(project.extraMembers ?? [], raw, genJoints, catalog, extraSpec, gen.warnings);
  raw.sort((a, b) => {
    const r = ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role);
    if (r) return r;
    // orden: profundidad (frente→fondo), luego izquierda→derecha, luego altura
    return a.start[1] - b.start[1] || a.start[0] - b.start[0] || a.start[2] - b.start[2];
  });
  const members: Member[] = raw.map((m, i) => ({ ...m, ends: [{ ...m.ends[0] }, { ...m.ends[1] }], id: `P${String(i + 1).padStart(2, '0')}`, machining: [] }));
  const byKey = new Map(members.map((m) => [m.key, m]));

  // ---------------------------------------------------------------- uniones
  const joints: Joint[] = [];
  for (const j of genJoints) {
    const a = byKey.get(j.a);
    const b = byKey.get(j.b);
    if (!a || !b) {
      // si se eliminó la pieza continua, el extremo de b queda libre (visible)
      if (b && !a) b.ends[j.bEnd] = { kind: 'libre', cap: gen.finishing.endCaps, covered: false };
      continue;
    }
    const ov = project.jointOverrides[j.key];
    joints.push({ ...j, id: '', spec: { ...j.spec, ...(ov ?? {}) } });
  }
  joints.sort((p, q) => {
    const ia = members.indexOf(byKey.get(p.b)!);
    const ib = members.indexOf(byKey.get(q.b)!);
    return ia - ib || p.bEnd - q.bEnd;
  });
  joints.forEach((j, i) => (j.id = `U${String(i + 1).padStart(2, '0')}`));

  const res = resolveJoints(members, joints, gen.panels, catalog, gen.finishing, project.jointOverrides);
  const free = resolveFreeScrews(project.freeScrews ?? [], members, catalog);
  res.screws.push(...free.screws);
  res.hardware.push(...free.hardware);
  res.warnings.push(...free.warnings);
  checkInterference(members, res.warnings);

  // --------------------------------------------------------------- envolvente
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const grow = (lo: Vec3, hi: Vec3) => {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], lo[i]);
      max[i] = Math.max(max[i], hi[i]);
    }
  };
  for (const m of members) {
    const p = catalog.profiles.find((x) => x.id === m.profileId)!;
    const b = memberBox(m, p);
    grow(b.min, b.max);
  }
  for (const pn of gen.panels) grow(pn.min, [pn.min[0] + pn.size[0], pn.min[1] + pn.size[1], pn.min[2] + pn.size[2]]);
  if (gen.finishing.levelers) min[2] = 0;
  if (!Number.isFinite(min[0])) {
    min.fill(0);
    max.fill(0);
  }

  // ordenar mecanizados por posición
  for (const m of members) m.machining.sort((a, b) => a.position - b.position || a.kind.localeCompare(b.kind));

  return {
    typologyId: typ.id,
    members,
    joints,
    panels: gen.panels,
    hardware: res.hardware,
    screws: res.screws,
    brackets: res.brackets,
    warnings: [...gen.warnings, ...res.warnings],
    bbox: { min, max },
    notes: [...gen.notes, ...res.notes],
  };
}

export function memberCenter(m: Member): Vec3 {
  const c: Vec3 = [...m.start];
  c[axisIndex(m.axis)] += m.length / 2;
  return c;
}
