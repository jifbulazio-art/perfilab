import type { Assembly, Axis, Catalog, Member, Vec3 } from '../domain/types';
import { add, axisIndex, otherAxis, scale, sectionExtents, sub, unit } from '../domain/geometry';

// ============================================================================
// Herrajes en 3D derivados del ensamble (misma fuente que BOM y planos).
// Cada pieza es un objeto seleccionable con su información. Coordenadas del
// mueble (Z arriba), mm. La forma detallada se arma en el visor.
// ============================================================================

export type AccGroup = 'tornillos' | 'agujeros' | 'acceso' | 'herrajes' | 'escuadras-libres' | 'estructura';
export interface AccPick {
  jointKey: string;
  side: number;
  used: boolean;
}
export interface AccInfo {
  title: string;
  lines: [string, string][];
  ref: { type: 'bracket'; jointKey: string; side: number } | { type: 'screw'; jointId: string; jointKey?: string; uv?: [number, number] } | { type: 'free-screw'; id: string } | { type: 'foot'; memberId: string } | { type: 'cap'; memberId: string; end?: 0 | 1 } | { type: 'hole' } | { type: 'pad' } | { type: 'corner'; key: string };
}

interface Base {
  id: string;
  group: AccGroup;
  /** tabla (o prefijo de piezas de un cajón, terminado en '-') a la que pertenece: si se oculta, se oculta también */
  owner?: string;
  info?: AccInfo;
}

export type AccPrim =
  | (Base & { kind: 'cyl'; a: Vec3; b: Vec3; r: number; color: string; metal: number; pick?: AccPick })
  | (Base & { kind: 'box'; center: Vec3; size: Vec3; color: string; metal: number; pick?: AccPick })
  | (Base & { kind: 'ring'; center: Vec3; axis: Vec3; r: number; color: string })
  /** tornillo: origen = asiento de la cabeza; u = hacia la cabeza; largo = vástago */
  | (Base & { kind: 'screw'; origin: Vec3; u: Vec3; length: number; d: number; dk: number; k: number; head: 'allen' | 'boton' })
  /** escuadra: marco local X = a lo largo de la pieza continua, Y = a lo largo de la pieza a tope, Z = ancho */
  | (Base & {
      kind: 'bracket';
      origin: Vec3;
      X: Vec3;
      Y: Vec3;
      Z: Vec3;
      type: 'interna' | 'exterior';
      L: number;
      slot: { opening: number; neck: number; innerWidth: number; innerDepth: number };
      module: number;
      pick: AccPick;
    })
  /** tapón / tapa: placa redondeada pegada al extremo del perfil (n = hacia afuera) */
  | (Base & { kind: 'cap'; origin: Vec3; n: Vec3; U: Vec3; V: Vec3; su: number; sv: number; th: number; r: number; color: string })
  | (Base & { kind: 'leveler'; floor: Vec3; top: Vec3; baseR: number; rodR: number })
  /** unión de esquina de 3 perfiles: cubo externo o escuadra triple (esquinero) */
  | (Base & { kind: 'corner'; mode: 'bloque' | 'triple'; center: Vec3; dirs: Vec3; module: number; slot: { opening: number; neck: number; innerWidth: number; innerDepth: number }; capColor: string; caps: boolean; r: number; rotZ?: number });

const HOLE = '#0b0c0e';
const len = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const norm = (v: Vec3): Vec3 => {
  const l = len(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function buildAccessories(asm: Assembly, cat: Catalog, capColor = '#1c1d20', cornerCapColor = capColor, cornerCaps = true): AccPrim[] {
  const out: AccPrim[] = [];
  const prof = (id: string) => cat.profiles.find((p) => p.id === id)!;
  const comp = (id: string | null) => cat.components.find((c) => c.id === id);
  const byKey = new Map(asm.members.map((m) => [m.key, m]));
  const jById = new Map(asm.joints.map((j) => [j.id, j]));

  // ------------------------------------------------------------- tornillos
  asm.screws.forEach((s, i) => {
    const u = norm(sub(s.from, s.to));
    const c = comp(s.itemId);
    const j = jById.get(s.jointId);
    out.push({
      id: `tornillo-${i}`,
      kind: 'screw',
      group: 'tornillos',
      origin: s.from,
      u,
      length: len(sub(s.from, s.to)),
      d: s.diameter,
      dk: s.headDiameter,
      k: s.headHeight,
      head: 'allen',
      info: {
        title: c?.name ?? 'Tornillo',
        lines: [
          ['Unión', `${s.jointId}${j ? ` · ${j.label}` : ''}`],
          ['Norma', c?.standard ?? '—'],
          ['Cabeza', s.hidden ? `escondida en la ranura opuesta (acceso Ø${Math.ceil(s.headDiameter + 1)})` : 'a la vista'],
          ['Ubicación', 'fija: entra en el orificio axial de la pieza a tope'],
        ],
        ref: s.jointKey.startsWith('libre:') ? { type: 'free-screw', id: s.jointKey.slice(6) } : { type: 'screw', jointId: s.jointId, jointKey: s.jointKey, uv: s.uv },
      },
    });
  });

  // ---------------------------------------------- agujeros y accesos a cabeza
  for (const m of asm.members) {
    const p = prof(m.profileId);
    const ext = sectionExtents(m, p);
    for (const h of m.machining) {
      if (h.kind === 'roscado-extremo') {
        const endPt: Vec3 = [...m.start];
        endPt[axisIndex(m.axis)] += h.face === 'A' ? 0 : m.length;
        const n = scale(unit(m.axis), h.face === 'A' ? -1 : 1);
        out.push({ id: `rosca-${m.id}-${h.face}-${h.position}`, kind: 'cyl', group: 'agujeros', a: add(endPt, scale(n, -0.3)), b: add(endPt, scale(n, 0.25)), r: (h.diameter * 0.85) / 2, color: HOLE, metal: 0 });
        continue;
      }
      if (!h.axis) continue;
      const third = otherAxis(m.axis, h.axis);
      const c: Vec3 = add(add([...m.start], scale(unit(m.axis), h.position)), scale(unit(third), h.offset));
      const sign = h.face.startsWith('-') ? -1 : 1;
      const half = ext[h.axis] / 2;
      if (h.kind === 'perforacion-acceso') {
        // el "comido" de la ranura: siempre visible (es parte de la pieza mecanizada)
        const f: Vec3 = [...c];
        f[axisIndex(h.axis)] += sign * half;
        const n = scale(unit(h.axis), sign);
        out.push({ id: `acceso-${m.id}-${h.position}`, kind: 'ring', group: 'agujeros', center: add(f, scale(n, 0.3)), axis: n, r: h.diameter / 2, color: '#ff5c5c' });
        continue;
      }
      for (const f of [1, -1]) {
        if (f === sign && m.machining.some((x) => x.kind === 'perforacion-acceso' && x.jointId === h.jointId && Math.abs(x.position - h.position) < 0.1)) continue;
        const ctrFace: Vec3 = [...c];
        ctrFace[axisIndex(h.axis)] += f * half;
        const n = scale(unit(h.axis), f);
        out.push({ id: `perf-${m.id}-${h.position}-${f}`, kind: 'ring', group: 'agujeros', center: add(ctrFace, scale(n, 0.3)), axis: n, r: h.diameter / 2, color: '#ff5c5c' });
      }
    }
  }

  // ------------------------------------------------------- uniones de esquina
  for (const c of asm.corners ?? []) {
    if (c.mode === 'normal') continue;
    const ms = c.members.map((k) => byKey.get(k)).filter((m): m is NonNullable<typeof m> => !!m);
    if (!ms.length) continue;
    const p = prof(ms[0].profileId);
    const item = comp(c.mode === 'bloque' ? c.blockItem : c.tripleItem);
    out.push({
      id: `esquina-${c.key}`,
      kind: 'corner',
      group: 'estructura',
      mode: c.mode,
      center: c.center,
      dirs: c.dirs,
      module: c.module,
      slot: { opening: p.slot.opening, neck: p.slot.neckDepth, innerWidth: p.slot.innerWidth, innerDepth: p.slot.innerDepth },
      capColor: cornerCapColor,
      caps: cornerCaps,
      r: p.cornerRadius ?? (p.series === '40' ? 3 : 1.5),
      info: {
        title: item?.name ?? (c.mode === 'bloque' ? 'Bloque de unión triple' : 'Escuadra triple'),
        lines: [
          ['Esquina', ms.map((m) => m.id).join(' · ')],
          ['Unión', c.mode === 'bloque' ? `cubo ${c.nominal}: cada perfil termina contra una cara y se atornilla al orificio central (ranuras libres)` : 'tapa sobre la punta del parado con brazos en las ranuras de afuera (1 en cada acostado, 2 pestañas en el parado), 6 prisioneros'],
        ],
        ref: { type: 'corner', key: c.key },
      },
    });
  }

  // ------------------------------------------------------------- escuadras
  for (const bp of asm.brackets) {
    const j = { point: bp.point, direction: bp.direction, label: bp.label };
    const a = byKey.get(bp.a);
    const b = byKey.get(bp.b);
    if (!a || !b) continue;
    const pa = prof(a.profileId);
    const pb = prof(b.profileId);
    const dir = norm(j.direction as Vec3); // de b hacia a
    const extB = sectionExtents(b, pb);
    const mod = Math.min(pa.module, pb.module);
    const X = scale(unit(a.axis), bp.side);
    const Y = scale(dir, -1);
    const Z = norm(cross(X, Y));
    const origin = add(j.point, scale(X, extB[a.axis] / 2));
    const c = comp(bp.itemId);
    out.push({
      id: `escuadra-${bp.jointKey}-${bp.side}`,
      kind: 'bracket',
      group: bp.used ? 'herrajes' : 'escuadras-libres',
      origin,
      X,
      Y,
      Z,
      type: bp.type,
      L: bp.type === 'exterior' ? 2 * mod - 1 : 31.5 * (mod / 40),
      slot: { opening: Math.min(pa.slot.opening, pb.slot.opening), neck: Math.min(pa.slot.neckDepth, pb.slot.neckDepth), innerWidth: Math.min(pa.slot.innerWidth, pb.slot.innerWidth), innerDepth: Math.min(pa.slot.innerDepth, pb.slot.innerDepth) },
      module: mod,
      pick: { jointKey: bp.jointKey, side: bp.side, used: bp.used },
      info: {
        title: c?.name ?? 'Escuadra',
        lines: [
          ['Unión', `${bp.jointId} · ${j.label}`],
          ['Entre', `${a.id} y ${b.id}`],
          ['Tipo', bp.type === 'exterior' ? 'exterior reforzada (tornillos aparte)' : 'interna oculta (trae 2 tornillos)'],
          ['Estado', bp.used ? 'colocada' : 'lugar libre'],
        ],
        ref: { type: 'bracket', jointKey: bp.jointKey, side: bp.side },
      },
    });
    if (bp.used && bp.type === 'exterior') {
      // tornillos cabeza botón (con tuerca martillo dentro de la ranura) en cada ala
      const th = Math.max(3, mod * 0.1);
      const L = 2 * mod - 1;
      const s1 = add(add(origin, scale(Y, L * 0.62)), scale(X, th));
      const s2 = add(add(origin, scale(X, L * 0.62)), scale(Y, th));
      const info: AccInfo = { title: 'Tornillo cabeza botón M8×16 + tuerca martillo', lines: [['Escuadra', bp.jointId]], ref: { type: 'screw', jointId: bp.jointId } };
      out.push({ id: `boton-${bp.jointKey}-${bp.side}-1`, kind: 'screw', group: 'tornillos', origin: s1, u: X, length: 14, d: 8, dk: 14, k: 4.4, head: 'boton', info });
      out.push({ id: `boton-${bp.jointKey}-${bp.side}-2`, kind: 'screw', group: 'tornillos', origin: s2, u: Y, length: 14, d: 8, dk: 14, k: 4.4, head: 'boton', info });
    }
  }

  // ------------------------------------------------- pies y tapas
  for (const m of asm.members) {
    const p = prof(m.profileId);
    const ext = sectionExtents(m, p);
    const perp = (['x', 'y', 'z'] as Axis[]).filter((x) => x !== m.axis);
    m.ends.forEach((e, i) => {
      const endPt: Vec3 = [...m.start];
      endPt[axisIndex(m.axis)] += i === 0 ? 0 : m.length;
      const n = scale(unit(m.axis), i === 0 ? -1 : 1);
      if (e.kind === 'nivelador' && m.axis === 'z') {
        const lev = cat.components.find((c) => c.category === 'nivelador' && c.series.includes(p.series));
        out.push({
          id: `nivelador-${m.id}`,
          kind: 'leveler',
          group: 'herrajes',
          floor: [endPt[0], endPt[1], 0],
          top: endPt,
          baseR: Math.min(ext.x, ext.y) / 2,
          rodR: 4,
          info: { title: lev?.name ?? 'Pata niveladora', lines: [['Pata', m.id], ['Altura', `${endPt[2].toFixed(1)} mm (regulable)`]], ref: { type: 'foot', memberId: m.id } },
        });
      } else if (e.kind === 'tapon' || e.cap) {
        const isFoot = e.kind === 'tapon';
        const th = isFoot && m.axis === 'z' ? Math.max(1, endPt[2]) : 3.5;
        out.push({
          id: `${isFoot ? 'tapon' : 'tapa'}-${m.id}-${i}`,
          kind: 'cap',
          group: 'herrajes',
          origin: endPt,
          n,
          U: unit(perp[0]),
          V: unit(perp[1]),
          su: ext[perp[0]],
          sv: ext[perp[1]],
          th,
          r: p.cornerRadius ?? (p.series === '40' ? 3 : 1.5),
          color: capColor,
          info: { title: isFoot ? `Tapón-pie ${p.nominal}` : `Tapa terminal ${p.nominal}`, lines: [['Pieza', `${m.id} · extremo ${i === 0 ? 'A' : 'B'}`], ['Espesor', `${th.toFixed(1)} mm`]], ref: isFoot ? { type: 'foot', memberId: m.id } : { type: 'cap', memberId: m.id, end: i as 0 | 1 } },
        });
      }
    });
  }
  // ids únicos (dos mecanizados pueden coincidir en posición)
  const seen = new Map<string, number>();
  for (const p of out) {
    const n = seen.get(p.id) ?? 0;
    seen.set(p.id, n + 1);
    if (n) p.id = `${p.id}#${n}`;
  }
  // ------------------------------------------------------- apoyos del vidrio
  for (const pd of asm.pads ?? []) {
    const it = comp(pd.itemId);
    out.push({
      id: `pad-${pd.id}`,
      owner: pd.panel ?? 'tabla',
      kind: 'cyl',
      group: 'herrajes',
      a: pd.base,
      b: [pd.base[0], pd.base[1], pd.top],
      r: pd.d / 2,
      color: pd.kind === 'adhesivo' ? '#d7e6ea' : '#2b2c30',
      metal: 0,
      info: { title: it?.name ?? 'Tope de goma', lines: [['Medida', `Ø${pd.d} × ${Math.round((pd.top - pd.base[2]) * 10) / 10} mm`], ['Material', it?.material ?? 'goma'], ['Nota', it?.notes ?? '']], ref: { type: 'pad' } },
    });
  }
  // ------------------------------------------------------- rieles de cajones
  for (const sl of asm.slides ?? []) {
    const it = comp(sl.itemId);
    out.push({
      id: `riel-${sl.id}`,
      owner: `cajon-${sl.id.split('-')[0]}-`,
      kind: 'box',
      group: 'herrajes',
      center: [(sl.min[0] + sl.max[0]) / 2, (sl.min[1] + sl.max[1]) / 2, (sl.min[2] + sl.max[2]) / 2],
      size: [sl.max[0] - sl.min[0], sl.max[1] - sl.min[1], sl.max[2] - sl.min[2]],
      color: sl.itemId === 'riel-epoxi' ? '#e9e7e1' : '#9da3aa',
      metal: sl.itemId === 'riel-epoxi' ? 0 : 0.7,
      info: { title: it?.name ?? 'Riel de cajón', lines: [['Cajón', sl.drawer], ['Largo', `${sl.length} mm`], ['Nota', it?.notes ?? '']], ref: { type: 'pad' } },
    });
  }
  return out;
}

export function memberById(asm: Assembly, id: string): Member | undefined {
  return asm.members.find((m) => m.id === id);
}
