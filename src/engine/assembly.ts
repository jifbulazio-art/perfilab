import type { Assembly, Catalog, Joint, Member, Project, Vec3, Warning } from '../domain/types';
import { axisIndex, memberBox } from '../domain/geometry';
import { getTypology } from '../typologies/registry';
import { ROLE_ORDER } from '../typologies/rectFrame';
import { checkInterference, resolveJoints } from './joints';
import { resolveFreeScrews } from './freeScrews';
import { extraGlassPads, glassSupports } from './glass';
import { buildDrawer, drawerWalls } from './drawers';
import { sectionExtents } from '../domain/geometry';
import { cutPanelsByMembers, overlappingPanels } from './panelCuts';
import { collinearMate, contactAt, contactJoints, trimIntoContacts, untangleAxial } from './contacts';
import { applyCorners, cornerHardware, findCorners, tripleArmFaces } from './corners';
import { effLed } from './leds';
import { applyExtraMembers, resolveExtraPanels, type ExtraCtx, type FootType } from './extraMembers';
import type { DrawerSlide, ExtraPanel, Panel, PanelLook } from '../domain/types';
import { panelLook, type RectParams } from '../typologies/rectFrame';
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
  // piso y pie de las patas (para patas sueltas que llegan al piso)
  const leg0 = gen.members.filter((m) => m.role === 'pata' && m.axis === 'z').sort((a, b) => a.start[2] - b.start[2])[0];
  // pie general del diseño (panel izquierdo): lo llevan todas las patas que llegan al piso, salvo las que eligen otro
  const fp = project.params as { footType?: FootType; levelers?: boolean; levelerHeight?: number; footCapHeight?: number };
  const footType: FootType = fp.footType ?? (fp.levelers === false ? 'ninguno' : leg0 ? (leg0.ends[0].kind === 'nivelador' ? 'nivelador' : leg0.ends[0].kind === 'tapon' ? 'tapon' : 'ninguno') : 'ninguno');
  const heights: Record<FootType, number> = { nivelador: Number(fp.levelerHeight ?? 10), tapon: Number(fp.footCapHeight ?? 4), ninguno: 0 };
  const floor = leg0
    ? { z: leg0.start[2], end: { ...leg0.ends[0] }, type: footType, heights }
    : { z: heights[footType], end: footType === 'ninguno' ? { kind: 'libre' as const, cap: false, covered: false } : { kind: footType, cap: false, covered: false }, type: footType, heights };
  const genLook = gen.panels[0]?.look;
  const genMat = gen.panels[0]?.materialId;
  // diseño aceptado: la tipología ya no genera piezas; sólo aporta la terminación general
  if (project.frozen) gen = { ...gen, members: [], joints: [], panels: [], warnings: [], notes: [] };
  // perfiles agregados que van de larguero a larguero a la altura del bastidor: dividen la tabla calada
  if (!project.frozen && gen.panels.some((pn) => pn.inset) && project.extraMembers?.length) {
    const probe = gen.members.filter((m) => !removed.has(m.key));
    const probeJoints = [...gen.joints];
    applyExtraMembers(project.extraMembers, probe, probeJoints, catalog, { method: 'tornillo-axial', bracketType: 'ninguna', bracketCount: 0 }, [], { panels: gen.panels });
    const zTop = gen.panels[0].min[2] + gen.panels[0].size[2];
    const dividers = probe
      // sólo los que de verdad cruzan la tabla: dentro del ancho y de larguero a larguero
      .filter((m) => {
        if (!m.key.startsWith('extra-') || m.axis !== 'y' || m.start[2] < gen.panels[0].min[2] - 25 || m.start[2] > zTop + 25) return false;
        const xs = gen.panels.map((pn) => [pn.min[0] - 30, pn.min[0] + pn.size[0] + 30]);
        const ys = gen.panels.map((pn) => [pn.min[1], pn.min[1] + pn.size[1]]);
        const inX = Math.min(...xs.map((r) => r[0])) < m.start[0] && m.start[0] < Math.max(...xs.map((r) => r[1]));
        const y0 = Math.min(...ys.map((r) => r[0]));
        const y1 = Math.max(...ys.map((r) => r[1]));
        return inX && m.start[1] <= y0 + 1 && m.start[1] + m.length >= y1 - 1;
      })
      .map((m) => {
        const pr = catalog.profiles.find((x) => x.id === m.profileId);
        return { x: m.start[0], w: pr ? sectionExtents(m, pr).x : 40 };
      });
    if (dividers.length) gen = typ.generate(project.params, catalog, { removed, dividers });
  }

  // piezas base estiradas/acortadas una por una (sin tocar el resto del mueble)
  const trimmed = applyMemberTrim(gen, project.memberTrim, catalog);
  gen = trimmed;

  // ---------------------------------------------- piezas (orden estable → IDs)
  const raw = gen.members.filter((m) => !removed.has(m.key));
  const genJoints = [...gen.joints];
  const extraSpec: JointSpec = ((project.params.joints as Record<string, JointSpec> | undefined)?.lowerLeg) ?? { method: 'tornillo-axial', bracketType: 'interna', bracketCount: 1 };
  // tablas agregadas: se apoyan sobre perfiles (pueden ser agregados); los perfiles parados sobre ellas las necesitan
  const look: PanelLook = genLook ?? { core: 'mdf', coreSpecies: null, coreColor: '#c9b79c', plyThickness: 1.5, face: { type: 'natural', species: null, color: '#c9b79c' }, edge: { type: 'visible', species: null, color: '#c9b79c' } };
  const defMat = String(project.params.topMaterial ?? genMat ?? catalog.surfaces[0]?.id ?? '');
  const extraPanelDefs = project.extraPanels ?? [];
  const edgeR = Number(project.params.topEdgeRadius ?? 2);
  // aspecto de cada tabla agregada: opciones generales + su material y terminación propios
  const lookOf = (d: ExtraPanel): PanelLook => panelLook({ ...project.params, topMaterial: d.materialId ?? defMat, ...(d.finish ?? {}) } as unknown as RectParams, catalog);
  const ctx: ExtraCtx = {
    panels: gen.panels,
    endCaps: gen.finishing.endCaps,
    floor,
    lookupPanel: (key, ms) => {
      const d = extraPanelDefs.find((x) => `tabla-extra-${x.id}` === key);
      return d ? resolveExtraPanels(extraPanelDefs.slice(0, extraPanelDefs.indexOf(d) + 1), ms, catalog, look, defMat, [], gen.panels.length, undefined, gen.panels, edgeR, lookOf).find((x) => x.key === key) : undefined;
    },
  };
  applyExtraMembers(project.extraMembers ?? [], raw, genJoints, catalog, extraSpec, gen.warnings, ctx);
  // piezas sueltas: se unen donde tocan (y lo que llega a ellas también)
  const fixed = new Set((project.extraMembers ?? []).filter((d) => d.kind === 'fijo').map((d) => `extra-${d.id}`));
  if (fixed.size) {
    const js = (project.params.joints ?? {}) as Record<string, JointSpec | undefined>;
    const top = (r: string) => r === 'larguero-superior' || r === 'travesano-superior';
    const classify = (a: { role: string }, b: { role: string }): { spec: JointSpec; group: string } => {
      if ((a.role === 'pata' && top(b.role)) || (b.role === 'pata' && top(a.role))) return { spec: js.legRail ?? extraSpec, group: 'pata-larguero' };
      if (b.role === 'travesano-superior' && a.role === 'larguero-superior') return { spec: js.crossRail ?? extraSpec, group: 'travesano-larguero' };
      if (a.role === 'pata' || b.role === 'pata') return { spec: js.lowerLeg ?? extraSpec, group: 'refuerzo-pata' };
      return { spec: extraSpec, group: 'agregado' };
    };
    trimIntoContacts(raw, catalog, (m) => fixed.has(m.key));
    const before = genJoints.length;
    contactJoints(raw, genJoints, catalog, classify, (m, o) => fixed.has(m.key) || fixed.has(o.key));
    untangleAxial(genJoints, raw, catalog, before, project.jointOverrides);
  }
  // esquinas de 3 perfiles: bloque externo o escuadra triple (acorta perfiles / reemplaza uniones)
  const corners = findCorners(raw, catalog);
  const cornerEnds = applyCorners(raw, genJoints, corners, project.cornerModes, gen.warnings);
  const extraHw: { itemId: string; qty: number; jointId: null; reason: string }[] = [];
  const extraPanels: Panel[] = resolveExtraPanels(extraPanelDefs, raw, catalog, look, defMat, gen.warnings, gen.panels.length, extraHw, gen.panels, edgeR, lookOf);
  // cualquier perfil que entre en una tabla la recorta (o la divide si la atraviesa)
  const panels: Panel[] = cutPanelsByMembers([...gen.panels, ...extraPanels], raw, catalog, gen.warnings);
  overlappingPanels(panels, gen.warnings);
  // cajones: piezas propias (no las recorta nada), agrupadas por cajón
  const slides: DrawerSlide[] = [];
  (project.drawers ?? []).forEach((d, i) => {
    const drawerLook = (id: string, part: 'frente' | 'caja' | 'fondo'): PanelLook => panelLook({ ...project.params, topMaterial: id, topFace: 'fabrica', topEdge: 'visible', topCoat: 'ninguno', ...((part === 'frente' ? d.frontFinish : part === 'caja' ? d.boxFinish ?? (d.boxMaterialId ? undefined : d.frontFinish) : undefined) ?? {}) } as unknown as RectParams, catalog);
    const r = buildDrawer(d, i, catalog, drawerLook, defMat, drawerWalls(d, raw as unknown as Member[], panels, catalog), extraHw, gen.warnings);
    for (const pn of r.panels) panels.push({ ...pn, id: `T${String(panels.length + 1).padStart(2, '0')}` });
    slides.push(...r.slides);
  });
  for (const pn of panels) {
    const g = project.panelGrain?.[pn.key] ?? project.panelGrain?.[pn.key.split('~')[0]];
    if (g) pn.grain = g;
  }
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

  // tapas terminales a gusto
  for (const [k, on] of Object.entries(project.endCaps ?? {})) {
    const [key, idx] = [k.slice(0, k.lastIndexOf(':')), Number(k.slice(k.lastIndexOf(':') + 1))];
    const m = byKey.get(key);
    if (m && (idx === 0 || idx === 1) && m.ends[idx].kind === 'libre') m.ends[idx] = { ...m.ends[idx], cap: on };
  }

  const res = resolveJoints(members, joints, panels, catalog, gen.finishing, project.jointOverrides);
  const blocked = blockedAccess(members, joints, catalog);
  // el aviso viejo de perforaciones enfrentadas queda cubierto por el nuevo (más claro)
  const pairs = blocked.filter((w) => w.code === 'tornillos-enfrentados').map((w) => w.refs);
  res.warnings = res.warnings.filter((w) => !(w.code === 'tornillos-enfrentados' && pairs.some((r) => r.every((id) => w.refs.includes(id)))));
  res.warnings.push(...blocked);
  const free = resolveFreeScrews(project.freeScrews ?? [], members, catalog, panels);
  res.screws.push(...free.screws);
  // tablas atravesadas por tornillos desde arriba: agujeros y cajeados para planos y lista
  for (const pn of panels) {
    if (!pn.holes?.length) continue;
    const by = new Map<string, string[]>();
    for (const h of pn.holes) {
      const k = `Ø${h.d} pasante${h.cb ? ` con cajeado Ø${h.cb.d} × ${h.cb.depth} mm desde arriba (cabeza al ras)` : ''}`;
      by.set(k, [...(by.get(k) ?? []), h.tag ?? '?']);
    }
    pn.works = [...(pn.works ?? []), ...[...by].map(([k, tags]) => `${tags.length} agujero${tags.length > 1 ? 's' : ''} ${k} · tornillo${tags.length > 1 ? 's' : ''} ${tags.join(', ')}`)];
  }
  res.hardware.push(...extraHw);
  res.hardware.push(...free.hardware);
  res.warnings.push(...free.warnings);
  checkInterference(members, res.warnings);
  cornerHardware(members, corners, res.hardware, res.notes);
  // la escuadra triple ocupa ranuras de afuera de cada perfil cerca de la esquina: avisar si ahí va una tira LED
  for (const c of corners) {
    if (c.mode !== 'triple') continue;
    for (const arm of tripleArmFaces(c)) {
      const m = byKey.get(arm.member);
      if (!m) continue;
      const i = axisIndex(m.axis);
      const atStart = c.dirs[i] > 0;
      const lo = atStart ? 0 : m.length - arm.length;
      const hi = atStart ? arm.length : m.length;
      const hit = (project.leds ?? []).some((l) => {
        if (l.member !== m.key || l.face !== arm.face) return false;
        const e = effLed(l, m.length);
        return Math.min(e.from, e.to) < hi && Math.max(e.from, e.to) > lo;
      });
      if (hit) res.warnings.push({ severity: 'advertencia', code: 'triple-tira-led', message: `${m.id}: la escuadra triple ocupa ≈ ${Math.round(arm.length)} mm de la ranura donde va una tira LED (cara ${arm.face}). Corré la tira o usá el bloque externo, que deja las ranuras libres.`, refs: [m.id] });
    }
  }
  // en una esquina con bloque o escuadra triple no van escuadras sueltas entre esos perfiles
  const trios = corners.filter((c) => c.mode !== 'normal').map((c) => new Set(c.members));
  res.brackets = res.brackets.filter((b) => !trios.some((t) => t.has(b.a) && t.has(b.b)));
  res.warnings.push(...unfixedContacts(members, joints, res, catalog, cornerEnds));
  sideContacts(members, catalog, res.hardware, res.notes);
  const pads = gen.finishing.glass && !project.frozen ? glassSupports(gen.finishing.glass, panels, members, res.screws, catalog, res.hardware, res.warnings, res.notes) : [];
  pads.push(...extraGlassPads(extraPanelDefs, panels, members, res.screws, catalog, res.hardware, res.notes, pads.length));

  // perfiles parados sobre una tabla: extremo roscado + tornillo desde la otra cara
  for (const d of project.extraMembers ?? []) {
    if (d.kind !== 'libre' || d.base !== 'tabla') continue;
    const m = byKey.get(`extra-${d.id}`);
    if (!m) continue;
    const endIdx = (d.sign ?? 1) > 0 ? 0 : 1;
    m.machining.push({ kind: 'roscado-extremo', position: endIdx === 0 ? 0 : m.length, face: endIdx === 0 ? 'A' : 'B', axis: m.axis, offset: 0, diameter: 8, depth: 20, thread: 'M8', jointId: '', note: 'fijación a la tabla' });
    res.notes.push(`${m.id}: se fija a la tabla con un tornillo M8 + arandela desde la otra cara (perforar la tabla Ø9) al orificio central roscado del extremo.`);
  }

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
  for (const pn of panels) grow(pn.min, [pn.min[0] + pn.size[0], pn.min[1] + pn.size[1], pn.min[2] + pn.size[2]]);
  if (gen.finishing.levelers) min[2] = 0;
  if (!Number.isFinite(min[0])) {
    min.fill(0);
    max.fill(0);
  }

  // nombres puestos a mano
  const L = project.labels ?? {};
  if (Object.keys(L).length) {
    for (const m of members) if (L[m.key]) m.label = L[m.key];
    for (const pn of panels) {
      const n = L[pn.key.split('~')[0]];
      if (n) pn.label = n;
    }
  }

  // ordenar mecanizados por posición
  for (const m of members) m.machining.sort((a, b) => a.position - b.position || a.kind.localeCompare(b.kind));

  return {
    typologyId: typ.id,
    floorZ: floor.z,
    members,
    joints,
    panels,
    hardware: res.hardware,
    screws: res.screws,
    brackets: res.brackets,
    warnings: [...gen.warnings, ...res.warnings],
    bbox: { min, max },
    notes: [...gen.notes, ...res.notes],
    pads,
    slides,
    corners,
  };
}

export function memberCenter(m: Member): Vec3 {
  const c: Vec3 = [...m.start];
  c[axisIndex(m.axis)] += m.length / 2;
  return c;
}

type Gen = ReturnType<NonNullable<ReturnType<typeof getTypology>['generate']>>;

/**
 * Aplica los largos individuales de piezas base. Las uniones que dejan de
 * tocarse se quitan (el extremo queda libre, con su tapa) y se avisa.
 */
export function applyMemberTrim(gen: Gen, trim: Project['memberTrim'], catalog: Catalog): Gen {
  const entries = Object.entries(trim ?? {}).filter(([, d]) => d && (d[0] || d[1]));
  if (!entries.length) return gen;
  const members = gen.members.map((m) => {
    const d = trim![m.key];
    if (!d || (!d[0] && !d[1])) return m;
    const i = axisIndex(m.axis);
    const start = [...m.start] as Vec3;
    start[i] -= d[0];
    return { ...m, start, length: Math.max(10, m.length + d[0] + d[1]), ends: [{ ...m.ends[0] }, { ...m.ends[1] }] as typeof m.ends };
  });
  const byKey = new Map(members.map((m) => [m.key, m]));
  const changed = new Set(entries.map(([k]) => k));
  const box = (m: (typeof members)[number]) => {
    const p = catalog.profiles.find((x) => x.id === m.profileId);
    return p ? memberBox(m as Member, p) : null;
  };
  const touch = (a: (typeof members)[number], b: (typeof members)[number]) => {
    const A = box(a), B = box(b);
    if (!A || !B) return true;
    return [0, 1, 2].every((i) => Math.min(A.max[i], B.max[i]) - Math.max(A.min[i], B.min[i]) > -0.6);
  };
  const warnings = [...gen.warnings];
  const joints = gen.joints.filter((j) => {
    if (!changed.has(j.a) && !changed.has(j.b)) return true;
    const a = byKey.get(j.a), b = byKey.get(j.b);
    if (!a || !b || touch(a, b)) return true;
    b.ends[j.bEnd] = { kind: 'libre', cap: gen.finishing.endCaps, covered: false };
    warnings.push({ severity: 'info', code: 'union-quitada-largo', message: `Al cambiar el largo de una pieza, "${j.label}" dejó de tocarse: se quitó esa unión y el extremo quedó libre.`, refs: [j.a, j.b] });
    return false;
  });
  return { ...gen, members, joints, warnings };
}

/**
 * Dos piezas que llegan a caras opuestas de la misma pieza, en el mismo lugar:
 * el tornillo axial entra por la cara opuesta, que queda tapada por la otra pieza.
 * Si las dos llevan tornillo, el segundo no se puede poner → error (se elige a
 * mano cuál queda con tornillo y cuál sólo con escuadras). Si una sola lleva
 * tornillo, se arma: primero esa, después la otra.
 */
export function blockedAccess(members: Member[], joints: Joint[], catalog: Catalog): Warning[] {
  const warnings: Warning[] = [];
  const byKey = new Map(members.map((m) => [m.key, m]));
  const foot = (j: Joint) => {
    const b = byKey.get(j.b)!;
    const p = catalog.profiles.find((x) => x.id === b.profileId);
    const e = p ? sectionExtents(b, p) : { x: 40, y: 40, z: 40 };
    const d = j.direction.findIndex((v) => Math.abs(v) > 0.5);
    return { d, s: Math.sign(j.direction[d]), r: [0, 1, 2].map((k) => (k === d ? [0, 0] : [j.point[k] - e[(['x', 'y', 'z'] as const)[k]] / 2, j.point[k] + e[(['x', 'y', 'z'] as const)[k]] / 2])) };
  };
  const axial = (j: Joint) => j.spec.method !== 'solo-escuadras';
  for (let i = 0; i < joints.length; i++)
    for (let k = i + 1; k < joints.length; k++) {
      const p = joints[i];
      const q = joints[k];
      if (p.a !== q.a || !byKey.get(p.b) || !byKey.get(q.b)) continue;
      const fp = foot(p);
      const fq = foot(q);
      if (fp.d !== fq.d || fp.s !== -fq.s) continue;
      if (![0, 1, 2].every((c) => c === fp.d || Math.min(fp.r[c][1], fq.r[c][1]) - Math.max(fp.r[c][0], fq.r[c][0]) > 1)) continue;
      const A = byKey.get(p.a)!;
      const P = byKey.get(p.b)!;
      const Q = byKey.get(q.b)!;
      if (axial(p) && axial(q)) {
        const [first, second] = P.length >= Q.length ? [p, q] : [q, p];
        warnings.push({
          severity: 'error',
          code: 'tornillos-enfrentados',
          message: `${p.id} y ${q.id}: ${P.id} y ${Q.id} llegan a caras opuestas de ${A.id} en el mismo lugar y las dos llevan tornillo axial. El tornillo entra por la cara de enfrente, que tapa la otra pieza: uno de los dos no se puede poner. Dejá el tornillo en una (p. ej. ${first.id}, la pieza más larga, que se arma primero) y en la otra (${second.id}) elegí "Sólo escuadras".`,
          refs: [p.id, q.id],
        });
      } else if (axial(p) !== axial(q)) {
        const [scr, br] = axial(p) ? [p, q] : [q, p];
        warnings.push({ severity: 'info', code: 'orden-armado', message: `${scr.id} lleva tornillo axial y ${br.id} sólo escuadras en caras opuestas de ${A.id}: armar primero ${byKey.get(scr.b)!.id} (con su tornillo) y después ${byKey.get(br.b)!.id}.`, refs: [scr.id, br.id] });
      }
    }
  return warnings;
}

/** Uniones sin tornillo ni escuadra, y piezas que se tocan sin ninguna unión → error. */
export function unfixedContacts(members: Member[], joints: Joint[], res: { screws: { jointKey?: string }[]; brackets: { jointKey: string; used: boolean }[]; warnings: Warning[] }, catalog: Catalog, cornerEnds: Set<string> = new Set()): Warning[] {
  const out: Warning[] = [];
  const already = new Set(res.warnings.filter((w) => w.code === 'union-sin-fijacion').flatMap((w) => w.refs));
  for (const j of joints) {
    if (already.has(j.id)) continue;
    const screws = res.screws.filter((s) => s.jointKey === j.key).length;
    const br = res.brackets.filter((b) => b.jointKey === j.key && b.used).length;
    if (!screws && !br) out.push({ severity: 'error', code: 'union-sin-fijacion', message: `${j.id} (${j.label}): no lleva tornillo ni escuadra, la pieza no queda sujeta. Elegí tornillo axial o escuadras.`, refs: [j.id] });
  }
  const has = new Set(joints.map((j) => `${j.b}:${j.bEnd}`));
  for (const m of members)
    for (const end of [0, 1] as const) {
      if (has.has(`${m.key}:${end}`) || cornerEnds.has(`${m.key}:${end}`) || m.ends[end].kind === 'nivelador' || m.ends[end].kind === 'tapon') continue;
      const o = contactAt(m, end, members, catalog) as Member | null;
      if (o) out.push({ severity: 'error', code: 'contacto-sin-union', message: `${m.id}: su extremo ${end === 0 ? 'A' : 'B'} toca a ${o.id} pero no hay unión: no está sujeto a nada.`, refs: [m.id, o.id] });
    }
  // dos piezas sueltas en línea, punta con punta: no hay unión posible (van en una sola pieza)
  const seen = new Set<string>();
  for (const m of members) {
    if (!m.key.startsWith('extra-')) continue;
    const c = collinearMate(m, members.filter((x) => x.key.startsWith('extra-')));
    if (!c || seen.has(c.o.key)) continue;
    seen.add(m.key);
    out.push({ severity: 'advertencia', code: 'punta-con-punta', message: `${m.id} y ${c.o.id} están en línea tocándose punta con punta: así no se pueden unir. Seleccioná una y usá «Unir con ${c.o.id} en una sola pieza» (queda un perfil pasante de ${Math.round(m.length + c.o.length)} mm).`, refs: [m.id, c.o.id] });
  }
  return out;
}

/**
 * Perfiles que se tocan de costado (lado con lado: apoyado encima o pegado al lado),
 * no de punta contra cara. Se unen con tornillos a través de la cara de uno, que
 * enroscan en tuercas martillo dentro de la ranura del otro.
 */
export function sideContacts(members: Member[], catalog: Catalog, hardware: { itemId: string; qty: number; jointId: null | string; reason: string }[], notes: string[]) {
  const TOL = 0.6;
  for (let x = 0; x < members.length; x++)
    for (let y = x + 1; y < members.length; y++) {
      const a = members[x];
      const b = members[y];
      const pa = catalog.profiles.find((p) => p.id === a.profileId);
      const pb = catalog.profiles.find((p) => p.id === b.profileId);
      if (!pa || !pb) continue;
      const A = memberBox(a, pa);
      const B = memberBox(b, pb);
      // eje en el que se tocan (cara con cara) y solape real en los otros dos
      let touch = -1;
      let ok = true;
      const ov: number[] = [];
      for (let i = 0; i < 3; i++) {
        const o = Math.min(A.max[i], B.max[i]) - Math.max(A.min[i], B.min[i]);
        if (Math.abs(o) <= TOL) touch = touch < 0 ? i : 9;
        else if (o < 5) ok = false;
        else ov.push(o);
      }
      if (!ok || touch < 0 || touch > 2) continue;
      const ax = ['x', 'y', 'z'][touch];
      // si la cara que toca es la punta de alguno, es unión de punta (ya la ven las uniones por contacto)
      if (a.axis === ax || b.axis === ax) continue;
      const small = pa.series === '20' || pb.series === '20';
      const n = Math.max(...ov) > 250 ? 3 : 2;
      const why = `${a.id} y ${b.id} apoyados de costado`;
      hardware.push({ itemId: small ? 'iso7380-m5x10' : 'iso7380-m8x16', qty: n, jointId: null, reason: `${why}: tornillos a través de la cara` });
      hardware.push({ itemId: small ? 'tuerca-martillo-m5' : 'tuerca-martillo-m8', qty: n, jointId: null, reason: `${why}: tuercas en la ranura` });
      notes.push(`${a.id} y ${b.id} van apoyados de costado: unirlos con ${n} tornillos ${small ? 'M5' : 'M8'} pasantes por la cara de uno (perforar Ø${small ? 5.5 : 9} con acceso para la cabeza) a tuercas martillo en la ranura del otro, o con placas de unión por fuera.`);
    }
}
