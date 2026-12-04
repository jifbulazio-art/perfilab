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
function applyReach(def: ExtraMember, g: BridgeGeometry, members: RawMember[], cat: Catalog, spec: JointSpec, sign: 1 | -1): BridgeGeometry {
  if (!def.to) return g;
  const m = g.member;
  const i = axisIndex(m.axis);
  const base = sign > 0 ? m.start[i] : m.start[i] + m.length;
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

export function resolveExtra(def: ExtraMember, members: RawMember[], cat: Catalog, spec: JointSpec, label: string, ctx: ExtraCtx = {}) {
  if (def.kind === 'extremo') {
    const g = resolveEndCap(def, members, cat, spec, label, ctx);
    return 'error' in g ? g : applyReach(def, g, members, cat, spec, def.sign ?? 1);
  }
  if (def.kind === 'libre') {
    const g = resolveFree(def, members, cat, spec, label, ctx);
    return 'error' in g ? g : applyReach(def, g, members, cat, spec, def.sign ?? 1);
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

/**
 * Vano cerrado al que mira la cara lateral de la pieza `aKey` (lado `side` del
 * eje transversal), a la altura de `at` sobre su eje: lo limitan la pieza
 * paralela de enfrente y las perpendiculares más cercanas a cada lado.
 */
export function bayRect(aKey: string, side: 1 | -1, at: number, members: RawMember[], cat: Catalog): { min: [number, number]; max: [number, number]; z: number; module: number } | null {
  const A = members.find((m) => m.key === aKey);
  if (!A || A.axis === 'z') return null;
  const pr = (m: RawMember) => cat.profiles.find((x) => x.id === m.profileId)!;
  const top = rangeOn(A, pr(A), 'z')[1];
  const pool = members.filter((m) => m.axis !== 'z' && Math.abs(rangeOn(m, pr(m), 'z')[1] - top) < 0.6);
  const ax = A.axis;
  const p: Axis = ax === 'x' ? 'y' : 'x';
  const faceA = side > 0 ? rangeOn(A, pr(A), p)[1] : rangeOn(A, pr(A), p)[0];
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
  if (!B) return null;
  const faceB = side > 0 ? rangeOn(B, pr(B), p)[0] : rangeOn(B, pr(B), p)[1];
  const lo = Math.min(faceA, faceB);
  const hi = Math.max(faceA, faceB);
  let left = -Infinity;
  let right = Infinity;
  for (const m of pool) {
    if (m.axis !== p) continue;
    const r = rangeOn(m, pr(m), p);
    if (r[0] > lo + 1 || r[1] < hi - 1) continue; // tiene que cruzar el vano de lado a lado
    const q = rangeOn(m, pr(m), ax);
    if (q[1] <= at + 0.5 && q[1] > left) left = q[1];
    if (q[0] >= at - 0.5 && q[0] < right) right = q[0];
  }
  if (!Number.isFinite(left) || !Number.isFinite(right) || right - left < 20) return null;
  const min: [number, number] = [0, 0];
  const max: [number, number] = [0, 0];
  const ia = ax === 'x' ? 0 : 1;
  const ip = 1 - ia;
  min[ia] = left;
  max[ia] = right;
  min[ip] = lo;
  max[ip] = hi;
  return { min, max, z: top, module: pr(A).module };
}

/** Tablas agregadas (estantes, bases): apoyan sobre el rectángulo de perfiles conectados. */
export function resolveExtraPanels(defs: ExtraPanel[], members: RawMember[], cat: Catalog, look: PanelLook, defaultMaterial: string, warnings: Warning[], firstIndex: number, hardware?: { itemId: string; qty: number; jointId: null; reason: string }[]): Panel[] {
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
    const id = `T${String(firstIndex + out.length + 1).padStart(2, '0')}`;
    const key = `tabla-extra-${d.id}`;
    const isGlass = lk.core === 'vidrio' || lk.core === 'acrilico';
    if (d.mount === 'calada') {
      const A = members.find((m) => m.key === d.a)!;
      const pA = cat.profiles.find((p) => p.id === A.profileId)!;
      const eA = extOf(A, pA);
      const w = A.axis === 'x' ? eA.y : eA.x; // ancho del perfil en planta
      const bay = d.side ? bayRect(d.a, d.side, d.at ?? A.start[axisIndex(A.axis)] + A.length / 2, members, cat) : null;
      if (d.side && !bay) {
        warnings.push({ severity: 'advertencia', code: 'tabla-agregada-invalida', message: `Tabla agregada ${i + 1}: ya no hay un vano cerrado por perfiles en ese lugar. No se incluye.`, refs: [] });
        return;
      }
      const xa = bay ? bay.min[0] : r.min[0] + w;
      const xb = bay ? bay.max[0] : r.max[0] - w;
      const ya = bay ? bay.min[1] : r.min[1] + w;
      const yb = bay ? bay.max[1] : r.max[1] - w;
      if (xb - xa < 20 || yb - ya < 20) {
        warnings.push({ severity: 'advertencia', code: 'tabla-agregada-invalida', message: `Tabla agregada ${i + 1}: no hay un marco cerrado de perfiles para calarla. No se incluye.`, refs: [] });
        return;
      }
      const slotZ = r.z - pA.module / 2;
      const opening = pA.slot.opening;
      const g = 0.5;
      const t = isGlass ? T : Math.max(0, opening - g);
      if (isGlass && T > opening - 2 + 0.01) warnings.push({ severity: 'error', code: 'vidrio-no-entra', message: `Tabla agregada ${i + 1}: ${T} mm no entra en la ranura de ${opening} mm con burlete (máx. ${opening - 2} mm).`, refs: [] });
      let zb = isGlass ? slotZ - T / 2 : r.z - T;
      if (slotZ + t / 2 > zb + T + 0.01 || slotZ - t / 2 < zb - 0.01) zb = slotZ - T / 2;
      const tb = slotZ - t / 2;
      const e = Math.min(8, pA.slot.innerDepth - 1);
      const body = { min: [xa + g, ya + g, zb] as Vec3, size: [xb - xa - 2 * g, yb - ya - 2 * g, T] as Vec3 };
      const ext = e + g;
      const strips = [
        { min: [body.min[0], ya - e, tb] as Vec3, size: [body.size[0], ext, t] as Vec3 },
        { min: [body.min[0], yb - g, tb] as Vec3, size: [body.size[0], ext, t] as Vec3 },
        { min: [xa - e, body.min[1], tb] as Vec3, size: [ext, body.size[1], t] as Vec3 },
        { min: [xb - g, body.min[1], tb] as Vec3, size: [ext, body.size[1], t] as Vec3 },
      ];
      if (isGlass && hardware) hardware.push({ itemId: pA.series === '20' ? 'burlete-ranura-6' : 'burlete-ranura-8', qty: Math.round((2 * (body.size[0] + body.size[1])) / 10) / 100, jointId: null, reason: `Burlete de la tabla agregada ${i + 1}` });
      out.push({ id, key, label: `Tabla agregada ${i + 1} calada ${mat?.name ?? ''} ${T} mm`.trim(), materialId, min: body.min, size: body.size, color: lk.face.color, look: lk, edgeRadius: 0, inset: { tongueThickness: t, tongueDepth: e, tongueBottom: tb - zb, rebateTop: Math.max(0, zb + T - (slotZ + t / 2)), rebateBottom: Math.max(0, tb - zb), cutSize: [body.size[0] + 2 * ext, body.size[1] + 2 * ext], strips } });
      return;
    }
    if (isGlass && hardware) {
      hardware.push({ itemId: 'almohadilla-vidrio', qty: 4, jointId: null, reason: `Apoyos de la tabla agregada ${i + 1} (vidrio/acrílico)` });
      warnings.push({ severity: 'info', code: 'vidrio-almohadillas', message: `Tabla agregada ${i + 1}: apoyada sobre 4 almohadillas autoadhesivas (2 mm) para que no toque el aluminio.`, refs: [] });
    }
    // recortes para los perfiles verticales que atraviesan la tabla (p. ej. patas)
    const bx: [number, number] = [r.min[0] - ov, r.max[0] + ov];
    const by: [number, number] = [r.min[1] - ov, r.max[1] + ov];
    const z0 = r.z + (isGlass ? 2 : 0);
    const notches: { min: [number, number]; max: [number, number] }[] = [];
    for (const m of members) {
      if (m.axis !== 'z') continue;
      const pm = cat.profiles.find((x) => x.id === m.profileId)!;
      const zr = rangeOn(m, pm, 'z');
      if (zr[1] <= z0 + 0.5 || zr[0] >= z0 + T - 0.5) continue;
      const xr = rangeOn(m, pm, 'x');
      const yr = rangeOn(m, pm, 'y');
      const nx: [number, number] = [Math.max(bx[0], xr[0] - 1), Math.min(bx[1], xr[1] + 1)];
      const ny: [number, number] = [Math.max(by[0], yr[0] - 1), Math.min(by[1], yr[1] + 1)];
      if (nx[1] - nx[0] > 0.5 && ny[1] - ny[0] > 0.5) notches.push({ min: [nx[0], ny[0]], max: [nx[1], ny[1]] });
    }
    out.push({
      notches: notches.length ? notches : undefined,
      id,
      key,
      label: `Tabla agregada ${i + 1} ${mat?.name ?? ''} ${T} mm${notches.length ? ` (${notches.length} recortes para perfiles)` : ''}`.trim(),
      materialId,
      min: [r.min[0] - ov, r.min[1] - ov, r.z + (isGlass ? 2 : 0)],
      size: [r.max[0] - r.min[0] + 2 * ov, r.max[1] - r.min[1] + 2 * ov, T],
      color: lk.face.color,
      look: lk,
      inset: null,
      edgeRadius: isGlass ? 1 : Math.min(2, T / 2 - 0.5),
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
    const def: Omit<ExtraMember, 'id'> = { a: A.key, b: '', dir: bestAx, pos: 0, offset: 0, profileId: null, orientation: 'canto', kind: 'extremo', end: endIdx, sign: sgn, length: freeLength };
    const g = resolveEndCap({ ...def, id: 'preview' }, members.map((m) => (m.key === A.key ? { ...m, ends: [{ ...m.ends[0] }, { ...m.ends[1] }] as RawMember['ends'] } : m)), cat, spec, 'Nuevo perfil');
    if ('error' in g) return g;
    return { def, geometry: g, targetKey: '' };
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
