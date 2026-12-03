import type { Axis, Catalog, FreeScrew, HardwareUse, Member, Screw, Vec3, Warning } from '../domain/types';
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

export function resolveFreeScrews(defs: FreeScrew[], members: Member[], cat: Catalog): FreeScrewResult {
  const out: FreeScrewResult = { screws: [], hardware: [], warnings: [] };
  defs.forEach((def, i) => {
    const tag = `T${i + 1}`;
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

export const unitAxis = unit;
