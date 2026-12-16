import type { Axis, Catalog, ExtraMember, Member, Vec3 } from '../domain/types';
import { AXES, memberBox } from '../domain/geometry';

// ============================================================================
// Perfil "apoyado": el perfil nuevo se acuesta sobre la cara apuntada (lado
// con lado), a lo largo de uno de los dos ejes de esa cara. Queda como pieza
// suelta; sus uniones salen solas por contacto.
// ============================================================================

export interface LieCandidate {
  def: Omit<ExtraMember, 'id'>;
  member: Omit<Member, 'id' | 'machining'>;
  /** eje del perfil nuevo y sentido (para la flecha) */
  axis: Axis;
  sign: 1 | -1;
  /** a qué se imantó (texto para el cartel) */
  snaps: string[];
}

const snap5 = (v: number) => Math.round(v / 5) * 5;

/**
 * @param want  eje elegido para el perfil nuevo: si es el de la cara, sale parado de ella; si no, se acuesta sobre ella
 * @param flip  invierte el sentido en que crece desde el punto apuntado
 */
export function lieOnCandidate(M: Member, hit: Vec3, nrm: Vec3, cat: Catalog, length: number, want: Axis, flip: boolean, profileId?: string, floor?: number): LieCandidate | { error: string } {
  const pM = cat.profiles.find((p) => p.id === M.profileId);
  const pN = cat.profiles.find((p) => p.id === (profileId ?? M.profileId)) ?? pM;
  if (!pM || !pN) return { error: 'perfil desconocido' };
  const ni = [0, 1, 2].reduce((b, i) => (Math.abs(nrm[i]) > Math.abs(nrm[b]) ? i : b), 0);
  if (Math.abs(nrm[ni]) < 0.7) return { error: 'apuntá a una cara plana del perfil' };
  const s: 1 | -1 = nrm[ni] > 0 ? 1 : -1;
  const box = memberBox(M, pM);
  const mi = AXES.indexOf(M.axis);
  void mi;
  const inPlane = [0, 1, 2].filter((i) => i !== ni);
  const ai = AXES.indexOf(want);
  const out = ai === ni; // sale parado de la cara
  const ao = out ? inPlane[0] : inPlane.find((i) => i !== ai)!;
  const w = pN.width; // cara ancha apoyada
  const h = pN.height;
  const snaps: string[] = [];
  if (out) {
    // perpendicular a la cara: centrado en el punto (imantado al centro y a ras de los bordes)
    const start: Vec3 = [0, 0, 0];
    start[ni] = s > 0 ? box.max[ni] : box.min[ni] - Math.max(20, length);
    for (const [k, ext] of [[inPlane[0], w], [inPlane[1], h]] as [number, number][]) {
      let c = snap5(hit[k]);
      const mid = (box.min[k] + box.max[k]) / 2;
      const cs: [number, string][] = [[mid, 'centrado'], [box.min[k] + ext / 2, 'a ras del borde'], [box.max[k] - ext / 2, 'a ras del borde']];
      const nr = cs.filter((q) => Math.abs(q[0] - c) < 20).sort((a, b) => Math.abs(a[0] - c) - Math.abs(b[0] - c))[0];
      if (nr) (c = nr[0], snaps.push(nr[1]));
      start[k] = c;
    }
    let L0 = Math.max(20, length);
    const free = { kind: 'libre' as const, cap: false, covered: false };
    const axis = AXES[ni];
    // parado hacia abajo: llega solo hasta el piso (queda como pata)
    const toFloor = axis === 'z' && s < 0 && floor != null && box.min[2] - floor > 5;
    if (toFloor) {
      L0 = box.min[2] - floor;
      start[2] = floor;
      snaps.push('hasta el piso');
    }
    const widthAxis = AXES[inPlane[0]];
    const member = { key: 'nuevo', role: (toFloor ? 'pata' : 'refuerzo') as Member['role'], label: toFloor ? 'Pata' : 'Perfil', profileId: pN.id, axis, start, length: L0, widthAxis, optional: true, group: 'Agregados', ends: [{ ...free }, { ...free }] as Member['ends'] };
    const def: Omit<ExtraMember, 'id'> = { kind: 'fijo', a: '', b: '', dir: axis, pos: 0, offset: 0, profileId: pN.id, orientation: 'canto', start: [...start], length: L0, widthAxis, role: toFloor ? 'pata' : 'refuerzo', label: toFloor ? 'Pata' : 'Perfil', ...(toFloor ? { to: '@piso' } : {}) };
    return { def, member, axis, sign: s, snaps: [...new Set(snaps)] };
  }
  // a lo ancho (eje de la cara que no es el del perfil): centrado o a ras de un borde
  let co = snap5(hit[ao]);
  const mid = (box.min[ao] + box.max[ao]) / 2;
  const cands: [number, string][] = [
    [mid, 'centrado'],
    [box.min[ao] + w / 2, 'a ras del borde'],
    [box.max[ao] - w / 2, 'a ras del borde'],
  ];
  const near = cands.filter((c) => Math.abs(c[0] - co) < 20).sort((a, b) => Math.abs(a[0] - co) - Math.abs(b[0] - co))[0];
  if (near) {
    co = near[0];
    snaps.push(near[1]);
  }
  // a lo largo: arranca en el punto apuntado (o a ras de una punta de la pieza)
  let anchor = snap5(hit[ai]);
  const ends: [number, string][] = [
    [box.min[ai], 'arranca a ras'],
    [box.max[ai], 'arranca a ras'],
  ];
  const ne = ends.filter((c) => Math.abs(c[0] - anchor) < 15).sort((a, b) => Math.abs(a[0] - anchor) - Math.abs(b[0] - anchor))[0];
  if (ne) {
    anchor = ne[0];
    snaps.push(ne[1]);
  }
  // por defecto crece hacia el otro lado de la pieza (la cruza); "invertir" lo da vuelta
  let sign: 1 | -1 = anchor <= (box.min[ai] + box.max[ai]) / 2 ? 1 : -1;
  if (flip) sign = (sign * -1) as 1 | -1;
  let L = Math.max(20, length);
  // bajando a lo largo de una pieza parada: no atraviesa el piso
  if (want === 'z' && sign < 0 && floor != null && anchor - L < floor && anchor - floor > 5) {
    L = anchor - floor;
    snaps.push('hasta el piso');
  }
  const start: Vec3 = [0, 0, 0];
  start[ai] = sign > 0 ? anchor : anchor - L;
  start[ao] = co;
  start[ni] = (s > 0 ? box.max[ni] : box.min[ni]) + (s * h) / 2;
  const axis = AXES[ai];
  const widthAxis = AXES[ao];
  const free = { kind: 'libre' as const, cap: false, covered: false };
  const member = { key: 'nuevo', role: 'refuerzo' as const, label: 'Perfil', profileId: pN.id, axis, start, length: L, widthAxis, optional: true, group: 'Agregados', ends: [{ ...free }, { ...free }] as Member['ends'] };
  const def: Omit<ExtraMember, 'id'> = { kind: 'fijo', a: '', b: '', dir: axis, pos: 0, offset: 0, profileId: pN.id, orientation: 'canto', start: [...start], length: L, widthAxis, role: 'refuerzo', label: 'Perfil' };
  return { def, member, axis, sign, snaps: [...new Set(snaps)] };
}
