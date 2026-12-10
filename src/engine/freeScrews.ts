import type { Axis, Catalog, FreeScrew, HardwareUse, Member, Panel, ProfileModel, Screw, Vec3, Warning } from '../domain/types';
import { AXES, axisIndex, otherAxis, sectionExtents, unit } from '../domain/geometry';
import { CLEARANCE, NOMINAL_D } from '../catalog/defaults';
import { axialThread, borePositions, CORNER_THREAD } from './joints';

// ============================================================================
// Tornillos ubicados a mano. Atraviesan la pieza A perpendicular a la cara por
// donde entran; si del otro lado hay una pieza a tope y el tornillo cae en uno
// de sus orificios axiales, se enrosca ahí. Los agujeros (paso, acceso de
// cabeza, rosca) se generan siempre desde la posición del tornillo.
// ============================================================================

const ENGAGEMENT = 1.5;

type RawMember = Pick<Member, 'key' | 'axis' | 'widthAxis' | 'start' | 'length' | 'profileId'> & Partial<Pick<Member, 'id' | 'machining' | 'label'>>;

interface Target {
  member: RawMember;
  end: 0 | 1;
  uv: [number, number];
  onBore: 'centro' | 'esquina' | null;
}

/** Busca la pieza que apoya con su extremo contra la cara opuesta de A, en el punto del tornillo. */
function findTarget(def: Pick<FreeScrew, 'a' | 'dir' | 'sign'>, point: Vec3, members: RawMember[], cat: Catalog): Target | null {
  const A = members.find((m) => m.key === def.a)!;
  const pA = cat.profiles.find((p) => p.id === A.profileId)!;
  const di = axisIndex(def.dir);
  const opposite = A.start[di] - (def.sign * sectionExtents(A, pA)[def.dir]) / 2;
  for (const b of members) {
    if (b.key === A.key || b.axis !== def.dir) continue;
    const pb = cat.profiles.find((p) => p.id === b.profileId)!;
    for (const end of [0, 1] as const) {
      const endZ = b.start[di] + (end ? b.length : 0);
      if (Math.abs(endZ - opposite) > 0.6) continue;
      // el extremo tiene que quedar del lado contrario a la cabeza
      const away = end === 0 ? 1 : -1;
      if (away !== -def.sign) continue;
      const ext = sectionExtents(b, pb);
      const vAxis = otherAxis(b.axis, b.widthAxis);
      const u = point[axisIndex(b.widthAxis)] - b.start[axisIndex(b.widthAxis)];
      const v = point[axisIndex(vAxis)] - b.start[axisIndex(vAxis)];
      if (Math.abs(u) > ext[b.widthAxis] / 2 || Math.abs(v) > ext[vAxis] / 2) continue;
      const bore = borePositions(pb).find((bp) => Math.hypot(bp.uv[0] - u, bp.uv[1] - v) < 0.6);
      return { member: b, end, uv: [u, v], onBore: bore ? bore.kind : null };
    }
  }
  return null;
}

/** Punto del tornillo sobre la línea media de A (mundo del mueble). */
function screwPoint(def: Pick<FreeScrew, 'a' | 'dir' | 'pos' | 'offset'>, A: RawMember): Vec3 {
  const p: Vec3 = [...A.start];
  p[axisIndex(A.axis)] += def.pos;
  p[axisIndex(otherAxis(A.axis, def.dir))] += def.offset;
  return p;
}

export interface FreeScrewResult {
  screws: Screw[];
  hardware: HardwareUse[];
  warnings: Warning[];
}

export function resolveFreeScrews(defs: FreeScrew[], members: Member[], cat: Catalog, panels: Panel[] = []): FreeScrewResult {
  const out: FreeScrewResult = { screws: [], hardware: [], warnings: [] };
  defs.forEach((def, i) => {
    const tag = `T${i + 1}`;
    if (def.through) return throughScrew(def, tag, members, panels, cat, out);
    const A = members.find((m) => m.key === def.a);
    if (!A) {
      out.warnings.push({ severity: 'advertencia', code: 'tornillo-sin-pieza', message: `Tornillo ${tag}: la pieza donde estaba ya no existe.`, refs: [] });
      return;
    }
    const pA = cat.profiles.find((p) => p.id === A.profileId)!;
    const extA = sectionExtents(A, pA);
    const di = axisIndex(def.dir);
    const pt = screwPoint(def, A);
    const target = findTarget(def, pt, members, cat);
    const pb = target ? cat.profiles.find((p) => p.id === target.member.profileId)! : null;
    const thread = target?.onBore === 'esquina' ? CORNER_THREAD : pb ? axialThread(pb).thread : axialThread(pA).thread;
    const d = NOMINAL_D[thread] ?? 8;
    // cabeza escondida si el tornillo cae en el eje de una ranura de la cara de entrada
    const crossAx = otherAxis(A.axis, def.dir);
    const faceExt = extA[crossAx];
    const slots = Array.from({ length: Math.max(1, Math.round(faceExt / pA.module)) }, (_, k) => -faceExt / 2 + pA.module / 2 + k * pA.module);
    const probe = cat.components.find((c) => c.category === 'tornillo' && c.standard === 'DIN 912' && c.thread === thread);
    const dk = probe?.headDiameter ?? d * 1.6;
    const k = probe?.headHeight ?? d;
    const hidden = slots.some((c) => Math.abs(c - def.offset) < 0.6) && k <= pA.slot.innerDepth - 0.5 && dk <= pA.slot.innerWidth - 0.5;
    const seat = hidden ? pA.slot.innerDepth : 0;
    const grip = extA[def.dir] - seat;
    const need = grip + (target ? ENGAGEMENT * d : 8);
    const screw = cat.components.filter((c) => c.category === 'tornillo' && c.standard === 'DIN 912' && c.thread === thread && (c.length ?? 0) >= need).sort((x, y) => (x.length ?? 0) - (y.length ?? 0))[0];
    if (!screw) {
      out.warnings.push({ severity: 'error', code: 'sin-tornillo', message: `Tornillo ${tag}: no hay DIN 912 ${thread} de ≥ ${Math.ceil(need)} mm en el catálogo.`, refs: [A.id] });
      return;
    }
    const posA = def.pos;
    const entryFace = `${def.sign > 0 ? '+' : '-'}${def.dir}`;
    if (hidden) A.machining.push({ kind: 'perforacion-acceso', position: posA, face: entryFace, axis: def.dir, offset: def.offset, diameter: Math.ceil((screw.headDiameter ?? dk) + 1), depth: Math.round(pA.slot.neckDepth * 10) / 10, thread: null, jointId: tag, note: `Acceso para la cabeza del tornillo ${tag}` });
    A.machining.push({ kind: 'perforacion-pasante', position: posA, face: entryFace, axis: def.dir, offset: def.offset, diameter: CLEARANCE[thread] ?? d + 1, depth: 'pasante', thread: null, jointId: tag, note: `Paso para ${thread}×${screw.length} (tornillo ${tag})` });
    const engagement = (screw.length ?? 0) - grip;
    if (target) {
      const b = members.find((m) => m.key === target.member.key)!;
      b.machining.push({ kind: 'roscado-extremo', position: target.end === 0 ? 0 : b.length, face: target.end === 0 ? 'A' : 'B', axis: b.axis, offset: 0, diameter: d, depth: Math.ceil(engagement + 3), thread, jointId: tag, note: `Rosca ${thread} para el tornillo ${tag}${target.onBore ? '' : ' · ¡no coincide con un orificio axial!'}` });
      if (!target.onBore) out.warnings.push({ severity: 'advertencia', code: 'tornillo-fuera-de-orificio', message: `Tornillo ${tag}: entra en ${b.id} pero no coincide con uno de sus orificios axiales (habría que perforar y roscar el aluminio macizo).`, refs: [b.id] });
      if (target.onBore === 'esquina') out.warnings.push({ severity: 'advertencia', code: 'orificio-esquina', message: `Tornillo ${tag}: orificio de esquina, se asume rosca ${CORNER_THREAD} (Ø no informado).`, refs: [b.id] });
    } else {
      out.warnings.push({ severity: 'info', code: 'tornillo-sin-destino', message: `Tornillo ${tag}: atraviesa ${A.id} sin pieza a tope del otro lado (necesita tuerca).`, refs: [A.id] });
      out.hardware.push({ itemId: 'tuerca-martillo-m8', qty: 1, jointId: null, reason: `Tuerca del tornillo ${tag}` });
    }
    const u: Vec3 = [0, 0, 0];
    u[di] = def.sign; // hacia la cabeza
    const headPlane = A.start[di] + (def.sign * extA[def.dir]) / 2 - def.sign * seat;
    const from: Vec3 = [...pt];
    from[di] = headPlane;
    const to: Vec3 = [...pt];
    to[di] = headPlane - def.sign * (screw.length ?? grip);
    out.screws.push({ jointId: tag, itemId: screw.id, from, to, diameter: d, headDiameter: screw.headDiameter ?? dk, headHeight: screw.headHeight ?? k, hidden, jointKey: `libre:${def.id}`, uv: [0, 0] });
    out.hardware.push({ itemId: screw.id, qty: 1, jointId: null, reason: `Tornillo ${tag}` });
  });
  return out;
}

export interface ScrewCandidate {
  def: Omit<FreeScrew, 'id'>;
  from: Vec3;
  to: Vec3;
  snapped: 'orificio' | 'ranura' | 'grilla';
  label: string;
}

/** Posición del tornillo al apuntar: imán fuerte a orificios de la pieza a tope, luego eje de ranura, luego grilla de 5 mm. */
export function findScrewCandidate(aKey: string, hit: Vec3, normal: Vec3, members: RawMember[], cat: Catalog): ScrewCandidate | { error: string } {
  const A = members.find((m) => m.key === aKey);
  if (!A) return { error: 'pieza no encontrada' };
  const pA = cat.profiles.find((p) => p.id === A.profileId)!;
  const ni = [0, 1, 2].reduce((best, i) => (Math.abs(normal[i]) > Math.abs(normal[best]) ? i : best), 0);
  const dir = AXES[ni] as Axis;
  if (dir === A.axis) return { error: 'apuntá a una cara lateral del perfil' };
  const sign = normal[ni] >= 0 ? 1 : -1;
  const crossAx = otherAxis(A.axis, dir);
  const ext = sectionExtents(A, pA);
  let pos = hit[axisIndex(A.axis)] - A.start[axisIndex(A.axis)];
  let offset = hit[axisIndex(crossAx)] - A.start[axisIndex(crossAx)];
  let snapped: ScrewCandidate['snapped'] = 'grilla';
  let label = '';

  // 1) orificios axiales de piezas que apoyan contra la cara opuesta
  const di = axisIndex(dir);
  const opposite = A.start[di] - (sign * ext[dir]) / 2;
  let best = 9;
  for (const b of members) {
    if (b.key === A.key || b.axis !== dir) continue;
    const pb = cat.profiles.find((p) => p.id === b.profileId)!;
    for (const end of [0, 1] as const) {
      const endZ = b.start[di] + (end ? b.length : 0);
      if (Math.abs(endZ - opposite) > 0.6 || (end === 0 ? 1 : -1) !== -sign) continue;
      const vAxis = otherAxis(b.axis, b.widthAxis);
      for (const bp of borePositions(pb)) {
        const w: Vec3 = [...b.start];
        w[axisIndex(b.widthAxis)] += bp.uv[0];
        w[axisIndex(vAxis)] += bp.uv[1];
        const pp = w[axisIndex(A.axis)] - A.start[axisIndex(A.axis)];
        const oo = w[axisIndex(crossAx)] - A.start[axisIndex(crossAx)];
        // el orificio tiene que quedar dentro de la pieza que se atraviesa
        if (pp < 3 || pp > A.length - 3 || Math.abs(oo) > ext[crossAx] / 2 - 3) continue;
        const dd = Math.hypot(pp - pos, oo - offset);
        if (dd < best) {
          best = dd;
          pos = pp;
          offset = oo;
          snapped = 'orificio';
          label = `${b.id ?? b.key} · ${bp.label}`;
        }
      }
    }
  }
  if (snapped !== 'orificio') {
    // 2) eje de ranura (cabeza escondida) y 3) grilla
    const slots = Array.from({ length: Math.max(1, Math.round(ext[crossAx] / pA.module)) }, (_, k) => -ext[crossAx] / 2 + pA.module / 2 + k * pA.module);
    const near = slots.find((c) => Math.abs(c - offset) < 4);
    if (near !== undefined) {
      offset = near;
      snapped = 'ranura';
    } else offset = Math.round(offset);
    pos = Math.round(pos / 5) * 5;
  }
  pos = Math.min(A.length - 6, Math.max(6, pos));
  offset = Math.max(-ext[crossAx] / 2 + 4, Math.min(ext[crossAx] / 2 - 4, offset));
  const def: Omit<FreeScrew, 'id'> = { a: A.key, dir, sign, pos, offset };
  const p = screwPoint(def, A);
  const from: Vec3 = [...p];
  from[di] = A.start[di] + (sign * ext[dir]) / 2;
  const to: Vec3 = [...p];
  to[di] = from[di] - sign * (ext[dir] + 12);
  return { def, from, to, snapped, label };
}

// ============================================================================
// Tornillo desde arriba a través de una tabla apoyada sobre los perfiles: la
// tabla lleva un agujero pasante y un cajeado del alto de la cabeza (queda al
// ras); el tornillo enrosca en el orificio axial de un perfil vertical que
// termina debajo, o en una tuerca martillo de la ranura de arriba de un
// perfil horizontal.
// ============================================================================

/** Cara de apoyo de A (arriba): punta de un perfil vertical o cara superior de uno horizontal. */
function supportTop(A: RawMember, pA: ProfileModel): number {
  return A.axis === 'z' ? A.start[2] + A.length : A.start[2] + sectionExtents(A, pA).z / 2;
}

function inPoly(p: [number, number], poly: [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Tabla acostada que apoya sobre `z` y cubre el punto. */
const GAP_MIN = -3; // tabla hundida hasta 3 mm (se encastra o se movió a mano)
const GAP_MAX = 12; // tabla separada hasta 12 mm (el tornillo se alarga; avisa)
function boardAt(panels: Panel[], x: number, y: number, z: number): Panel | undefined {
  return panels
    .filter((pn) => !pn.normal && pn.min[2] - z >= GAP_MIN && pn.min[2] - z <= GAP_MAX && x > pn.min[0] && x < pn.min[0] + pn.size[0] && y > pn.min[1] && y < pn.min[1] + pn.size[1] && (!pn.outline || inPoly([x, y], pn.outline)))
    .sort((a, b) => Math.abs(a.min[2] - z) - Math.abs(b.min[2] - z))[0];
}

/** Medidas del tornillo y del cajeado para una tabla de espesor T. */
export function throughSpec(A: RawMember, pA: ProfileModel, x: number, y: number, T: number, cat: Catalog, gap = 0) {
  let thread: string;
  let onBore: 'centro' | 'esquina' | null = null;
  let nut: string | null = null;
  if (A.axis === 'z') {
    const vAxis = otherAxis(A.axis, A.widthAxis);
    const u = [x, y, 0][axisIndex(A.widthAxis)] - A.start[axisIndex(A.widthAxis)];
    const v = [x, y, 0][axisIndex(vAxis)] - A.start[axisIndex(vAxis)];
    const bore = borePositions(pA).find((bp) => Math.hypot(bp.uv[0] - u, bp.uv[1] - v) < 0.6);
    onBore = bore ? bore.kind : null;
    thread = onBore === 'esquina' ? CORNER_THREAD : axialThread(pA).thread;
  } else {
    const n = cat.components.filter((c) => c.category === 'tuerca' && c.id.startsWith('tuerca-martillo') && (c.series ?? []).includes(pA.series)).sort((a, b) => (NOMINAL_D[b.thread ?? ''] ?? 0) - (NOMINAL_D[a.thread ?? ''] ?? 0))[0];
    nut = n?.id ?? null;
    thread = n?.thread ?? (pA.series === '20' ? 'M5' : 'M8');
  }
  const d = NOMINAL_D[thread] ?? 8;
  const probe = cat.components.find((c) => c.category === 'tornillo' && c.standard === 'DIN 912' && c.thread === thread);
  const dk = probe?.headDiameter ?? d * 1.6;
  const k = probe?.headHeight ?? d;
  // cajeado: alto de la cabeza + 0,5 (queda apenas hundida); si la tabla es muy fina, cabeza a la vista
  const cbDepth = T - (k + 0.5) >= 4 ? k + 0.5 : 0;
  const grip = T - cbDepth + Math.max(0, gap);
  const need = A.axis === 'z' ? grip + ENGAGEMENT * d : grip + pA.slot.neckDepth + Math.max(4, d * 0.6);
  const screw = cat.components.filter((c) => c.category === 'tornillo' && c.standard === 'DIN 912' && c.thread === thread && (c.length ?? 0) >= need).sort((a, b) => (a.length ?? 0) - (b.length ?? 0))[0];
  return { thread, d, dk, k, cbDepth, cbD: Math.ceil(dk + 1), clearance: CLEARANCE[thread] ?? d + 1, grip, need, screw, onBore, nut };
}

function throughScrew(def: FreeScrew, tag: string, members: Member[], panels: Panel[], cat: Catalog, out: FreeScrewResult) {
  const A = members.find((m) => m.key === def.a);
  if (!A) {
    out.warnings.push({ severity: 'advertencia', code: 'tornillo-sin-pieza', message: `Tornillo ${tag}: el perfil donde enroscaba ya no existe.`, refs: [] });
    return;
  }
  const pA = cat.profiles.find((p) => p.id === A.profileId)!;
  const x = def.rel ? A.start[0] + def.rel[0] : def.x ?? A.start[0];
  const y = def.rel ? A.start[1] + def.rel[1] : def.y ?? A.start[1];
  const zs = supportTop(A, pA);
  const pn = boardAt(panels, x, y, zs);
  if (!pn) {
    out.warnings.push({ severity: 'advertencia', code: 'tornillo-sin-tabla', message: `Tornillo ${tag}: ya no hay una tabla apoyada sobre ${A.id} en ese punto (se movió o se borró).`, refs: [A.id] });
    return;
  }
  const T = pn.size[2];
  const gap = pn.min[2] - zs;
  const sp = throughSpec(A, pA, x, y, T, cat, gap);
  if (gap > 1) out.warnings.push({ severity: 'advertencia', code: 'tabla-separada', message: `Tornillo ${tag}: entre ${pn.id} y ${A.id} quedan ${Math.round(gap * 10) / 10} mm de luz; el tornillo se alargó para llegar, pero la tabla no apoya: bajala hasta el perfil o poné un separador.`, refs: [pn.id, A.id] });
  if (!sp.screw) {
    out.warnings.push({ severity: 'error', code: 'sin-tornillo', message: `Tornillo ${tag}: no hay DIN 912 ${sp.thread} de ≥ ${Math.ceil(sp.need)} mm en el catálogo.`, refs: [A.id] });
    return;
  }
  const L = sp.screw.length ?? sp.need;
  const top = pn.min[2] + T;
  const from: Vec3 = [x, y, top - sp.cbDepth];
  const to: Vec3 = [x, y, from[2] - L];
  out.screws.push({ jointId: tag, itemId: sp.screw.id, from, to, diameter: sp.d, headDiameter: sp.screw.headDiameter ?? sp.dk, headHeight: sp.screw.headHeight ?? sp.k, hidden: false, jointKey: `libre:${def.id}`, uv: [0, 0] });
  out.hardware.push({ itemId: sp.screw.id, qty: 1, jointId: null, reason: `Tornillo ${tag} (a través de ${pn.id})` });
  pn.holes = [...(pn.holes ?? []), { at: [x, y], d: sp.clearance, cb: sp.cbDepth ? { d: sp.cbD, depth: Math.round(sp.cbDepth * 10) / 10 } : undefined, tag }];
  if (!sp.cbDepth) out.warnings.push({ severity: 'info', code: 'tabla-fina-cabeza', message: `Tornillo ${tag}: ${pn.id} es muy fina para hundir la cabeza (${T} mm); la cabeza queda a la vista sobre la tabla.`, refs: [pn.id] });
  const engagement = L - sp.grip;
  if (A.axis === 'z') {
    A.machining.push({ kind: 'roscado-extremo', position: A.length, face: 'B', axis: 'z', offset: 0, diameter: sp.d, depth: Math.ceil(engagement + 3), thread: sp.thread, jointId: tag, note: `Rosca ${sp.thread} para el tornillo ${tag} (desde arriba, a través de ${pn.id})${sp.onBore ? '' : ' · ¡no coincide con un orificio axial!'}` });
    if (!sp.onBore) out.warnings.push({ severity: 'advertencia', code: 'tornillo-fuera-de-orificio', message: `Tornillo ${tag}: no coincide con un orificio axial de ${A.id} (habría que perforar y roscar el aluminio macizo).`, refs: [A.id] });
  } else {
    if (sp.nut) out.hardware.push({ itemId: sp.nut, qty: 1, jointId: null, reason: `Tuerca del tornillo ${tag} (en la ranura de arriba de ${A.id})` });
    if (engagement > pA.slot.innerDepth + 2) out.warnings.push({ severity: 'advertencia', code: 'tornillo-largo', message: `Tornillo ${tag}: ${sp.thread}×${L} sobresale ${Math.round(engagement - pA.slot.innerDepth)} mm más allá del fondo de la ranura de ${A.id}; conviene uno más corto.`, refs: [A.id] });
  }
}

export interface BoardScrewCandidate {
  def: Omit<FreeScrew, 'id'>;
  from: Vec3;
  to: Vec3;
  snapped: 'orificio' | 'ranura';
  label: string;
  note: string;
}

/** Apuntando a la cara de arriba de una tabla: se imanta a los orificios de los perfiles verticales que terminan debajo, o al eje de la ranura de arriba de un perfil horizontal. */
export function findBoardScrewCandidate(pn: Panel, hit: Vec3, normal: Vec3, members: RawMember[], cat: Catalog): BoardScrewCandidate | { error: string } {
  if (pn.normal || normal[2] < 0.7) return { error: 'apuntá a la cara de arriba de una tabla acostada' };
  if (pn.look.core === 'vidrio' || pn.look.core === 'acrilico') return { error: 'el vidrio no se perfora acá' };
  const zb = pn.min[2];
  const T = pn.size[2];
  let best: { d: number; A: RawMember; x: number; y: number; snapped: 'orificio' | 'ranura'; label: string } | null = null;
  for (const A of members) {
    const pA = cat.profiles.find((p) => p.id === A.profileId);
    if (!pA || zb - supportTop(A, pA) < GAP_MIN || zb - supportTop(A, pA) > GAP_MAX) continue;
    const ext = sectionExtents(A, pA);
    if (A.axis === 'z') {
      const vAxis = otherAxis(A.axis, A.widthAxis);
      for (const bp of borePositions(pA)) {
        const w: Vec3 = [...A.start];
        w[axisIndex(A.widthAxis)] += bp.uv[0];
        w[axisIndex(vAxis)] += bp.uv[1];
        const dd = Math.hypot(w[0] - hit[0], w[1] - hit[1]);
        if (dd < Math.max(25, pA.module * 0.8) && (!best || dd < best.d)) best = { d: dd, A, x: w[0], y: w[1], snapped: 'orificio', label: `${A.id ?? A.key} · ${bp.label}` };
      }
    } else {
      const i = axisIndex(A.axis);
      const crossAx = otherAxis(A.axis, 'z');
      const j = axisIndex(crossAx);
      const t = hit[i] - A.start[i];
      if (t < 6 || t > A.length - 6) continue;
      const off = hit[j] - A.start[j];
      if (Math.abs(off) > ext[crossAx] / 2 + 6) continue;
      const slots = Array.from({ length: Math.max(1, Math.round(ext[crossAx] / pA.module)) }, (_, k) => -ext[crossAx] / 2 + pA.module / 2 + k * pA.module);
      const c = slots.reduce((a, b) => (Math.abs(b - off) < Math.abs(a - off) ? b : a));
      const dd = Math.abs(c - off) + 30; // prioridad a los orificios de las patas
      const p: [number, number] = [0, 0];
      p[i] = A.start[i] + Math.min(A.length - 6, Math.max(6, Math.round(t / 5) * 5));
      p[j] = A.start[j] + c;
      if (!best || dd < best.d) best = { d: dd, A, x: p[0], y: p[1], snapped: 'ranura', label: `${A.id ?? A.key} · ranura de arriba` };
    }
  }
  if (!best) {
    // decir qué tiene más cerca debajo, para saber qué corregir
    let near: { id: string; gap: number; d: number } | null = null;
    for (const A of members) {
      const pA = cat.profiles.find((p) => p.id === A.profileId);
      if (!pA) continue;
      const ext = sectionExtents(A, pA);
      const lo = [A.start[0] - ext.x / 2, A.start[1] - ext.y / 2];
      const hi = [A.start[0] + ext.x / 2 + (A.axis === 'x' ? A.length : 0), A.start[1] + ext.y / 2 + (A.axis === 'y' ? A.length : 0)];
      const d = Math.hypot(Math.max(lo[0] - hit[0], 0, hit[0] - hi[0]), Math.max(lo[1] - hit[1], 0, hit[1] - hi[1]));
      const gap = zb - supportTop(A, pA);
      if (d < 60 && gap > -50 && (!near || d < near.d)) near = { id: A.id ?? A.key, gap, d };
    }
    if (near) return { error: near.gap > GAP_MAX ? `la tabla está ${Math.round(near.gap)} mm por encima de ${near.id}: bajala para que apoye` : `${near.id} se mete ${Math.round(-near.gap)} mm dentro de la tabla: subila o acortá el perfil` };
    return { error: 'no hay un perfil justo debajo de la tabla en ese punto (acercá el mouse a una pata o a un perfil que esté debajo)' };
  }
  const pA = cat.profiles.find((p) => p.id === best!.A.profileId)!;
  const sp = throughSpec(best.A, pA, best.x, best.y, T, cat, zb - supportTop(best.A, pA));
  const L = sp.screw?.length ?? sp.need;
  const from: Vec3 = [best.x, best.y, zb + T - sp.cbDepth];
  const to: Vec3 = [best.x, best.y, from[2] - L];
  const note = `${sp.thread}×${sp.screw?.length ?? '?'} · agujero Ø${sp.clearance}${sp.cbDepth ? ` + cajeado Ø${sp.cbD} × ${Math.round(sp.cbDepth * 10) / 10} mm (cabeza al ras)` : ' (tabla fina: cabeza a la vista)'}${best.snapped === 'ranura' ? ' · con tuerca martillo' : ''}${zb - supportTop(best.A, pA) > 1 ? ` · ojo: la tabla está ${Math.round((zb - supportTop(best.A, pA)) * 10) / 10} mm separada del perfil` : ''}`;
  return { def: { a: best.A.key, dir: 'z', sign: 1, pos: 0, offset: 0, through: true, x: best.x, y: best.y, rel: [Math.round((best.x - best.A.start[0]) * 10) / 10, Math.round((best.y - best.A.start[1]) * 10) / 10] }, from, to, snapped: best.snapped, label: best.label, note };
}

export const unitAxis = unit;
