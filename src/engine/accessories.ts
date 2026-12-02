import type { Assembly, Axis, Catalog, Member, Vec3 } from '../domain/types';
import { add, axisIndex, otherAxis, scale, sectionExtents, sub, unit } from '../domain/geometry';

// ============================================================================
// Geometría 3D de herrajes derivada del ensamble (misma fuente que BOM y
// planos): tornillos, agujeros, escuadras, patas niveladoras y tapas.
// Coordenadas del mueble (Z arriba), mm.
// ============================================================================

export type AccGroup = 'tornillos' | 'agujeros' | 'herrajes';

export type AccPrim =
  | { kind: 'cyl'; a: Vec3; b: Vec3; r: number; color: string; metal: number; group: AccGroup; hex?: boolean }
  | { kind: 'box'; center: Vec3; size: Vec3; color: string; metal: number; group: AccGroup };

const STEEL = '#8b8f96';
const DARK = '#2a2c30';
const HOLE = '#0b0c0e';
const CAST = '#b7bbc1';

const len = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const norm = (v: Vec3): Vec3 => {
  const l = len(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

function boxAlong(center: Vec3, sizes: Partial<Record<Axis, number>>, color: string, metal: number, group: AccGroup): AccPrim {
  return { kind: 'box', center, size: [sizes.x ?? 1, sizes.y ?? 1, sizes.z ?? 1], color, metal, group };
}

export function buildAccessories(asm: Assembly, cat: Catalog): AccPrim[] {
  const out: AccPrim[] = [];
  const prof = (id: string) => cat.profiles.find((p) => p.id === id)!;
  const byKey = new Map(asm.members.map((m) => [m.key, m]));
  const { min, max } = asm.bbox;
  const ctr: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];

  // ------------------------------------------------------------- tornillos
  for (const s of asm.screws) {
    out.push({ kind: 'cyl', a: s.from, b: s.to, r: s.diameter / 2, color: STEEL, metal: 0.7, group: 'tornillos' });
    const u = norm(sub(s.from, s.to)); // hacia la cabeza
    const top = add(s.from, scale(u, s.headHeight));
    out.push({ kind: 'cyl', a: s.from, b: top, r: s.headDiameter / 2, color: DARK, metal: 0.6, group: 'tornillos' });
    out.push({ kind: 'cyl', a: add(top, scale(u, -s.headHeight * 0.5)), b: add(top, scale(u, 0.05)), r: s.headDiameter * 0.27, color: HOLE, metal: 0, group: 'tornillos', hex: true });
  }

  // ------------------------------------------------------------- agujeros
  for (const m of asm.members) {
    const p = prof(m.profileId);
    const ext = sectionExtents(m, p);
    for (const h of m.machining) {
      if (h.kind === 'roscado-extremo') {
        const endPt: Vec3 = [...m.start];
        endPt[axisIndex(m.axis)] += h.face === 'A' ? 0 : m.length;
        const n = scale(unit(m.axis), h.face === 'A' ? -1 : 1);
        out.push({ kind: 'cyl', a: add(endPt, scale(n, -0.3)), b: add(endPt, scale(n, 0.25)), r: (h.diameter * 0.85) / 2, color: HOLE, metal: 0, group: 'agujeros' });
        continue;
      }
      if (!h.axis) continue;
      const third = otherAxis(m.axis, h.axis);
      const c: Vec3 = add(add([...m.start], scale(unit(m.axis), h.position)), scale(unit(third), h.offset));
      const sign = h.face.startsWith('-') ? -1 : 1;
      const half = ext[h.axis] / 2;
      const faces = h.kind === 'perforacion-pasante' ? [1, -1] : [sign];
      for (const f of faces) {
        if (h.kind === 'perforacion-pasante' && f === sign && m.machining.some((x) => x.kind === 'perforacion-acceso' && x.jointId === h.jointId && Math.abs(x.position - h.position) < 0.1)) continue;
        const ctrFace: Vec3 = [...c];
        ctrFace[axisIndex(h.axis)] += f * half;
        const n = scale(unit(h.axis), f);
        out.push({ kind: 'cyl', a: add(ctrFace, scale(n, -0.4)), b: add(ctrFace, scale(n, 0.3)), r: h.diameter / 2, color: HOLE, metal: 0, group: 'agujeros' });
      }
    }
  }

  // ------------------------------------------------------------- escuadras
  for (const j of asm.joints) {
    if (j.spec.bracketType === 'ninguna' || j.spec.bracketCount <= 0) continue;
    const a = byKey.get(j.a);
    const b = byKey.get(j.b);
    if (!a || !b) continue;
    const pa = prof(a.profileId);
    const pb = prof(b.profileId);
    const dir = norm(j.direction as Vec3); // de b hacia a
    const aAx = a.axis;
    const t = otherAxis(aAx, b.axis);
    const extB = sectionExtents(b, pb);
    const sToCenter = Math.sign(ctr[axisIndex(aAx)] - j.point[axisIndex(aAx)]) || 1;
    const sides = [sToCenter, -sToCenter].slice(0, Math.min(2, j.spec.bracketCount));
    const external = j.spec.bracketType === 'exterior';
    const mod = Math.min(pa.module, pb.module);
    for (const s of sides) {
      const sv = scale(unit(aAx), s);
      const C = add(j.point, scale(sv, extB[aAx] / 2));
      if (external) {
        const L = 2 * mod - 1;
        const th = Math.max(3, mod * 0.1);
        const w = mod * 0.9;
        // ala sobre la cara de b (normal s·aAx)
        const c1 = add(add(C, scale(dir, -L / 2)), scale(sv, th / 2));
        out.push(boxAlong(c1, { [b.axis]: L, [aAx]: th, [t]: w }, CAST, 0.55, 'herrajes'));
        // ala sobre la cara de contacto de a (normal −dir)
        const c2 = add(add(C, scale(sv, L / 2)), scale(dir, -th / 2));
        out.push(boxAlong(c2, { [aAx]: L, [b.axis]: th, [t]: w }, CAST, 0.55, 'herrajes'));
        // refuerzo diagonal (aproximado como bloque chico en el rincón)
        out.push(boxAlong(add(add(C, scale(sv, th + 4)), scale(dir, -(th + 4))), { [aAx]: 8, [b.axis]: 8, [t]: 3 }, CAST, 0.55, 'herrajes'));
        // tornillos cabeza botón
        const d1 = add(add(C, scale(dir, -L * 0.62)), scale(sv, th));
        out.push({ kind: 'cyl', a: d1, b: add(d1, scale(sv, 4.4)), r: 7, color: STEEL, metal: 0.7, group: 'herrajes' });
        const d2 = add(add(C, scale(sv, L * 0.62)), scale(dir, -th));
        out.push({ kind: 'cyl', a: d2, b: add(d2, scale(dir, -4.4)), r: 7, color: STEEL, metal: 0.7, group: 'herrajes' });
      } else {
        const L = 31.5 * (mod / 40);
        const inB = pb.slot.neckDepth + 2.5;
        const inA = pa.slot.neckDepth + 2.5;
        const w = Math.min(pb.slot.innerWidth, pa.slot.innerWidth) * 0.55;
        const th = 5;
        const c1 = add(add(C, scale(dir, -L / 2)), scale(sv, -inB));
        out.push(boxAlong(c1, { [b.axis]: L, [aAx]: th, [t]: w }, DARK, 0.5, 'herrajes'));
        const c2 = add(add(C, scale(sv, L / 2)), scale(dir, inA));
        out.push(boxAlong(c2, { [aAx]: L, [b.axis]: th, [t]: w }, DARK, 0.5, 'herrajes'));
      }
    }
  }

  // ------------------------------------------------- niveladores y tapas
  for (const m of asm.members) {
    const p = prof(m.profileId);
    const ext = sectionExtents(m, p);
    m.ends.forEach((e, i) => {
      const endPt: Vec3 = [...m.start];
      endPt[axisIndex(m.axis)] += i === 0 ? 0 : m.length;
      const n = scale(unit(m.axis), i === 0 ? -1 : 1);
      if (e.kind === 'nivelador' && m.axis === 'z') {
        const floor: Vec3 = [endPt[0], endPt[1], 0];
        const baseH = Math.min(6, Math.max(2, endPt[2] * 0.5));
        out.push({ kind: 'cyl', a: floor, b: [floor[0], floor[1], baseH], r: Math.min(ext.x, ext.y) / 2, color: DARK, metal: 0.2, group: 'herrajes' });
        out.push({ kind: 'cyl', a: [floor[0], floor[1], baseH], b: endPt, r: 4, color: STEEL, metal: 0.7, group: 'herrajes' });
      } else if (e.cap) {
        const c = add(endPt, scale(n, 1));
        const size: Partial<Record<Axis, number>> = { x: ext.x, y: ext.y, z: ext.z };
        size[m.axis] = 2;
        out.push(boxAlong(c, size, '#1c1d20', 0.1, 'herrajes'));
      }
    });
  }
  return out;
}

export function memberById(asm: Assembly, id: string): Member | undefined {
  return asm.members.find((m) => m.id === id);
}
