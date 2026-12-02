import type { Axis, Catalog, ExtraMember, Joint, JointSpec, Member, ProfileModel, Vec3, Warning } from '../domain/types';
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

/** Aplica los perfiles agregados de un proyecto sobre la estructura generada. */
export function applyExtraMembers(defs: ExtraMember[], members: RawMember[], joints: RawJoint[], cat: Catalog, spec: JointSpec, warnings: Warning[]) {
  defs.forEach((d, i) => {
    const r = resolveBridge(d, members, cat, spec, `Perfil agregado ${i + 1}`);
    if ('error' in r) {
      warnings.push({ severity: 'advertencia', code: 'agregado-invalido', message: `Perfil agregado ${i + 1}: ${r.error}. No se incluye.`, refs: [] });
      return;
    }
    members.push(r.member);
    joints.push(...r.joints);
  });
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
export function findBridgeCandidate(aKey: string, hit: Vec3, normal: Vec3, members: RawMember[], cat: Catalog, spec: JointSpec): BridgeCandidate | { error: string } {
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
  if (!best) return { error: 'no hay un perfil paralelo enfrente de esta cara' };

  // imán: centro de A, piezas existentes con el mismo eje de posición, grilla
  const targets: number[] = [A.length / 2];
  for (const m of members) {
    if (m.key === A.key || m.axis === ax) continue;
    targets.push(m.start[ai] - A.start[ai]);
  }
  const near = targets.filter((x) => Math.abs(x - pos) < SNAP_DIST).sort((x, y) => Math.abs(x - pos) - Math.abs(y - pos))[0];
  pos = near ?? Math.round(pos / SNAP_GRID) * SNAP_GRID;

  const def: Omit<ExtraMember, 'id'> = { a: A.key, b: best.key, dir: n, pos, offset: 0, profileId: null, orientation: 'canto' };
  const g = resolveBridge({ ...def, id: 'preview' }, members, cat, spec, 'Nuevo perfil');
  if ('error' in g) return g;
  def.pos = Math.min(g.posMax, Math.max(g.posMin, pos));
  return { def, geometry: g, targetKey: best.key };
}

export const unitVec = unit;
