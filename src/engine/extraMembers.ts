import { applyPanelShape } from './panelShape';
import type { Axis, Catalog, ExtraMember, ExtraPanel, Joint, JointSpec, Member, Panel, PanelLook, PanelPlane, EdgeKey, ProfileModel, Vec3, Warning } from '../domain/types';
import { AXES, axisIndex, otherAxis, planeAxes, sectionExtents, unit } from '../domain/geometry';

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
  /** nivel del piso (abajo de las patas) y el pie que llevan, para las patas sueltas */
  floor?: { z: number; end: RawMember['ends'][0]; type?: FootType; heights?: Record<FootType, number> };
}

/** Contorno rectangular alineado a los ejes (tabla común guardada como contorno). */
export function isRectOutline(pts: [number, number][]) {
  if (pts.length !== 4) return false;
  const xs = new Set(pts.map((p) => Math.round(p[0] * 10)));
  const ys = new Set(pts.map((p) => Math.round(p[1] * 10)));
  return xs.size === 2 && ys.size === 2;
}

/** Pieza suelta: posición propia, no depende de otra pieza. */
export function resolveFixed(def: ExtraMember, members: RawMember[], cat: Catalog, label: string, ctx: ExtraCtx = {}): BridgeGeometry | { error: string } {
  const p = cat.profiles.find((x) => x.id === def.profileId) ?? cat.profiles[0];
  if (!p || !def.start) return { error: 'pieza sin posición' };
  const axis = def.dir;
  const start = [...def.start] as Vec3;
  let length = Math.max(5, def.length ?? DEFAULT_FREE_LENGTH);
  // los extremos que estaban "a tope" quedan libres hasta que vuelvan a tocar algo
  const loose = { kind: 'libre' as const, cap: !!ctx.endCaps, covered: false };
  const ends = (def.ends ?? [loose, loose]).map((e) => (e.kind === 'tope' || e.kind === 'oculto' ? { ...loose } : { ...e })) as RawMember['ends'];
  let role = def.role ?? 'refuerzo';
  // apoyada en el suelo (o marcada "llega al piso"): es pata y lleva su pie (el propio o el general);
  // el extremo de arriba queda donde está
  if (axis === 'z' && (def.to === FLOOR || (!def.to && Math.abs(start[2]) < 0.5))) {
    const ft = footOf(def, ctx, members);
    const top = start[2] + length;
    if (top - ft.z > 5) {
      start[2] = ft.z;
      length = top - ft.z;
      ends[0] = ft.end;
      role = 'pata';
    }
  }
  const widthAxis = def.widthAxis && def.widthAxis !== axis ? def.widthAxis : axis === 'x' ? 'y' : 'x';
  const member: RawMember = { key: `extra-${def.id}`, role, label: def.label ?? label, profileId: p.id, axis, start, length, widthAxis, optional: true, group: def.group ?? 'Agregados', ends };
  return { member, joints: [], posMin: 0, posMax: 0, length };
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

/**
 * Perfil que "cierra" el extremo de la pieza A: va perpendicular a A, pegado
 * a su cara cortada, a ras del borde exterior de A. A queda a tope contra el
 * costado del perfil nuevo (unión: tornillo a través del nuevo al extremo de A).
 */
export function resolveEndCap(def: ExtraMember, members: RawMember[], cat: Catalog, spec: JointSpec, label: string, ctx: ExtraCtx = {}): BridgeGeometry | { error: string } {
  const A = members.find((m) => m.key === def.a);
  if (!A) return { error: 'la pieza de referencia ya no existe' };
  if (def.dir === A.axis) return { error: 'el perfil nuevo tiene que ir perpendicular a la pieza' };
  const pA = cat.profiles.find((p) => p.id === A.profileId)!;
  const pN = cat.profiles.find((p) => p.id === (def.profileId ?? A.profileId)) ?? pA;
  const L = Math.max(5, def.length ?? DEFAULT_FREE_LENGTH);
  const endIdx = def.end ?? 1;
  const s0 = endIdx === 1 ? 1 : -1; // hacia afuera del extremo
  const n0 = A.axis;
  const i0 = axisIndex(n0);
  const a1 = def.dir;
  const i1 = axisIndex(a1);
  const t = otherAxis(n0, a1);
  const it = axisIndex(t);
  const s1 = def.sign ?? 1;
  const widthAxis: Axis = def.orientation === 'plano' ? t : n0;
  const extN = extOf({ axis: a1, widthAxis }, pN);
  const extA = extOf(A, pA);
  const face = A.start[i0] + (endIdx === 1 ? A.length : 0);
  const start: Vec3 = [0, 0, 0];
  start[i0] = face + (s0 * extN[n0]) / 2;
  // a ras del borde exterior de A (del lado contrario al que crece)
  const edge = A.start[i1] - (s1 * extA[a1]) / 2;
  start[i1] = s1 > 0 ? edge : edge - L;
  start[it] = A.start[it] + def.offset;
  const key = `extra-${def.id}`;
  const freeEnd = { kind: 'libre' as const, cap: !!ctx.endCaps, covered: false };
  const member: RawMember = { key, role: 'refuerzo', label, profileId: pN.id, axis: a1, start, length: L, widthAxis, optional: true, group: 'Agregados', ends: [{ ...freeEnd }, { ...freeEnd }] };
  // el extremo de A deja de estar a la vista
  A.ends[endIdx] = { kind: 'tope', cap: false, covered: false };
  const point: Vec3 = [...A.start];
  point[i0] = face;
  const dir: Vec3 = [0, 0, 0];
  dir[i0] = s0;
  const joints: RawJoint[] = [{ key: `j-${key}-a`, group: 'agregado', label: `${A.label} → agregado`, a: key, b: A.key, bEnd: endIdx, direction: dir, point, spec: { ...spec } }];
  return { member, joints, posMin: 0, posMax: 0, length: L };
}

export type FootType = 'nivelador' | 'tapon' | 'ninguno';

/** Pie de una pata que llega al piso: el propio de la pieza o el general. Devuelve dónde arranca el perfil y su extremo de abajo. */
export function footOf(def: Pick<ExtraMember, 'foot'>, ctx: ExtraCtx, members: RawMember[]): { z: number; end: RawMember['ends'][0] } {
  const f = ctx.floor;
  if (!f) return { z: floorZ(members), end: { kind: 'libre', cap: !!ctx.endCaps, covered: false } };
  if (!def.foot || !f.heights) return { z: f.z, end: { ...f.end } };
  const end: RawMember['ends'][0] = def.foot === 'ninguno' ? { kind: 'libre', cap: !!ctx.endCaps, covered: false } : { kind: def.foot, cap: false, covered: false };
  return { z: f.heights[def.foot], end };
}

/** `to` especial: el perfil vertical llega al piso, como las patas. */
export const FLOOR = '@piso';

/** Nivel de apoyo de las patas del mueble (abajo de su perfil). */
export function floorZ(members: RawMember[]): number {
  const legs = members.filter((m) => m.role === 'pata' && m.axis === 'z');
  return legs.length ? Math.min(...legs.map((m) => m.start[2])) : 0;
}

/**
 * "Estirar hasta": el extremo libre llega a la cara de la pieza `def.to`.
 * Devuelve el largo, o null si esa pieza no está en la dirección del perfil.
 */
export function reachLength(axis: Axis, base: number, sign: 1 | -1, toKey: string, members: RawMember[], cat: Catalog): number | null {
  const M = members.find((m) => m.key === toKey);
  if (!M) return null;
  const pM = cat.profiles.find((p) => p.id === M.profileId)!;
  const [m0, m1] = rangeOn(M, pM, axis);
  const L = sign > 0 ? m0 - base : base - m1;
  return L > 5 ? L : null;
}

/** Ajusta el perfil libre a su "hasta" (largo + unión con esa pieza). */
function applyReach(def: ExtraMember, g: BridgeGeometry, members: RawMember[], cat: Catalog, spec: JointSpec, sign: 1 | -1, ctx?: ExtraCtx): BridgeGeometry {
  if (!def.to) return g;
  const m = g.member;
  const i = axisIndex(m.axis);
  const base = sign > 0 ? m.start[i] : m.start[i] + m.length;
  if (def.to === FLOOR) {
    // pata: baja hasta el mismo nivel que las patas del mueble (y lleva su mismo pie)
    const ft = ctx ? footOf(def, ctx, members) : { z: floorZ(members), end: null };
    const fz = ft.z;
    if (m.axis !== 'z' || sign > 0 || base - fz < 5) return g;
    const start: Vec3 = [...m.start];
    start[2] = fz;
    const ends = [ft.end ? { ...ft.end } : { ...m.ends[0] }, { ...m.ends[1] }] as RawMember['ends'];
    return { ...g, member: { ...m, role: 'pata', start, length: base - fz, ends }, length: base - fz };
  }
  const L = reachLength(m.axis, base, sign, def.to, members, cat);
  if (L == null) return g;
  const start: Vec3 = [...m.start];
  start[i] = sign > 0 ? base : base - L;
  const endIdx: 0 | 1 = sign > 0 ? 1 : 0;
  const ends = [{ ...m.ends[0] }, { ...m.ends[1] }] as RawMember['ends'];
  ends[endIdx] = { kind: 'tope', cap: false, covered: false };
  const point: Vec3 = [...start];
  point[i] = sign > 0 ? base + L : base - L;
  const dir: Vec3 = [0, 0, 0];
  dir[i] = sign;
  const M = members.find((x) => x.key === def.to)!;
  const joint: RawJoint = { key: `j-${m.key}-to`, group: 'agregado', label: `Agregado → ${M.label}`, a: M.key, b: m.key, bEnd: endIdx, direction: dir, point, spec: { ...spec } };
  return { ...g, member: { ...m, start, length: L, ends }, joints: [...g.joints, joint], length: L };
}

/**
 * Perfil nuevo vertical que baja: llega solo hasta el piso (queda como pata). Si no hay piso abajo,
 * queda como estaba (y sin "hasta").
 */
function autoFloor(def: Omit<ExtraMember, 'id'>, g: BridgeGeometry, members: RawMember[], cat: Catalog, spec: JointSpec): BridgeGeometry {
  if (g.member.axis !== 'z' || (def.sign ?? 1) > 0 || def.to) return g;
  const r = applyReach({ ...def, id: 'preview', to: FLOOR }, g, members, cat, spec, -1);
  if (r === g) return g;
  def.to = FLOOR;
  return r;
}

/** Nada atraviesa el piso: lo que baja se corta en el piso (o, si es una pieza suelta, se sube hasta él). */
function clampFloor(g: BridgeGeometry, move: boolean): BridgeGeometry {
  const m = g.member;
  if (m.axis !== 'z') return g;
  // el suelo (z = 0): las patas con nivelador o tapón arrancan más arriba, pero una pieza cruda puede apoyar en el suelo
  const fz = 0;
  if (m.start[2] >= fz - 0.5) return g;
  const start: Vec3 = [...m.start];
  start[2] = fz;
  if (move) return { ...g, member: { ...m, start } };
  const top = m.start[2] + m.length;
  if (top - fz < 5) return g;
  return { ...g, member: { ...m, start, length: top - fz }, length: top - fz };
}

/** Perfil que sale de otra pieza y, con su largo, justo llega al piso (al nivel de las patas o al suelo): lleva el pie. */
function landOnFloor(def: ExtraMember, g: BridgeGeometry, members: RawMember[], ctx: ExtraCtx): BridgeGeometry {
  const m = g.member;
  if (m.axis !== 'z' || def.to || !ctx.floor) return g;
  const ft = footOf(def, ctx, members);
  const z0 = m.start[2];
  if (Math.abs(z0 - ctx.floor.z) > 1 && Math.abs(z0 - ft.z) > 1 && Math.abs(z0) > 0.5) return g;
  const top = z0 + m.length;
  if (top - ft.z < 5) return g;
  const start: Vec3 = [m.start[0], m.start[1], ft.z];
  return { ...g, member: { ...m, start, length: top - ft.z, role: 'pata', ends: [{ ...ft.end }, { ...m.ends[1] }] }, length: top - ft.z };
}

export function resolveExtra(def: ExtraMember, members: RawMember[], cat: Catalog, spec: JointSpec, label: string, ctx: ExtraCtx = {}) {
  if (def.kind === 'fijo') {
    const g = resolveFixed(def, members, cat, label, ctx);
    return 'error' in g ? g : clampFloor(g, true);
  }
  if (def.kind === 'extremo') {
    const g = resolveEndCap(def, members, cat, spec, label, ctx);
    return 'error' in g ? g : clampFloor(landOnFloor(def, applyReach(def, g, members, cat, spec, def.sign ?? 1, ctx), members, ctx), false);
  }
  if (def.kind === 'libre') {
    const g = resolveFree(def, members, cat, spec, label, ctx);
    return 'error' in g ? g : clampFloor(landOnFloor(def, applyReach(def, g, members, cat, spec, def.sign ?? 1, ctx), members, ctx), false);
  }
  return resolveBridge(def, members, cat, spec, label);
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

type Rng = [number, number];
interface SideInfo {
  key: string;
  inner: number; // cara que mira al vano
  center: number;
  outer: number;
  interior: boolean; // del otro lado sigue habiendo estructura (p. ej. un divisor)
}
export interface PanelRegion {
  z: number; // cara superior de los perfiles límite
  slot: ProfileModel; // perfil cuyas ranuras se usan para calar
  inner: { x: Rng; y: Rng };
  sides: { x0: SideInfo | null; x1: SideInfo | null; y0: SideInfo | null; y1: SideInfo | null };
  bounds: string[];
}

/**
 * Región de una tabla a partir de los perfiles que la limitan. Con dos perfiles
 * paralelos el vano queda entre sus caras interiores; con uno solo, el lado
 * contrario queda abierto y llega hasta el final de los perfiles perpendiculares.
 * `hint` es un punto (x, y) dentro de la zona buscada, para desempatar.
 */
export function panelRegion(bounds: string[], hint: [number, number] | undefined, members: RawMember[], cat: Catalog): PanelRegion | { error: string } {
  const pr = (m: RawMember) => cat.profiles.find((x) => x.id === m.profileId)!;
  const all = bounds.map((k) => members.find((m) => m.key === k)).filter((m): m is RawMember => !!m && m.axis !== 'z');
  if (!all.length) return { error: 'los perfiles límite ya no existen o son verticales' };
  const z = rangeOn(all[0], pr(all[0]), 'z')[1];
  const L = all.filter((m) => Math.abs(rangeOn(m, pr(m), 'z')[1] - z) < 1);
  const pool = members.filter((m) => m.axis !== 'z' && Math.abs(rangeOn(m, pr(m), 'z')[1] - z) < 1);
  const X = L.filter((m) => m.axis === 'x');
  const Y = L.filter((m) => m.axis === 'y');
  const info = (m: RawMember, dir: 'x' | 'y', facing: 1 | -1): SideInfo => {
    const r = rangeOn(m, pr(m), dir);
    return { key: m.key, inner: facing > 0 ? r[1] : r[0], outer: facing > 0 ? r[0] : r[1], center: (r[0] + r[1]) / 2, interior: false };
  };
  const along = (dir: 'x' | 'y', bounders: RawMember[], others: RawMember[], hc?: number): { r: Rng; lo: SideInfo | null; hi: SideInfo | null } | null => {
    const rr = (m: RawMember) => rangeOn(m, pr(m), dir);
    const c = (m: RawMember) => (rr(m)[0] + rr(m)[1]) / 2;
    if (bounders.length >= 2) {
      const s = [...bounders].sort((p, q) => c(p) - c(q));
      const lo = info(s[0], dir, 1);
      const hi = info(s[s.length - 1], dir, -1);
      return { r: [lo.inner, hi.inner], lo, hi };
    }
    const oMin = others.length ? Math.min(...others.map((m) => rr(m)[0])) : NaN;
    const oMax = others.length ? Math.max(...others.map((m) => rr(m)[1])) : NaN;
    if (bounders.length === 1) {
      if (!others.length) return null;
      const a = bounders[0];
      const up = hc !== undefined ? hc > c(a) : oMax - c(a) >= c(a) - oMin;
      if (up) {
        const lo = info(a, dir, 1);
        return { r: [lo.inner, oMax], lo, hi: null };
      }
      const hi = info(a, dir, -1);
      return { r: [oMin, hi.inner], lo: null, hi };
    }
    if (!others.length) return null;
    return { r: [oMin, oMax], lo: null, hi: null };
  };
  const ry = along('y', X, Y, hint?.[1]);
  const rx = along('x', Y, X, hint?.[0]);
  if (!rx || !ry) return { error: 'con esos perfiles no se puede cerrar un rectángulo: elegí al menos dos que se crucen o dos paralelos' };
  if (rx.r[1] - rx.r[0] < 20 || ry.r[1] - ry.r[0] < 20) return { error: 'el espacio entre esos perfiles es demasiado chico' };
  // ¿del otro lado del perfil límite sigue el mueble? (entonces la tabla apoyada llega sólo hasta su eje)
  const beyond = (sd: SideInfo | null, dir: 'x' | 'y', out: 1 | -1, across: Rng) => {
    if (!sd) return;
    const od = dir === 'x' ? 'y' : 'x';
    sd.interior = pool.some((m) => {
      if (m.key === sd.key) return false;
      const r = rangeOn(m, pr(m), dir);
      const o = rangeOn(m, pr(m), od);
      const ov = Math.min(o[1], across[1]) - Math.max(o[0], across[0]);
      return ov > 5 && (out > 0 ? r[1] > sd.outer + 5 : r[0] < sd.outer - 5);
    });
  };
  beyond(rx.lo, 'x', -1, ry.r);
  beyond(rx.hi, 'x', 1, ry.r);
  beyond(ry.lo, 'y', -1, rx.r);
  beyond(ry.hi, 'y', 1, rx.r);
  return { z, slot: pr(L[0]), inner: { x: rx.r, y: ry.r }, sides: { x0: rx.lo, x1: rx.hi, y0: ry.lo, y1: ry.hi }, bounds: L.map((m) => m.key) };
}

/**
 * Perfiles que limitan el vano al que mira la cara de `aKey` (lado `side` del
 * eje transversal), cerca de `at` sobre su eje: la pieza paralela de enfrente
 * (si existe) y las perpendiculares más cercanas a cada lado que entran al vano.
 */
export function autoBounds(aKey: string, side: 1 | -1, at: number, members: RawMember[], cat: Catalog): { bounds: string[]; hint: [number, number] } | null {
  const A = members.find((m) => m.key === aKey);
  if (!A || A.axis === 'z') return null;
  const pr = (m: RawMember) => cat.profiles.find((x) => x.id === m.profileId)!;
  const top = rangeOn(A, pr(A), 'z')[1];
  const pool = members.filter((m) => m.axis !== 'z' && Math.abs(rangeOn(m, pr(m), 'z')[1] - top) < 1);
  const ax = A.axis;
  const p: Axis = ax === 'x' ? 'y' : 'x';
  const rA = rangeOn(A, pr(A), p);
  const qA = rangeOn(A, pr(A), ax);
  const faceA = side > 0 ? rA[1] : rA[0];
  let left: RawMember | null = null;
  let right: RawMember | null = null;
  let lv = -Infinity;
  let rv = Infinity;
  let far = side > 0 ? -Infinity : Infinity;
  for (const m of pool) {
    if (m.axis !== p) continue;
    const r = rangeOn(m, pr(m), p);
    const enters = side > 0 ? r[0] <= faceA + 1 && r[1] >= faceA + 20 : r[1] >= faceA - 1 && r[0] <= faceA - 20;
    if (!enters) continue;
    const q = rangeOn(m, pr(m), ax);
    if (q[1] < qA[0] - 1 || q[0] > qA[1] + 1) continue;
    if (q[1] <= at + 0.5 && q[1] > lv) {
      lv = q[1];
      left = m;
    }
    if (q[0] >= at - 0.5 && q[0] < rv) {
      rv = q[0];
      right = m;
    }
  }
  for (const m of [left, right]) if (m) far = side > 0 ? Math.max(far, rangeOn(m, pr(m), p)[1]) : Math.min(far, rangeOn(m, pr(m), p)[0]);
  let B: RawMember | null = null;
  let bd = Infinity;
  for (const m of pool) {
    if (m.key === A.key || m.axis !== ax) continue;
    const [a0, a1] = rangeOn(m, pr(m), ax);
    if (at < a0 - 1 || at > a1 + 1) continue;
    const r = rangeOn(m, pr(m), p);
    const d = side > 0 ? r[0] - faceA : faceA - r[1];
    if (d > 1 && d < bd) {
      bd = d;
      B = m;
    }
  }
  // la pieza de enfrente tiene que estar al alcance de las perpendiculares
  if (B && (left || right)) {
    const fb = side > 0 ? rangeOn(B, pr(B), p)[0] : rangeOn(B, pr(B), p)[1];
    if (side > 0 ? fb > far + 1 : fb < far - 1) B = null;
  }
  const bounds = [A, B, left, right].filter((m): m is RawMember => !!m).map((m) => m.key);
  if (bounds.length < 2) return null;
  const hint: [number, number] = [0, 0];
  hint[ax === 'x' ? 0 : 1] = at;
  hint[ax === 'x' ? 1 : 0] = faceA + side * 30;
  return { bounds, hint };
}

/** Recortes para los perfiles verticales que atraviesan la tabla (p. ej. patas). */
function verticalNotches(members: RawMember[], cat: Catalog, bx: Rng, by: Rng, z0: number, T: number) {
  const notches: { min: [number, number]; max: [number, number] }[] = [];
  for (const m of members) {
    if (m.axis !== 'z') continue;
    const pm = cat.profiles.find((x) => x.id === m.profileId)!;
    const zr = rangeOn(m, pm, 'z');
    if (zr[1] <= z0 + 0.5 || zr[0] >= z0 + T - 0.5) continue;
    const xr = rangeOn(m, pm, 'x');
    const yr = rangeOn(m, pm, 'y');
    const nx: Rng = [Math.max(bx[0], xr[0] - 1), Math.min(bx[1], xr[1] + 1)];
    const ny: Rng = [Math.max(by[0], yr[0] - 1), Math.min(by[1], yr[1] + 1)];
    if (nx[1] - nx[0] > 0.5 && ny[1] - ny[0] > 0.5) notches.push({ min: [nx[0], ny[0]], max: [nx[1], ny[1]] });
  }
  return notches;
}

/** Punto dentro de un polígono (regla par-impar). */
export function pointInPolygon(p: [number, number], poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function rectTouchesPolygon(n: { min: [number, number]; max: [number, number] }, poly: [number, number][]): boolean {
  const corners: [number, number][] = [n.min, [n.max[0], n.min[1]], n.max, [n.min[0], n.max[1]], [(n.min[0] + n.max[0]) / 2, (n.min[1] + n.max[1]) / 2]];
  if (corners.some((c) => pointInPolygon(c, poly))) return true;
  return poly.some((p) => p[0] > n.min[0] && p[0] < n.max[0] && p[1] > n.min[1] && p[1] < n.max[1]);
}

/** Recorta el rectángulo para que no se meta en otras tablas a la misma altura (se pierde el menor pedazo). */
function clipAgainst(bx: Rng, by: Rng, z0: number, T: number, others: Panel[]) {
  for (const o of others) {
    if (o.min[2] >= z0 + T - 0.5 || o.min[2] + o.size[2] <= z0 + 0.5) continue;
    const ox: Rng = [o.min[0], o.min[0] + o.size[0]];
    const oy: Rng = [o.min[1], o.min[1] + o.size[1]];
    const ix = Math.min(bx[1], ox[1]) - Math.max(bx[0], ox[0]);
    const iy = Math.min(by[1], oy[1]) - Math.max(by[0], oy[0]);
    if (ix <= 0.5 || iy <= 0.5) continue;
    const W = bx[1] - bx[0];
    const H = by[1] - by[0];
    const opts: { loss: number; apply: () => void }[] = [];
    if (ox[0] > bx[0] + 1) opts.push({ loss: (bx[1] - ox[0]) * H, apply: () => (bx[1] = ox[0]) });
    if (ox[1] < bx[1] - 1) opts.push({ loss: (ox[1] - bx[0]) * H, apply: () => (bx[0] = ox[1]) });
    if (oy[0] > by[0] + 1) opts.push({ loss: (by[1] - oy[0]) * W, apply: () => (by[1] = oy[0]) });
    if (oy[1] < by[1] - 1) opts.push({ loss: (oy[1] - by[0]) * W, apply: () => (by[0] = oy[1]) });
    opts.sort((a, b) => a.loss - b.loss)[0]?.apply();
  }
}


/**
 * Calado automático: un borde de una tabla calada que queda contra la cara de un
 * perfil (al estirarla o moverla), con una ranura a la altura de la lengüeta,
 * recibe su lengüeta. Acostada: todos los bordes; parada: sólo los laterales
 * (los de arriba y abajo, si se pidió `tongueEdges: 'todos'`).
 */
function autoTongues(d: ExtraPanel, P: PanelPlane, iu: number, iv: number, ni: number, tn: Rng, members: RawMember[], cat: Catalog): NonNullable<PanelPlane['tongues']> {
  const out: NonNullable<PanelPlane['tongues']> = {};
  const mode = d.tongueEdges ?? 'auto';
  if (mode === 'manual') return out;
  const tc = (tn[0] + tn[1]) / 2;
  const tw = tn[1] - tn[0];
  const edges: { k: 'u0' | 'u1' | 'v0' | 'v1'; e: number; a: number; c: number; sgn: 1 | -1; along: Rng }[] = [
    { k: 'u0', e: iu, a: iv, c: P.u[0], sgn: -1, along: P.v },
    { k: 'u1', e: iu, a: iv, c: P.u[1], sgn: 1, along: P.v },
    { k: 'v0', e: iv, a: iu, c: P.v[0], sgn: -1, along: P.u },
    { k: 'v1', e: iv, a: iu, c: P.v[1], sgn: 1, along: P.u },
  ];
  for (const ed of edges) {
    // parada: arriba / abajo (borde perpendicular a z) sólo si se pidió
    if (P.normal !== 'z' && ed.e === 2 && mode !== 'todos') continue;
    for (const m of members) {
      if (axisIndex(m.axis) !== ed.a) continue;
      const pr = cat.profiles.find((q) => q.id === m.profileId);
      if (!pr) continue;
      const re = rangeOn(m, pr, AXES[ed.e]);
      const face = ed.sgn < 0 ? re[1] : re[0];
      const gap = ed.sgn < 0 ? ed.c - face : face - ed.c;
      if (gap < -0.05 || gap > 1.5) continue;
      const ra = rangeOn(m, pr, AXES[ed.a]);
      if (ra[0] > ed.along[0] + 1 || ra[1] < ed.along[1] - 1) continue;
      // ranura de esa cara a la altura de la lengüeta
      const w = extOf(m, pr)[AXES[ni]];
      const cnt = Math.max(1, Math.round(w / pr.module));
      const ok = Array.from({ length: cnt }, (_, q) => m.start[ni] + (q - (cnt - 1) / 2) * pr.module).some((sc) => Math.abs(sc - tc) <= Math.max(0.1, (pr.slot.opening - tw) / 2 + 0.05));
      if (!ok || tw > pr.slot.opening + 0.01) continue;
      const e = Math.max(2, Math.min(8, pr.slot.innerDepth - 1));
      out[ed.k] = Math.round((gap + e) * 100) / 100;
      break;
    }
  }
  return out;
}

/** Cara de arriba (máximo sobre la normal) de los perfiles contra los que apoya algún borde de la tabla. */
function profileFaceTop(P: PanelPlane, iu: number, iv: number, ni: number, members: RawMember[], cat: Catalog, tn: Rng): number | null {
  let top: number | null = null;
  for (const k of ['u0', 'u1', 'v0', 'v1'] as const) {
    const e = k[0] === 'u' ? iu : iv;
    const a = k[0] === 'u' ? iv : iu;
    const c = k[0] === 'u' ? P.u[+k[1]] : P.v[+k[1]];
    const sgn = k[1] === '0' ? -1 : 1;
    const along = k[0] === 'u' ? P.v : P.u;
    for (const m of members) {
      if (axisIndex(m.axis) !== a) continue;
      const pr = cat.profiles.find((q) => q.id === m.profileId);
      if (!pr) continue;
      const re = rangeOn(m, pr, AXES[e]);
      const gap = sgn < 0 ? c - re[1] : re[0] - c;
      if (gap < -0.6 || gap > 1.5) continue;
      const ra = rangeOn(m, pr, AXES[a]);
      if (!(ra[0] < along[1] - 1 && ra[1] > along[0] + 1)) continue;
      const rn = rangeOn(m, pr, AXES[ni]);
      // sólo perfiles a la altura de la lengüeta (no los de otro nivel que pasan por el mismo borde)
      if (rn[0] > tn[1] - 0.1 || rn[1] < tn[0] + 0.1) continue;
      if (top == null || rn[1] > top) top = rn[1];
    }
  }
  return top;
}

/** ¿El borde k de la tabla sigue apoyado contra la cara de algún perfil paralelo a ese borde? */
function edgeTouches(k: 'u0' | 'u1' | 'v0' | 'v1', P: PanelPlane, iu: number, iv: number, members: RawMember[], cat: Catalog, tn?: Rng, ni?: number): boolean {
  const e = k[0] === 'u' ? iu : iv;
  const a = k[0] === 'u' ? iv : iu;
  const c = k[0] === 'u' ? P.u[+k[1]] : P.v[+k[1]];
  const sgn = k[1] === '0' ? -1 : 1;
  const along = k[0] === 'u' ? P.v : P.u;
  return members.some((m) => {
    if (axisIndex(m.axis) !== a) return false;
    const pr = cat.profiles.find((q) => q.id === m.profileId);
    if (!pr) return false;
    const re = rangeOn(m, pr, AXES[e]);
    const gap = sgn < 0 ? c - re[1] : re[0] - c;
    if (gap < -0.6 || gap > 1.5) return false;
    const ra = rangeOn(m, pr, AXES[a]);
    if (tn && ni != null) {
      const rn = rangeOn(m, pr, AXES[ni]);
      if (rn[0] > tn[1] - 0.1 || rn[1] < tn[0] + 0.1) return false;
    }
    return ra[0] < along[1] - 1 && ra[1] > along[0] + 1;
  });
}

/** Tramo del borde que tocan los perfiles (a lo largo del borde): la lengüeta sólo va ahí. null = ninguno. */
function edgeCover(k: 'u0' | 'u1' | 'v0' | 'v1', P: PanelPlane, iu: number, iv: number, members: RawMember[], cat: Catalog, tn?: Rng, ni?: number): Rng | null {
  const e = k[0] === 'u' ? iu : iv;
  const a = k[0] === 'u' ? iv : iu;
  const c = k[0] === 'u' ? P.u[+k[1]] : P.v[+k[1]];
  const sgn = k[1] === '0' ? -1 : 1;
  const along = k[0] === 'u' ? P.v : P.u;
  let lo = Infinity;
  let hi = -Infinity;
  for (const m of members) {
    if (axisIndex(m.axis) !== a) continue;
    const pr = cat.profiles.find((q) => q.id === m.profileId);
    if (!pr) continue;
    const re = rangeOn(m, pr, AXES[e]);
    const gap = sgn < 0 ? c - re[1] : re[0] - c;
    if (gap < -0.6 || gap > 1.5) continue;
    if (tn && ni != null) {
      const rn = rangeOn(m, pr, AXES[ni]);
      if (rn[0] > tn[1] - 0.1 || rn[1] < tn[0] + 0.1) continue;
    }
    const ra = rangeOn(m, pr, AXES[a]);
    if (!(ra[0] < along[1] - 1 && ra[1] > along[0] + 1)) continue;
    lo = Math.min(lo, ra[0]);
    hi = Math.max(hi, ra[1]);
  }
  return lo < hi ? [Math.max(along[0], lo), Math.min(along[1], hi)] : null;
}

/** Tablas agregadas (estantes, bases): apoyadas sobre los perfiles límite o caladas en sus ranuras. */
/** separación vidrio–perfil según el apoyo elegido para la tabla */
export function extraGlassGap(d: Pick<ExtraPanel, 'glass'>): number {
  const s = d.glass?.support ?? 'adhesivo';
  return s === 'ninguno' ? 0 : s === 'ranura' ? 5 : s === 'acceso' ? Math.max(1, d.glass?.gap ?? 3) : 2;
}

export function resolveExtraPanels(defs: ExtraPanel[], members: RawMember[], cat: Catalog, look: PanelLook, defaultMaterial: string, warnings: Warning[], firstIndex: number, hardware?: { itemId: string; qty: number; jointId: null; reason: string }[], existing: Panel[] = [], defaultEdgeRadius = 2, lookOf?: (d: ExtraPanel) => PanelLook): Panel[] {
  const out: Panel[] = [];
  const shaped = (d: ExtraPanel) => {
    // forma en planta y perfil del canto de la tabla recién agregada
    const k = out.length - 1;
    if (k >= 0 && out[k].key === `tabla-extra-${d.id}`) out[k] = applyPanelShape(out[k], d);
  };
  /** redondeo de aristas: el de la tabla, o el general (Terminación); vidrio siempre 1 mm */
  const radius = (d: ExtraPanel, T: number, glass: boolean) => (glass ? 1 : Math.max(0, Math.min(d.edgeRadius ?? defaultEdgeRadius, T / 2 - 0.5)));
  const lookFor = (d: ExtraPanel) => {
    const materialId = d.materialId ?? defaultMaterial;
    const mat = cat.surfaces.find((x) => x.id === materialId);
    let lk = look;
    if (lookOf) lk = lookOf(d);
    else if (d.materialId && mat) {
      const c = mat.color ?? look.coreColor;
      const face: PanelLook['face'] = mat.factoryFace === 'fenolico' ? { type: 'fenolico', species: null, color: '#5b3a24' } : mat.factoryFace === 'melamina' ? { type: 'melamina', species: null, color: c } : { type: 'natural', species: mat.species ?? null, color: c };
      lk = { core: mat.core ?? 'mdf', coreSpecies: mat.species ?? null, coreColor: c, plyThickness: mat.plyThickness ?? 1.5, face, edge: { type: 'visible', species: mat.species ?? null, color: c } };
    }
    return { materialId, mat, lk };
  };
  /** Tabla de forma libre: contorno marcado a mano, apoyada a la altura de la pieza `a`. */
  const freeShape = (d: ExtraPanel, i: number) => {
    const pts = d.outline!;
    const A = members.find((m) => m.key === d.a);
    let zTop = A ? rangeOn(A, cat.profiles.find((p) => p.id === A.profileId)!, 'z')[1] : d.z;
    // apoyada sobre otra tabla: la altura sale de esa tabla (o de su lengüeta), sin topes de goma
    const base = d.restOn ? [...existing, ...out].find((p) => p.key.split('~')[0] === d.restOn!.panel) : undefined;
    let onPanel = false;
    if (base) {
      const st = d.restOn!.edge ? base.inset?.strips.find((x) => x.edge === d.restOn!.edge) : undefined;
      zTop = st ? st.min[2] + st.size[2] : base.min[2] + base.size[2];
      onPanel = true;
    }
    if (zTop === undefined) {
      warnings.push({ severity: 'advertencia', code: 'tabla-agregada-invalida', message: `Tabla agregada ${i + 1}: no se sabe a qué altura va. No se incluye.`, refs: [] });
      return;
    }
    const { materialId, mat, lk } = lookFor(d);
    const isGlass = lk.core === 'vidrio' || lk.core === 'acrilico';
    const T = Math.max(3, d.thickness);
    if (isGlass && !A && !onPanel) {
      // vidrio puesto a mano: descansa sobre lo más alto que tenga justo debajo (perfil o tabla)
      // si está a menos de 12 mm; la altura guardada no tiene que coincidir exacto (proyectos viejos,
      // movidas a mano, cambio de tipo de apoyo)
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const tops = members
        .filter((m) => m.axis !== 'z')
        .flatMap((m) => {
          const pr = cat.profiles.find((p) => p.id === m.profileId);
          if (!pr) return [];
          const rx = rangeOn(m, pr, 'x');
          const ry = rangeOn(m, pr, 'y');
          return rx[1] > x0 && rx[0] < x1 && ry[1] > y0 && ry[0] < y1 ? [rangeOn(m, pr, 'z')[1]] : [];
        });
      for (const b of [...existing, ...out]) {
        if (b.normal || b.look.core === 'vidrio' || b.look.core === 'acrilico') continue;
        if (b.min[0] < x1 && b.min[0] + b.size[0] > x0 && b.min[1] < y1 && b.min[1] + b.size[1] > y0) tops.push(b.min[2] + b.size[2]);
      }
      const near = tops.filter((t) => t <= zTop! + 3 && t >= zTop! - 12);
      if (near.length) zTop = Math.max(...near);
    }
    const z0 = zTop + (isGlass && !d.restOn?.edge ? extraGlassGap(d) : 0);
    const bx: Rng = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
    const by: Rng = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
    const notches = verticalNotches(members, cat, bx, by, z0, T).filter((n) => rectTouchesPolygon(n, pts));
    out.push({
      id: `T${String(firstIndex + out.length + 1).padStart(2, '0')}`,
      key: `tabla-extra-${d.id}`,
      label: `${d.name ?? `Tabla agregada ${i + 1}`} ${mat?.name ?? ''} ${T} mm${isRectOutline(pts) ? '' : `, forma libre de ${pts.length} lados`}${notches.length ? ` (${notches.length} recortes para perfiles)` : ''}`.replace(/\s+/g, ' ').trim(),
      materialId,
      min: [bx[0], by[0], z0],
      size: [bx[1] - bx[0], by[1] - by[0], T],
      color: lk.face.color,
      look: lk,
      inset: null,
      edgeRadius: radius(d, T, isGlass),
      notches: notches.length ? notches : undefined,
      outline: pts.map((p) => [p[0], p[1]] as [number, number]),
    });
  };
  /** Tabla entre dos perfiles (en cualquier plano, también parada): medidas propias. */
  const planePanel = (d: ExtraPanel, i: number) => {
    const T = Math.max(3, d.thickness);
    const { materialId, mat, lk } = lookFor(d);
    const isGlass = lk.core === 'vidrio' || lk.core === 'acrilico';
    // vidrio acostado apoyado: queda levantado sobre sus apoyos de goma
    const Praw = d.plane!;
    // calada con la lengüeta a una altura dada (la de la ranura): el cuerpo se acomoda para contenerla
    const Tn = Math.max(3, d.thickness);
    const glassish = (() => { const lk0 = lookFor(d).lk; return lk0.core === 'vidrio' || lk0.core === 'acrilico'; })();
    let P0: PanelPlane = Praw;
    if (d.mount === 'calada' && glassish) {
      // vidrio calado: no se rebaja; entra entero, centrado en la ranura (aunque antes fuera una madera con lengüeta)
      const c = Praw.tongueAt != null ? Praw.tongueAt + (Praw.tongueMax ?? Math.min(Praw.tongueT ?? Tn, Tn)) / 2 : Praw.n0 + Tn / 2;
      P0 = { ...Praw, n0: c - Tn / 2, tongueAt: c - Tn / 2, tongueT: Tn };
    } else if (d.mount === 'calada') {
      // madera calada: la lengüeta queda en la ranura; la tabla sube o baja según "altura de la tabla"
      const tA = Math.min(Tn, Praw.tongueT ?? Tn);
      const ta0 = Praw.tongueAt ?? Praw.n0 + (Tn - tA) / 2;
      const [pu, pv] = planeAxes(Praw.normal);
      const top = profileFaceTop(Praw, pu, pv, axisIndex(Praw.normal), members, cat, [ta0, ta0 + tA]);
      const mode = d.insetAlign ?? (Praw.normal === 'z' ? 'ras' : 'centrada');
      const drop = mode === 'libre' ? d.insetDrop ?? 0 : 0;
      const want = top == null ? Praw.n0 : mode === 'centrada' ? ta0 + tA / 2 - Tn / 2 : top - drop - Tn;
      const n0 = Math.min(ta0, Math.max(ta0 + tA - Tn, want));
      if (mode !== 'centrada' && top != null && n0 < want - 0.05)
        warnings.push({ severity: 'advertencia', code: 'calado-espesor-insuficiente', message: `${d.name ?? `Tabla agregada ${i + 1}`}: espesor insuficiente para quedar ${drop ? `${drop} mm bajo el ras` : 'al ras'} con la lengüeta en la ranura (hace falta ${Math.ceil(top - drop - ta0)} mm). Queda ${(want - n0 + drop).toFixed(1)} mm por debajo del ras.`, refs: [`tabla-extra-${d.id}`] });
      if (mode === 'libre' && n0 > want + 0.05)
        warnings.push({ severity: 'advertencia', code: 'calado-espesor-insuficiente', message: `${d.name ?? `Tabla agregada ${i + 1}`}: con ${Tn} mm no puede bajar tanto sin que la lengüeta salga de la ranura; queda ${(top! - n0 - Tn).toFixed(1)} mm bajo el ras.`, refs: [`tabla-extra-${d.id}`] });
      P0 = { ...Praw, n0, tongueAt: ta0 };
    }
    const lift = isGlass && P0.normal === 'z' && d.mount !== 'calada' && !P0.tongues ? extraGlassGap(d) : 0;
    const P = lift ? { ...P0, n0: P0.n0 + lift } : P0;
    const [iu, iv] = planeAxes(P.normal);
    const ni = axisIndex(P.normal);
    const box = (u: Rng, v: Rng, n: Rng) => {
      const min: Vec3 = [0, 0, 0];
      const size: Vec3 = [0, 0, 0];
      min[iu] = u[0];
      size[iu] = u[1] - u[0];
      min[iv] = v[0];
      size[iv] = v[1] - v[0];
      min[ni] = n[0];
      size[ni] = n[1] - n[0];
      return { min, size };
    };
    const body = box(P.u, P.v, [P.n0, P.n0 + T]);
    const t = Math.min(T, P.tongueT ?? T);
    const ta = P.tongueAt != null ? Math.max(P.n0, Math.min(P.n0 + T - t, P.tongueAt)) : P.n0 + (T - t) / 2;
    const tn: Rng = [ta, ta + t];
    // calada: un borde que se despegó del perfil (al achicarla o correrla) pierde su lengüeta;
    // así quedan canto contra canto con otra tabla (madera | vidrio | madera)
    const kept = d.mount === 'calada' ? Object.fromEntries(Object.entries(P.tongues ?? {}).filter(([k]) => edgeTouches(k as 'u0' | 'u1' | 'v0' | 'v1', P, iu, iv, members, cat, tn, ni))) : P.tongues ?? {};
    const tg: NonNullable<PanelPlane['tongues']> = d.mount === 'calada' ? { ...autoTongues(d, P, iu, iv, ni, tn, members, cat), ...kept } : kept;
    // ajustes a mano por borde: prender / apagar el calado, profundidad, espesor y altura de la lengüeta
    const strips: { min: Vec3; size: Vec3; edge: EdgeKey }[] = [];
    const dep: Partial<Record<EdgeKey, number>> = {};
    const depthOf = (k: EdgeKey) => {
      const ov = P.edges?.[k];
      if (ov?.on === false) return 0;
      return ov?.on ? (ov.depth ?? tg[k] ?? 15) : tg[k] ? (ov?.depth ?? tg[k]!) : 0;
    };
    const vDep: Partial<Record<EdgeKey, number>> = { v0: depthOf('v0'), v1: depthOf('v1') };
    // tramo de cada borde con lengüeta: donde lo toca el perfil (si la tabla se estira más allá del
    // final del perfil, ahí no hay ranura → sin lengüeta). Borde libre con calado a mano: todo el borde.
    const span = (k: EdgeKey): Rng => {
      const full: Rng = k[0] === 'u' ? P.v : P.u;
      if (d.mount !== 'calada' || (P.edges?.[k]?.on && !tg[k])) return full;
      return edgeCover(k, P, iu, iv, members, cat, tn, ni) ?? full;
    };
    const near = (x: number, y: number) => Math.abs(x - y) < 0.6;
    const vSpan = { v0: span('v0'), v1: span('v1') };
    for (const k of ['u0', 'u1', 'v0', 'v1'] as const) {
      const ov = P.edges?.[k];
      if (ov?.on === false) continue;
      // automático: sólo si toca un perfil (con la medida a mano, si la hay); 'on': siempre
      // borde libre (sin perfil) con calado prendido a mano: es un apoyo (galce), con medidas propias:
      // abajo de todo, dejando 6 mm arriba (un vidrio de 6 queda al ras) y 15 mm de saliente
      const free = !!ov?.on && !tg[k];
      const dk = ov?.on ? (ov.depth ?? tg[k] ?? 15) : tg[k] ? (ov?.depth ?? tg[k]!) : 0;
      if (!(dk > 0)) continue;
      const tk = Math.max(0.5, Math.min(T, ov?.t ?? (free ? Math.max(3, T - 6) : t)));
      const ak = free && ov?.at == null ? P.n0 : ov?.at != null ? P.n0 + Math.max(0, Math.min(T - tk, ov.at)) : Math.max(P.n0, Math.min(P.n0 + T - tk, ta + (t - tk) / 2));
      const nk: Rng = [ak, ak + tk];
      dep[k] = dk;
      // las de u llegan hasta las esquinas (por encima de las de v): lengüeta continua en todo el perímetro
      // (sólo en la esquina donde la lengüeta del otro borde también llega)
      const sp = span(k);
      const uEdge = k === 'u0' ? P.u[0] : P.u[1];
      const reach = (vk: 'v0' | 'v1') => near(vSpan[vk][k === 'u0' ? 0 : 1], uEdge);
      const vFull: Rng = [near(sp[0], P.v[0]) && reach('v0') ? P.v[0] - (vDep.v0 ?? 0) : sp[0], near(sp[1], P.v[1]) && reach('v1') ? P.v[1] + (vDep.v1 ?? 0) : sp[1]];
      const b = k === 'u0' ? box([P.u[0] - dk, P.u[0]], vFull, nk) : k === 'u1' ? box([P.u[1], P.u[1] + dk], vFull, nk) : k === 'v0' ? box(sp, [P.v[0] - dk, P.v[0]], nk) : box(sp, [P.v[1], P.v[1] + dk], nk);
      strips.push({ ...b, edge: k });
    }
    const face: [number, number] = [P.u[1] - P.u[0] + (dep.u0 ?? 0) + (dep.u1 ?? 0), P.v[1] - P.v[0] + (dep.v0 ?? 0) + (dep.v1 ?? 0)];
    // datos de la lengüeta para el listado: los de la primera (si difieren, cada borde se ve en los planos)
    const s0 = strips[0];
    const t0 = s0 ? s0.size[ni] : t;
    const a0 = s0 ? s0.min[ni] : ta;
    out.push({
      id: `T${String(firstIndex + out.length + 1).padStart(2, '0')}`,
      key: `tabla-extra-${d.id}`,
      label: `${d.name ?? `Tabla agregada ${i + 1}`}${P.normal === 'z' ? '' : ' parada'}${d.mount === 'calada' ? ' calada' : ''} ${mat?.name ?? ''} ${T} mm`.replace(/\s+/g, ' ').trim(),
      materialId,
      min: body.min,
      size: body.size,
      color: lk.face.color,
      look: lk,
      edgeRadius: radius(d, T, isGlass),
      inset: strips.length ? { tongueThickness: t0, tongueDepth: Math.max(...Object.values(dep)), tongueBottom: a0 - P.n0, rebateTop: P.n0 + T - a0 - t0, rebateBottom: a0 - P.n0, cutSize: face, strips } : null,
      ...(P.normal === 'z' ? {} : { normal: P.normal }),
      ...(P.normal === 'z' ? (() => {
        // acostada: recortes para los perfiles verticales que la atraviesan
        const nt = verticalNotches(members, cat, P.u, P.v, P.n0, T);
        return nt.length ? { notches: nt } : {};
      })() : {}),
    });
  };
  const one = (d: ExtraPanel, i: number) => {
    const fail = (msg: string) => warnings.push({ severity: 'advertencia', code: 'tabla-agregada-invalida', message: `Tabla agregada ${i + 1}: ${msg}. No se incluye.`, refs: [] });
    if (d.plane) return planePanel(d, i);
    // límites: elegidos a mano, o el vano junto a la pieza en la que se hizo clic
    if (d.outline && d.outline.length >= 3) return freeShape(d, i);
    let bounds = d.bounds;
    let hint = d.hint;
    if (!bounds?.length && d.side) {
      const A = members.find((m) => m.key === d.a);
      const ab = A ? autoBounds(d.a, d.side, d.at ?? A.start[axisIndex(A.axis)] + A.length / 2, members, cat) : null;
      if (ab) ({ bounds, hint } = ab);
    }
    let reg: PanelRegion | null = null;
    if (bounds?.length) {
      const r = panelRegion(bounds, hint, members, cat);
      if ('error' in r) return fail(r.error);
      reg = r;
    }
    const legacy = reg ? null : supportRect(d.a, members, cat);
    if (!reg && !legacy) return fail('la pieza de apoyo ya no existe o es vertical');
    const ov = d.overhang;
    const T = Math.max(3, d.thickness);
    const { materialId, mat, lk } = lookFor(d);
    const id = `T${String(firstIndex + out.length + 1).padStart(2, '0')}`;
    const key = `tabla-extra-${d.id}`;
    const isGlass = lk.core === 'vidrio' || lk.core === 'acrilico';
    const others = [...existing, ...out];
    if (d.mount === 'calada') {
      if (!reg) {
        // tabla vieja sin límites: marco completo del grupo de perfiles
        const A = members.find((m) => m.key === d.a)!;
        const eA = extOf(A, cat.profiles.find((p) => p.id === A.profileId)!);
        const w = A.axis === 'x' ? eA.y : eA.x;
        const r = legacy!;
        const fake = (v: number, inner: number, outer: number): SideInfo => ({ key: d.a, inner, outer, center: v, interior: false });
        reg = { z: r.z, slot: cat.profiles.find((p) => p.id === A.profileId)!, inner: { x: [r.min[0] + w, r.max[0] - w], y: [r.min[1] + w, r.max[1] - w] }, sides: { x0: fake(r.min[0] + w / 2, r.min[0] + w, r.min[0]), x1: fake(r.max[0] - w / 2, r.max[0] - w, r.max[0]), y0: fake(r.min[1] + w / 2, r.min[1] + w, r.min[1]), y1: fake(r.max[1] - w / 2, r.max[1] - w, r.max[1]) }, bounds: [d.a] };
      }
      const { x: [xa, xb], y: [ya, yb] } = reg.inner;
      const S = reg.sides;
      if (!S.x0 && !S.x1 && !S.y0 && !S.y1) return fail('para calarla hace falta al menos un perfil con ranura en el borde');
      const pA = reg.slot;
      const slotZ = reg.z - pA.module / 2;
      const opening = pA.slot.opening;
      const g = 0.5;
      const t = isGlass ? T : Math.max(0, opening - g);
      if (isGlass && T > opening - 2 + 0.01) warnings.push({ severity: 'error', code: 'vidrio-no-entra', message: `Tabla agregada ${i + 1}: ${T} mm no entra en la ranura de ${opening} mm con burlete (máx. ${opening - 2} mm).`, refs: [] });
      // la lengüeta va en la ranura; la tabla queda al ras de arriba si le alcanza el espesor, si no más abajo
      const tb = slotZ - t / 2;
      const mode = d.insetAlign ?? 'ras';
      const drop = mode === 'libre' ? d.insetDrop ?? 0 : 0;
      const want = isGlass || mode === 'centrada' ? slotZ - T / 2 : reg.z - drop - T;
      const zb = isGlass ? want : Math.min(tb, Math.max(tb + t - T, want));
      if (!isGlass && mode !== 'centrada' && zb < want - 0.05)
        warnings.push({ severity: 'advertencia', code: 'calado-espesor-insuficiente', message: `${d.name ?? `Tabla agregada ${i + 1}`}: espesor insuficiente para quedar ${drop ? `${drop} mm bajo el ras` : 'al ras'} con la lengüeta en la ranura (hace falta ${Math.ceil(reg.z - drop - tb)} mm). Queda ${(want - zb + drop).toFixed(1)} mm por debajo del ras.`, refs: [`tabla-extra-${d.id}`] });
      const e = Math.min(8, pA.slot.innerDepth - 1);
      // del lado abierto la tabla termina justo donde terminan los perfiles (sin lengüeta)
      const gx0 = S.x0 ? g : 0, gx1 = S.x1 ? g : 0, gy0 = S.y0 ? g : 0, gy1 = S.y1 ? g : 0;
      const body = { min: [xa + gx0, ya + gy0, zb] as Vec3, size: [xb - xa - gx0 - gx1, yb - ya - gy0 - gy1, T] as Vec3 };
      const ext = e + g;
      const strips: { min: Vec3; size: Vec3 }[] = [];
      if (S.y0) strips.push({ min: [body.min[0], ya - e, tb], size: [body.size[0], ext, t] });
      if (S.y1) strips.push({ min: [body.min[0], yb - g, tb], size: [body.size[0], ext, t] });
      // costados hasta las esquinas (lengüeta continua en todo el perímetro)
      const yLo = S.y0 ? ya - e : body.min[1];
      const yHi = S.y1 ? yb - g + ext : body.min[1] + body.size[1];
      if (S.x0) strips.push({ min: [xa - e, yLo, tb], size: [ext, yHi - yLo, t] });
      if (S.x1) strips.push({ min: [xb - g, yLo, tb], size: [ext, yHi - yLo, t] });
      const closedLen = (S.y0 ? body.size[0] : 0) + (S.y1 ? body.size[0] : 0) + (S.x0 ? body.size[1] : 0) + (S.x1 ? body.size[1] : 0);
      if (isGlass && hardware) hardware.push({ itemId: pA.series === '20' ? 'burlete-ranura-6' : 'burlete-ranura-8', qty: Math.round(closedLen / 10) / 100, jointId: null, reason: `Burlete de la tabla agregada ${i + 1}` });
      const notches = verticalNotches(members, cat, [body.min[0], body.min[0] + body.size[0]], [body.min[1], body.min[1] + body.size[1]], zb, T);
      const open = [!S.x0 && 'izquierda', !S.x1 && 'derecha', !S.y0 && 'frente', !S.y1 && 'fondo'].filter(Boolean);
      out.push({
        id,
        key,
        label: `${d.name ?? `Tabla agregada ${i + 1}`} calada ${mat?.name ?? ''} ${T} mm${open.length ? ` (abierta: ${open.join(', ')})` : ''}`.replace(/\s+/g, ' ').trim(),
        materialId,
        min: body.min,
        size: body.size,
        color: lk.face.color,
        look: lk,
        edgeRadius: radius(d, T, isGlass),
        notches: notches.length ? notches : undefined,
        inset: { tongueThickness: t, tongueDepth: e, tongueBottom: tb - zb, rebateTop: Math.max(0, zb + T - (slotZ + t / 2)), rebateBottom: Math.max(0, tb - zb), cutSize: [body.size[0] + (S.x0 ? ext : 0) + (S.x1 ? ext : 0), body.size[1] + (S.y0 ? ext : 0) + (S.y1 ? ext : 0)], strips },
      });
      return;
    }
    let bx: Rng;
    let by: Rng;
    let z: number;
    if (reg) {
      // lado con perfil: hasta su cara exterior (o hasta su eje si del otro lado sigue el mueble); lado abierto: hasta donde llegan los perfiles
      const edge = (sd: SideInfo | null, open: number, sgn: 1 | -1) => (sd ? (sd.interior ? sd.center : sd.outer + sgn * ov) : open + sgn * ov);
      bx = [edge(reg.sides.x0, reg.inner.x[0], -1), edge(reg.sides.x1, reg.inner.x[1], 1)];
      by = [edge(reg.sides.y0, reg.inner.y[0], -1), edge(reg.sides.y1, reg.inner.y[1], 1)];
      z = reg.z;
    } else {
      const r = legacy!;
      bx = [r.min[0] - ov, r.max[0] + ov];
      by = [r.min[1] - ov, r.max[1] + ov];
      z = r.z;
    }
    const z0 = z + (isGlass ? extraGlassGap(d) : 0);
    if (reg) clipAgainst(bx, by, z0, T, others);
    if (bx[1] - bx[0] < 20 || by[1] - by[0] < 20) return fail('no queda lugar (otra tabla ocupa ese espacio)');
    const notches = verticalNotches(members, cat, bx, by, z0, T);
    out.push({
      notches: notches.length ? notches : undefined,
      id,
      key,
      label: `${d.name ?? `Tabla agregada ${i + 1}`} ${mat?.name ?? ''} ${T} mm${notches.length ? ` (${notches.length} recortes para perfiles)` : ''}`.replace(/\s+/g, ' ').trim(),
      materialId,
      min: [bx[0], by[0], z0],
      size: [bx[1] - bx[0], by[1] - by[0], T],
      color: lk.face.color,
      look: lk,
      inset: null,
      edgeRadius: radius(d, T, isGlass),
    });
  };
  defs.forEach((d, i) => {
    one(d, i);
    shaped(d);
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
export function findBridgeCandidate(aKey: string, hit: Vec3, normal: Vec3, members: RawMember[], cat: Catalog, spec: JointSpec, forceFree = false, freeLength = DEFAULT_FREE_LENGTH, profileId?: string): BridgeCandidate | { error: string } {
  const A = members.find((m) => m.key === aKey);
  if (!A) return { error: 'pieza no encontrada' };
  const pA = cat.profiles.find((p) => p.id === A.profileId)!;
  const ni = [0, 1, 2].reduce((best, i) => (Math.abs(normal[i]) > Math.abs(normal[best]) ? i : best), 0);
  const n = AXES[ni];
  if (n === A.axis) {
    // cara cortada: el perfil nuevo sale perpendicular; la dirección la da la parte de la cara apuntada
    const endIdx: 0 | 1 = normal[ni] > 0 ? 1 : 0;
    const others = AXES.filter((x) => x !== A.axis);
    const extA0 = extOf(A, pA);
    let bestAx = others[0];
    let bestRel = -1;
    for (const o of others) {
      const rel = Math.abs(hit[axisIndex(o)] - A.start[axisIndex(o)]) / (extA0[o] / 2);
      const r = o === 'z' ? rel - 0.15 : rel; // leve preferencia por lo horizontal
      if (r > bestRel) {
        bestRel = r;
        bestAx = o;
      }
    }
    const sgn: 1 | -1 = hit[axisIndex(bestAx)] - A.start[axisIndex(bestAx)] >= 0 ? 1 : -1;
    const def: Omit<ExtraMember, 'id'> = { a: A.key, b: '', dir: bestAx, pos: 0, offset: 0, profileId: profileId ?? null, orientation: 'canto', kind: 'extremo', end: endIdx, sign: sgn, length: freeLength };
    const ms = members.map((m) => (m.key === A.key ? { ...m, ends: [{ ...m.ends[0] }, { ...m.ends[1] }] as RawMember['ends'] } : m));
    const g = resolveEndCap({ ...def, id: 'preview' }, ms, cat, spec, 'Nuevo perfil');
    if ('error' in g) return g;
    return { def, geometry: autoFloor(def, g, members, cat, spec), targetKey: '' };
  }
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
    const def: Omit<ExtraMember, 'id'> = { a: A.key, b: '', dir: n, pos, offset: 0, profileId: profileId ?? null, orientation: 'canto', kind: 'libre', sign: sign as 1 | -1, length: freeLength };
    const g = resolveFree({ ...def, id: 'preview' }, members, cat, spec, 'Nuevo perfil');
    if ('error' in g) return g;
    def.pos = Math.min(g.posMax, Math.max(g.posMin, pos));
    return { def, geometry: autoFloor(def, g, members, cat, spec), targetKey: '' };
  }

  const def: Omit<ExtraMember, 'id'> = { a: A.key, b: best.key, dir: n, pos, offset: 0, profileId: profileId ?? null, orientation: 'canto' };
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
  return { def, geometry: autoFloor(def, g, members, cat, { method: 'tornillo-axial', bracketType: 'ninguna', bracketCount: 0 }), targetKey: '' };
}

export const unitVec = unit;

/**
 * Tabla entre dos perfiles paralelos alineados (uno frente al otro): queda en el
 * plano que forman, acostada o parada sobre su canto.
 * - calada: entra en las ranuras enfrentadas (con lengüeta si es más gruesa que la ranura)
 * - apoyada: contra una de las caras de los dos perfiles, de borde exterior a borde exterior
 * side elige el lado de la cara (apoyada) o la ranura (calada, si la cara tiene más de una).
 */
export function betweenPanelDef(aKey: string, bKey: string, mount: 'apoyada' | 'calada', side: 1 | -1, T: number, members: RawMember[], cat: Catalog, glass = false): Omit<ExtraPanel, 'id'> | { error: string } {
  const A = members.find((m) => m.key === aKey);
  const B = members.find((m) => m.key === bKey);
  if (!A || !B) return { error: 'falta uno de los perfiles' };
  if (A.key === B.key) return { error: 'elegí otro perfil, paralelo al primero' };
  if (A.axis !== B.axis) return { error: 'los dos perfiles tienen que ser paralelos' };
  const pA = cat.profiles.find((p) => p.id === A.profileId);
  const pB = cat.profiles.find((p) => p.id === B.profileId);
  if (!pA || !pB) return { error: 'perfil desconocido' };
  const k = axisIndex(A.axis);
  const others = ([0, 1, 2] as const).filter((x) => x !== k);
  const diff = others.map((x) => B.start[x] - A.start[x]);
  const jj = Math.abs(diff[0]) >= Math.abs(diff[1]) ? 0 : 1;
  const j = others[jj];
  const n = others[1 - jj];
  const r = (m: RawMember, p: ProfileModel, x: number) => rangeOn(m, p, AXES[x]);
  // enfrentados: las secciones se tienen que superponer de costado (no hace falta que estén centrados igual:
  // p. ej. un perfil 2020 y uno 4040 a ras de la cara de afuera)
  {
    const nn = others[1 - jj];
    const ov = Math.min(r(A, pA, nn)[1], r(B, pB, nn)[1]) - Math.max(r(A, pA, nn)[0], r(B, pB, nn)[0]);
    if (ov < 5) return { error: 'no están uno frente al otro (tienen que quedar enfrentados, en el mismo plano)' };
  }
  const kr: Rng = [Math.max(r(A, pA, k)[0], r(B, pB, k)[0]), Math.min(r(A, pA, k)[1], r(B, pB, k)[1])];
  if (kr[1] - kr[0] < 20) return { error: 'a lo largo no se superponen: no hay dónde poner la tabla' };
  const [lo, plo, hi, phi] = A.start[j] < B.start[j] ? [A, pA, B, pB] : [B, pB, A, pA];
  const inner: Rng = [r(lo, plo, j)[1], r(hi, phi, j)[0]];
  const outer: Rng = [r(lo, plo, j)[0], r(hi, phi, j)[1]];
  if (inner[1] - inner[0] < 10) return { error: 'están pegados: no queda lugar para una tabla' };
  const normal = AXES[n];
  const [iu, iv] = planeAxes(normal);
  const rng: Record<number, Rng> = { [k]: kr };
  const plane: Omit<PanelPlane, 'u' | 'v'> & { u?: Rng; v?: Rng } = { normal, n0: 0 };
  if (mount === 'calada') {
    // ranura de la cara que mira al otro perfil (si hay más de una, la del lado elegido)
    const slotCenters = (m: RawMember, p: ProfileModel) => {
      const w = extOf(m, p)[normal];
      const cnt = Math.max(1, Math.round(w / p.module));
      return Array.from({ length: cnt }, (_, q) => m.start[n] + (q - (cnt - 1) / 2) * p.module);
    };
    const cl = slotCenters(lo, plo);
    const ch = slotCenters(hi, phi);
    const common = cl.filter((c) => ch.some((d) => Math.abs(c - d) < 0.5));
    if (!common.length) return { error: 'las ranuras de los dos perfiles no quedan enfrentadas' };
    const c = side > 0 ? Math.max(...common) : Math.min(...common);
    const opening = Math.min(plo.slot.opening, phi.slot.opening);
    const e = Math.max(2, Math.min(8, Math.min(plo.slot.innerDepth, phi.slot.innerDepth) - 1));
    const g = 0.5;
    plane.n0 = c - T / 2;
    if (glass && T > opening - 2 + 0.01) return { error: `${T} mm no entra en la ranura de ${opening} mm con burlete (máx. ${opening - 2} mm)` };
    // cuerpo entre las caras de los perfiles; lengüeta en la ranura (del espesor de la tabla si entra entera)
    rng[j] = [inner[0] + g, inner[1] - g];
    plane.tongueT = glass ? T : Math.min(T, opening - g);
    plane.tongueMax = glass ? undefined : opening - g;
    plane.tongues = j === iu ? { u0: e + g, u1: e + g } : { v0: e + g, v1: e + g };
  } else {
    rng[j] = outer;
    const nr: Rng = [Math.min(r(A, pA, n)[0], r(B, pB, n)[0]), Math.max(r(A, pA, n)[1], r(B, pB, n)[1])];
    plane.n0 = side > 0 ? nr[1] : nr[0] - T;
    plane.side = side;
  }
  return { a: A.key, bounds: [A.key, B.key], thickness: T, overhang: 0, mount, plane: { ...plane, u: rng[iu], v: rng[iv] } as PanelPlane };
}
