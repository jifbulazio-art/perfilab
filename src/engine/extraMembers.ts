import type { Axis, Catalog, ExtraMember, ExtraPanel, Joint, JointSpec, Member, Panel, PanelLook, ProfileModel, Vec3, Warning } from '../domain/types';
import { AXES, axisIndex, otherAxis, sectionExtents, unit } from '../domain/geometry';

// ============================================================================
// Perfiles agregados con "imán": un perfil nuevo se tiende entre una cara de
// una pieza A y la pieza paralela B que tiene enfrente. Longitud, posición,
// uniones y tornillería se recalculan siempre desde la geometría actual.
// ============================================================================

type RawMember = Omit<Member, 'id' | 'machining'>;
type RawJoint = Omit<Joint, 'id'>;

const SNAP_GRID = 5;
const SNAP_DIST = 15;

function extOf(m: Pick<Member, 'axis' | 'widthAxis'>, p: ProfileModel) {
  return sectionExtents(m, p);
}

/** Rango [min,max] de una pieza sobre un eje mundial. */
function rangeOn(m: RawMember, p: ProfileModel, ax: Axis): [number, number] {
  const i = axisIndex(ax);
  if (ax === m.axis) return [m.start[i], m.start[i] + m.length];
  const e = extOf(m, p)[ax];
  return [m.start[i] - e / 2, m.start[i] + e / 2];
}

export interface BridgeGeometry {
  member: RawMember;
  joints: RawJoint[];
  posMin: number;
  posMax: number;
  length: number;
}

/** Calcula el perfil puente para una definición. Devuelve null + motivo si no es posible. */
export function resolveBridge(def: ExtraMember, members: RawMember[], cat: Catalog, spec: JointSpec, label: string): BridgeGeometry | { error: string } {
  const A = members.find((m) => m.key === def.a);
  const B = members.find((m) => m.key === def.b);
  if (!A || !B) return { error: 'una de las piezas de referencia ya no existe' };
  if (A.axis !== B.axis) return { error: 'las piezas de referencia no son paralelas' };
  if (def.dir === A.axis) return { error: 'la dirección coincide con el eje de la pieza de origen' };
  const pA = cat.profiles.find((p) => p.id === A.profileId)!;
  const pB = cat.profiles.find((p) => p.id === B.profileId)!;
  const pN = cat.profiles.find((p) => p.id === (def.profileId ?? A.profileId)) ?? pA;
  const n = def.dir;
  const ni = axisIndex(n);
  const ax = A.axis;
  const ai = axisIndex(ax);
  const t = otherAxis(ax, n);
  const ti = axisIndex(t);
  const sign = B.start[ni] >= A.start[ni] ? 1 : -1;
  const faceA = A.start[ni] + (sign * extOf(A, pA)[n]) / 2;
  const faceB = B.start[ni] - (sign * extOf(B, pB)[n]) / 2;
  const length = (faceB - faceA) * sign;
  if (length <= 1) return { error: 'no hay espacio entre las piezas' };

  // sección del perfil nuevo: ancho sobre el eje de A (canto) o sobre el tercer eje (plano)
  const widthAxis: Axis = def.orientation === 'plano' ? t : ax;
  const ext = extOf({ axis: n, widthAxis }, pN);
  const [a0, a1] = rangeOn(A, pA, ax);
  const [b0, b1] = rangeOn(B, pB, ax);
  const posMin = Math.max(a0, b0) - A.start[ai] + ext[ax] / 2;
  const posMax = Math.min(a1, b1) - A.start[ai] - ext[ax] / 2;
  if (posMax < posMin) return { error: 'las piezas no se superponen lo suficiente' };
  const pos = Math.min(posMax, Math.max(posMin, def.pos));

  const start: Vec3 = [0, 0, 0];
  start[ni] = Math.min(faceA, faceB);
  start[ai] = A.start[ai] + pos;
  start[ti] = A.start[ti] + def.offset;
  const key = `extra-${def.id}`;
  const member: RawMember = {
    key,
    role: 'refuerzo',
    label,
    profileId: pN.id,
    axis: n,
    start,
    length,
    widthAxis,
    optional: true,
    group: 'Agregados',
    ends: [
      { kind: 'tope', cap: false, covered: false },
      { kind: 'tope', cap: false, covered: false },
    ],
  };
  const endAtA: 0 | 1 = sign > 0 ? 0 : 1;
  const pt = (face: number): Vec3 => {
    const p: Vec3 = [...start];
    p[ni] = face;
    return p;
  };
  const dirToA: Vec3 = [0, 0, 0];
  dirToA[ni] = -sign;
  const dirToB: Vec3 = [0, 0, 0];
  dirToB[ni] = sign;
  const joints: RawJoint[] = [
    { key: `j-${key}-a`, group: 'agregado', label: `Agregado → ${A.label}`, a: A.key, b: key, bEnd: endAtA, direction: dirToA, point: pt(faceA), spec: { ...spec } },
    { key: `j-${key}-b`, group: 'agregado', label: `Agregado → ${B.label}`, a: B.key, b: key, bEnd: (1 - endAtA) as 0 | 1, direction: dirToB, point: pt(faceB), spec: { ...spec } },
  ];
  return { member, joints, posMin, posMax, length };
}

export interface ExtraCtx {
  panels?: Panel[];
  endCaps?: boolean;
  /** resuelve tablas agregadas a pedido (para perfiles parados sobre ellas) */
  lookupPanel?: (key: string, members: RawMember[]) => Panel | undefined;
}

export const DEFAULT_FREE_LENGTH = 400;

/** Perfil libre: sale de una cara de una pieza (o de una tabla) con un largo fijo. */
export function resolveFree(def: ExtraMember, members: RawMember[], cat: Catalog, spec: JointSpec, label: string, ctx: ExtraCtx = {}): BridgeGeometry | { error: string } {
  const L = Math.max(5, def.length ?? DEFAULT_FREE_LENGTH);
  const sign = def.sign ?? 1;
  const key = `extra-${def.id}`;
  const freeEnd = { kind: 'libre' as const, cap: !!ctx.endCaps, covered: false };
  const base = { kind: 'tope' as const, cap: false, covered: false };
  if (def.base === 'tabla') {
    const P = (ctx.panels ?? []).find((x) => x.key === def.a) ?? ctx.lookupPanel?.(def.a, members);
    if (!P) return { error: 'la tabla de referencia ya no existe' };
    const pN = cat.profiles.find((p) => p.id === def.profileId) ?? cat.profiles[0];
    const widthAxis: Axis = def.orientation === 'plano' ? 'y' : 'x';
    const ext = extOf({ axis: 'z', widthAxis }, pN);
    const posMin = ext.x / 2;
    const posMax = P.size[0] - ext.x / 2;
    const offMin = ext.y / 2;
    const offMax = P.size[1] - ext.y / 2;
    if (posMax < posMin || offMax < offMin) return { error: 'la tabla es más chica que el perfil' };
    const pos = Math.min(posMax, Math.max(posMin, def.pos));
    const off = Math.min(offMax, Math.max(offMin, def.offset));
    const face = sign > 0 ? P.min[2] + P.size[2] : P.min[2];
    const start: Vec3 = [P.min[0] + pos, P.min[1] + off, sign > 0 ? face : face - L];
    const member: RawMember = { key, role: 'refuerzo', label, profileId: pN.id, axis: 'z', start, length: L, widthAxis, optional: true, group: 'Agregados', ends: sign > 0 ? [base, freeEnd] : [freeEnd, base] };
    return { member, joints: [], posMin, posMax, length: L };
  }
  const A = members.find((m) => m.key === def.a);
  if (!A) return { error: 'la pieza de referencia ya no existe' };
  if (def.dir === A.axis) return { error: 'la dirección coincide con el eje de la pieza de origen' };
  const pA = cat.profiles.find((p) => p.id === A.profileId)!;
  const pN = cat.profiles.find((p) => p.id === (def.profileId ?? A.profileId)) ?? pA;
  const n = def.dir;
  const ni = axisIndex(n);
  const ax = A.axis;
  const ai = axisIndex(ax);
  const t = otherAxis(ax, n);
  const ti = axisIndex(t);
  const widthAxis: Axis = def.orientation === 'plano' ? t : ax;
  const ext = extOf({ axis: n, widthAxis }, pN);
  const posMin = ext[ax] / 2;
  const posMax = A.length - ext[ax] / 2;
  if (posMax < posMin) return { error: 'la pieza de origen es más corta que el perfil' };
  const pos = Math.min(posMax, Math.max(posMin, def.pos));
  const faceA = A.start[ni] + (sign * extOf(A, pA)[n]) / 2;
  const start: Vec3 = [0, 0, 0];
  start[ni] = sign > 0 ? faceA : faceA - L;
  start[ai] = A.start[ai] + pos;
  start[ti] = A.start[ti] + def.offset;
  const endAtA: 0 | 1 = sign > 0 ? 0 : 1;
  const member: RawMember = { key, role: 'refuerzo', label, profileId: pN.id, axis: n, start, length: L, widthAxis, optional: true, group: 'Agregados', ends: endAtA === 0 ? [base, freeEnd] : [freeEnd, base] };
  const point: Vec3 = [...start];
  point[ni] = faceA;
  const dirToA: Vec3 = [0, 0, 0];
  dirToA[ni] = -sign;
  const joints: RawJoint[] = [{ key: `j-${key}-a`, group: 'agregado', label: `Agregado → ${A.label}`, a: A.key, b: key, bEnd: endAtA, direction: dirToA, point, spec: { ...spec } }];
  return { member, joints, posMin, posMax, length: L };
}

export function resolveExtra(def: ExtraMember, members: RawMember[], cat: Catalog, spec: JointSpec, label: string, ctx: ExtraCtx = {}) {
  return def.kind === 'libre' ? resolveFree(def, members, cat, spec, label, ctx) : resolveBridge(def, members, cat, spec, label);
}

/** Aplica los perfiles agregados de un proyecto sobre la estructura generada. */
export function applyExtraMembers(defs: ExtraMember[], members: RawMember[], joints: RawJoint[], cat: Catalog, spec: JointSpec, warnings: Warning[], ctx: ExtraCtx = {}) {
  defs.forEach((d, i) => {
    const r = resolveExtra(d, members, cat, spec, `Perfil agregado ${i + 1}`, ctx);
    if ('error' in r) {
      warnings.push({ severity: 'advertencia', code: 'agregado-invalido', message: `Perfil agregado ${i + 1}: ${r.error}. No se incluye.`, refs: [] });
      return;
    }
    members.push(r.member);
    joints.push(...r.joints);
  });
}

/** Caras superiores de los perfiles horizontales conectados a `a` a la misma altura → rectángulo de apoyo. */
export function supportRect(aKey: string, members: RawMember[], cat: Catalog): { min: [number, number]; max: [number, number]; z: number } | null {
  const A = members.find((m) => m.key === aKey);
  if (!A || A.axis === 'z') return null;
  const box = (m: RawMember) => {
    const p = cat.profiles.find((x) => x.id === m.profileId)!;
    return { x: rangeOn(m, p, 'x'), y: rangeOn(m, p, 'y'), z: rangeOn(m, p, 'z') };
  };
  const top = box(A).z[1];
  const pool = members.filter((m) => m.axis !== 'z' && Math.abs(box(m).z[1] - top) < 0.5);
  const inSet = new Set([A.key]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const m of pool) {
      if (inSet.has(m.key)) continue;
      const bm = box(m);
      const touches = [...inSet].some((k) => {
        const bk = box(pool.find((x) => x.key === k)!);
        return bm.x[0] <= bk.x[1] + 1 && bm.x[1] >= bk.x[0] - 1 && bm.y[0] <= bk.y[1] + 1 && bm.y[1] >= bk.y[0] - 1;
      });
      if (touches) {
        inSet.add(m.key);
        grew = true;
      }
    }
  }
  const bs = [...inSet].map((k) => box(pool.find((x) => x.key === k)!));
  return { min: [Math.min(...bs.map((b) => b.x[0])), Math.min(...bs.map((b) => b.y[0]))], max: [Math.max(...bs.map((b) => b.x[1])), Math.max(...bs.map((b) => b.y[1]))], z: top };
}

/** Tablas agregadas (estantes, bases): apoyan sobre el rectángulo de perfiles conectados. */
export function resolveExtraPanels(defs: ExtraPanel[], members: RawMember[], cat: Catalog, look: PanelLook, defaultMaterial: string, warnings: Warning[], firstIndex: number): Panel[] {
  const out: Panel[] = [];
  defs.forEach((d, i) => {
    const r = supportRect(d.a, members, cat);
    if (!r) {
      warnings.push({ severity: 'advertencia', code: 'tabla-agregada-invalida', message: `Tabla agregada ${i + 1}: la pieza de apoyo ya no existe o es vertical. No se incluye.`, refs: [] });
      return;
    }
    const ov = d.overhang;
    const T = Math.max(3, d.thickness);
    const materialId = d.materialId ?? defaultMaterial;
    const mat = cat.surfaces.find((x) => x.id === materialId);
    let lk = look;
    if (d.materialId && mat) {
      const c = mat.color ?? look.coreColor;
      const face: PanelLook['face'] = mat.factoryFace === 'fenolico' ? { type: 'fenolico', species: null, color: '#5b3a24' } : mat.factoryFace === 'melamina' ? { type: 'melamina', species: null, color: c } : { type: 'natural', species: mat.species ?? null, color: c };
      lk = { core: mat.core ?? 'mdf', coreSpecies: mat.species ?? null, coreColor: c, plyThickness: mat.plyThickness ?? 1.5, face, edge: { type: 'visible', species: mat.species ?? null, color: c } };
    }
    out.push({
      id: `T${String(firstIndex + out.length + 1).padStart(2, '0')}`,
      key: `tabla-extra-${d.id}`,
      label: `Tabla agregada ${i + 1} ${mat?.name ?? ''} ${T} mm`.trim(),
      materialId,
      min: [r.min[0] - ov, r.min[1] - ov, r.z],
      size: [r.max[0] - r.min[0] + 2 * ov, r.max[1] - r.min[1] + 2 * ov, T],
      color: lk.face.color,
      look: lk,
      inset: null,
      edgeRadius: Math.min(2, T / 2 - 0.5),
    });
  });
  return out;
}

export interface BridgeCandidate {
  def: Omit<ExtraMember, 'id'>;
  geometry: BridgeGeometry;
  targetKey: string;
}

/**
 * Candidato mientras se apunta con el mouse: desde la cara de la pieza A
 * (normal `normal`, punto `hit`) busca la pieza paralela más cercana enfrente.
 * La posición se "imanta" a una grilla de 5 mm, al centro de A y a la altura
 * de otras piezas existentes.
 */
export function findBridgeCandidate(aKey: string, hit: Vec3, normal: Vec3, members: RawMember[], cat: Catalog, spec: JointSpec, forceFree = false, freeLength = DEFAULT_FREE_LENGTH): BridgeCandidate | { error: string } {
  const A = members.find((m) => m.key === aKey);
  if (!A) return { error: 'pieza no encontrada' };
  const pA = cat.profiles.find((p) => p.id === A.profileId)!;
  const ni = [0, 1, 2].reduce((best, i) => (Math.abs(normal[i]) > Math.abs(normal[best]) ? i : best), 0);
  const n = AXES[ni];
  if (n === A.axis) return { error: 'apuntá a una cara lateral del perfil, no al extremo' };
  const sign = normal[ni] >= 0 ? 1 : -1;
  const ax = A.axis;
  const ai = axisIndex(ax);
  const t = otherAxis(ax, n);
  const ti = axisIndex(t);
  let pos = hit[ai] - A.start[ai];

  // pieza de enfrente
  let best: RawMember | null = null;
  let bestDist = Infinity;
  for (const B of members) {
    if (B.key === A.key || B.axis !== ax) continue;
    const pB = cat.profiles.find((p) => p.id === B.profileId)!;
    const d = (B.start[ni] - A.start[ni]) * sign;
    if (d <= (extOf(A, pA)[n] + extOf(B, pB)[n]) / 2 + 1) continue;
    const [b0, b1] = rangeOn(B, pB, ax);
    const abs = A.start[ai] + pos;
    if (abs < b0 || abs > b1) continue;
    const [t0, t1] = rangeOn(B, pB, t);
    if (A.start[ti] < t0 - 0.5 || A.start[ti] > t1 + 0.5) continue;
    if (d < bestDist) {
      bestDist = d;
      best = B;
    }
  }

  // imán: centro de A, extremos de A (a ras), piezas existentes con el mismo eje de posición, grilla
  const half = extOf({ axis: n, widthAxis: ax }, pA)[ax] / 2;
  const targets: number[] = [A.length / 2, half, A.length - half];
  for (const m of members) {
    if (m.key === A.key || m.axis === ax) continue;
    targets.push(m.start[ai] - A.start[ai]);
  }
  const near = targets.filter((x) => Math.abs(x - pos) < SNAP_DIST).sort((x, y) => Math.abs(x - pos) - Math.abs(y - pos))[0];
  pos = near ?? Math.round(pos / SNAP_GRID) * SNAP_GRID;

  if (!best || forceFree) {
    const def: Omit<ExtraMember, 'id'> = { a: A.key, b: '', dir: n, pos, offset: 0, profileId: null, orientation: 'canto', kind: 'libre', sign: sign as 1 | -1, length: freeLength };
    const g = resolveFree({ ...def, id: 'preview' }, members, cat, spec, 'Nuevo perfil');
    if ('error' in g) return g;
    def.pos = Math.min(g.posMax, Math.max(g.posMin, pos));
    return { def, geometry: g, targetKey: '' };
  }

  const def: Omit<ExtraMember, 'id'> = { a: A.key, b: best.key, dir: n, pos, offset: 0, profileId: null, orientation: 'canto' };
  const g = resolveBridge({ ...def, id: 'preview' }, members, cat, spec, 'Nuevo perfil');
  if ('error' in g) return g;
  def.pos = Math.min(g.posMax, Math.max(g.posMin, pos));
  return { def, geometry: g, targetKey: best.key };
}

/** Candidato de perfil vertical parado sobre (o colgado bajo) una tabla. */
export function findPanelPostCandidate(panel: Panel, hit: Vec3, normal: Vec3, members: RawMember[], cat: Catalog, profileId: string, freeLength = DEFAULT_FREE_LENGTH): BridgeCandidate | { error: string } {
  if (Math.abs(normal[2]) < 0.7) return { error: 'apuntá a la cara de arriba o de abajo de la tabla' };
  const sign: 1 | -1 = normal[2] > 0 ? 1 : -1;
  const p = cat.profiles.find((x) => x.id === profileId) ?? cat.profiles[0];
  const ext = extOf({ axis: 'z', widthAxis: 'x' }, p);
  let pos = hit[0] - panel.min[0];
  let off = hit[1] - panel.min[1];
  const snap = (v: number, targets: number[]) => {
    const near = targets.filter((x) => Math.abs(x - v) < 25).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
    return near ?? Math.round(v / SNAP_GRID) * SNAP_GRID;
  };
  const vert = members.filter((m) => m.axis === 'z');
  pos = snap(pos, [ext.x / 2, panel.size[0] - ext.x / 2, panel.size[0] / 2, ...vert.map((m) => m.start[0] - panel.min[0])]);
  off = snap(off, [ext.y / 2, panel.size[1] - ext.y / 2, panel.size[1] / 2, ...vert.map((m) => m.start[1] - panel.min[1])]);
  const def: Omit<ExtraMember, 'id'> = { a: panel.key, b: '', dir: 'z', pos, offset: off, profileId: p.id, orientation: 'canto', kind: 'libre', sign, length: freeLength, base: 'tabla' };
  const g = resolveFree({ ...def, id: 'preview' }, members, cat, { method: 'tornillo-axial', bracketType: 'ninguna', bracketCount: 0 }, 'Nuevo perfil', { panels: [panel] });
  if ('error' in g) return g;
  def.pos = g.member.start[0] - panel.min[0];
  def.offset = g.member.start[1] - panel.min[1];
  return { def, geometry: g, targetKey: '' };
}

export const unitVec = unit;
