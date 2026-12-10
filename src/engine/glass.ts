import type { Catalog, ExtraPanel, GlassPad, HardwareUse, Member, Panel, Screw, Warning } from '../domain/types';
import { axisIndex, memberBox, sectionExtents } from '../domain/geometry';
import type { GeneratedStructure } from '../typologies/types';

type GlassInfo = NonNullable<GeneratedStructure['finishing']['glass']>;

/** Ø del agujero de acceso a la cabeza del tornillo (el mismo que lleva el tope de goma). */
function accessHoleD(screws: Screw[], series: string | undefined): number {
  const h = screws.find((s) => s.hidden);
  if (h) return Math.ceil(h.headDiameter + 1);
  return series === '20' ? 10 : series === '30' ? 11 : 14;
}

/** Perfora el agujero de acceso en la cara superior del perfil para alojar un tope (queda como mecanizado). */
function drillPadHole(m: Member, prof: { slot: { neckDepth: number } }, x: number, y: number, d: number) {
  const i = axisIndex(m.axis);
  const j = i === 0 ? 1 : 0;
  const pos = (i === 0 ? x : y) - m.start[i];
  const off = (j === 0 ? x : y) - m.start[j];
  if (m.machining.some((k) => k.kind === 'perforacion-acceso' && k.face === '+z' && Math.abs(k.position - pos) < 5)) return;
  m.machining.push({ kind: 'perforacion-acceso', position: pos, face: '+z', axis: 'z', offset: off, diameter: d, depth: Math.round(prof.slot.neckDepth * 10) / 10, thread: null, jointId: '', note: 'Alojamiento del tope de goma del vidrio (mismo Ø que el acceso a la cabeza de los tornillos)' });
}

/**
 * Apoyos de goma para una tabla de vidrio/acrílico apoyada, y burlete para la
 * calada. Las posiciones salen de la geometría real (tornillos y perfiles).
 */
export function glassSupports(info: GlassInfo, panels: Panel[], members: Member[], screws: Screw[], cat: Catalog, hardware: HardwareUse[], warnings: Warning[], notes: string[]): GlassPad[] {
  const pads: GlassPad[] = [];
  const top = panels[0];
  if (!top) return pads;
  if (info.mount === 'calada') {
    if (!info.gasket) return pads;
    const meters = panels.filter((p) => p.inset && !p.key.startsWith('tabla-extra-')).reduce((a, p) => a + (2 * (p.size[0] + p.size[1])) / 1000, 0);
    const serie = cat.profiles.find((p) => p.id === members[0]?.profileId)?.series ?? '40';
    const item = serie === '20' ? 'burlete-ranura-6' : 'burlete-ranura-8';
    hardware.push({ itemId: item, qty: Math.round(meters * 100) / 100, jointId: null, reason: 'Burlete del vidrio calado (perímetro de las ranuras)' });
    notes.push('Vidrio calado: colocar el burlete en la ranura y el vidrio ANTES de cerrar el último lado del bastidor. El vidrio entra entero en la ranura (no se rebaja).');
    return pads;
  }
  const zFrame = top.min[2] - info.gap;
  const ext = (m: Member) => sectionExtents(m, cat.profiles.find((p) => p.id === m.profileId)!);
  const topMembers = members.filter((m) => m.axis !== 'z' && Math.abs(m.start[2] + ext(m).z / 2 - zFrame) < 0.6);
  const rails = topMembers.filter((m) => m.role === 'larguero-superior');
  const zTopOf = zFrame + info.gap;
  const near = (x: number, y: number) => pads.some((p) => Math.hypot(p.base[0] - x, p.base[1] - y) < 30);

  if (info.support === 'acceso') {
    // tornillos verticales con la cabeza escondida en la cara superior del bastidor
    for (const s of screws) {
      const v = [s.from[0] - s.to[0], s.from[1] - s.to[1], s.from[2] - s.to[2]];
      const len = Math.hypot(v[0], v[1], v[2]);
      if (!s.hidden || len === 0 || v[2] / len < 0.9) continue;
      if (zFrame - s.from[2] > 25 || s.from[2] > zFrame) continue;
      if (near(s.from[0], s.from[1])) continue;
      const headTop = s.from[2] + s.headHeight;
      pads.push({ id: `tope-${pads.length + 1}`, kind: 'acceso', itemId: 'tope-goma-acceso-14', base: [s.from[0], s.from[1], headTop], top: zTopOf, d: Math.ceil(s.headDiameter + 1) });
    }
    if (!pads.length) warnings.push({ severity: 'advertencia', code: 'vidrio-sin-agujeros', message: 'Apoyo del vidrio: no hay tornillos verticales con agujero de acceso en la cara superior (config. B o uniones con escuadras). Usar "tope roscado en la ranura" o almohadillas.', refs: [] });
  }
  const slotPad = (x: number, y: number, why: string) => {
    if (near(x, y)) return;
    if (info.support === 'acceso') {
      // mismo tope, en un agujero igual al de acceso a la cabeza de los tornillos, hecho a propósito
      const m = topMembers.find((r) => {
        const i = axisIndex(r.axis);
        const j = i === 0 ? 1 : 0;
        const t = (i === 0 ? x : y) - r.start[i];
        return t >= 0 && t <= r.length && Math.abs((j === 0 ? x : y) - r.start[j]) < 1;
      });
      const prof = m && cat.profiles.find((q) => q.id === m.profileId);
      const D = accessHoleD(screws, prof?.series);
      const lip = prof?.slot.neckDepth ?? 3;
      if (m && prof) drillPadHole(m, prof, x, y, D);
      pads.push({ id: `tope-${pads.length + 1}`, kind: 'acceso', itemId: 'tope-goma-acceso-14', base: [x, y, zFrame - lip], top: zTopOf, d: D });
      notes.push(`Apoyo del vidrio ${why}: perforar Ø${D} la pared superior del perfil (como el acceso a la cabeza de los tornillos) para alojar el tope.`);
    } else pads.push({ id: `tope-${pads.length + 1}`, kind: info.support, itemId: info.support === 'ranura' ? 'tope-goma-ranura-m6' : 'almohadilla-vidrio', base: [x, y, zFrame], top: zTopOf, d: info.support === 'ranura' ? 15 : 12 });
  };
  if (info.support !== 'acceso') {
    for (const r of rails) {
      const i = axisIndex(r.axis);
      for (const at of [60, r.length - 60]) {
        const p = [...r.start];
        p[i] += at;
        slotPad(p[0], p[1], 'en esquina');
      }
    }
  }
  if (info.mid) {
    const crossXs = topMembers.filter((m) => m.role === 'travesano-superior').map((m) => m.start[0]);
    for (const r of rails) {
      if (r.axis !== 'x') continue;
      const xs = [r.start[0] + r.length / 2, ...crossXs.filter((x) => x > r.start[0] + 100 && x < r.start[0] + r.length - 100)];
      const uniq = xs.filter((x, k) => xs.findIndex((y) => Math.abs(y - x) < 60) === k);
      for (const x of uniq) slotPad(x, r.start[1], 'en el medio del larguero');
    }
  }
  const byItem = new Map<string, number>();
  for (const p of pads) byItem.set(p.itemId, (byItem.get(p.itemId) ?? 0) + 1);
  for (const [itemId, qty] of byItem) hardware.push({ itemId, qty, jointId: null, reason: 'Apoyos de goma del vidrio' });
  if (pads.length) notes.push(`Vidrio apoyado sobre ${pads.length} topes de goma (${info.gap} mm sobre el perfil): el vidrio no toca el aluminio.`);
  const uniqNotes = [...new Set(notes)];
  notes.length = 0;
  notes.push(...uniqNotes);
  return pads;
}

/**
 * Apoyos de goma de las tablas agregadas de vidrio / espejo / acrílico apoyadas:
 * sobre cada tramo de perfil horizontal que queda debajo de la tabla, cerca de
 * las puntas del tramo (y opcionalmente en el medio de los tramos largos).
 */
export function extraGlassPads(defs: ExtraPanel[], panels: Panel[], members: Member[], screws: Screw[], cat: Catalog, hardware: HardwareUse[], notes: string[], start = 0): GlassPad[] {
  const pads: GlassPad[] = [];
  for (const d of defs) {
    if (d.mount === 'calada') continue;
    const pns = panels.filter((p) => p.key.split('~')[0] === `tabla-extra-${d.id}` && !p.inset && !p.normal && (p.look.core === 'vidrio' || p.look.core === 'acrilico'));
    if (!pns.length) continue;
    if (d.glass?.support === 'ninguno') {
      // apoyado directo, sin topes: igual se listan las piezas de abajo
      for (const pn of pns) pn.supports = undefined;
      continue;
    }
    const kind = d.glass?.support ?? 'adhesivo';
    const inset = Math.max(10, d.glass?.inset ?? 50);
    const mine: GlassPad[] = [];
    let drilled = 0;
    // en las esquinas se juntan las puntas de dos perfiles: un solo apoyo
    const near = (x: number, y: number) => mine.some((p) => Math.hypot(p.base[0] - x, p.base[1] - y) < Math.max(40, inset * 2));
    const excl = new Set(d.glass?.exclude ?? []);
    const okOf = new Map<Panel, Set<string>>();
    for (const pn of pns) {
      const zb = pn.min[2];
      // todo lo que queda debajo al alcance de un apoyo; el vidrio descansa sobre lo más alto:
      // lo que está más abajo (p. ej. perfiles bajo una madera) no lleva apoyos
      const own = `tabla-extra-${d.id}`;
      const overlaps = (mn: number[], mx: number[]) => mx[0] > pn.min[0] + 3 && mn[0] < pn.min[0] + pn.size[0] - 3 && mx[1] > pn.min[1] + 3 && mn[1] < pn.min[1] + pn.size[1] - 3;
      const cands: { key: string; name: string; top: number }[] = [];
      for (const m of members) {
        if (m.axis === 'z') continue;
        const prof = cat.profiles.find((p) => p.id === m.profileId);
        if (!prof) continue;
        const bx = memberBox(m, prof);
        if (bx.max[2] > zb + 0.01 || zb - bx.max[2] > 12 || !overlaps(bx.min, bx.max)) continue;
        cands.push({ key: m.key, name: `perfil ${m.id}`, top: bx.max[2] });
      }
      for (const b of panels) {
        const bk = b.key.split('~')[0];
        if (bk === own || b.normal || b.look.core === 'vidrio' || b.look.core === 'acrilico') continue;
        const top = b.min[2] + b.size[2];
        if (top > zb + 0.01 || zb - top > 12 || !overlaps(b.min, [b.min[0] + b.size[0], b.min[1] + b.size[1]])) continue;
        if (!cands.some((c) => c.key === bk)) cands.push({ key: bk, name: `tabla ${b.id}`, top });
      }
      const highest = Math.max(-Infinity, ...cands.filter((c) => !excl.has(c.key)).map((c) => c.top));
      const ok = new Set(cands.filter((c) => !excl.has(c.key) && c.top >= highest - 0.5).map((c) => c.key));
      okOf.set(pn, ok);
      pn.supports = cands.map((c) => ({ ...c, used: ok.has(c.key), why: excl.has(c.key) ? 'quitado' : ok.has(c.key) ? undefined : 'bajo' }));
      const px: [number, number] = [pn.min[0], pn.min[0] + pn.size[0]];
      const py: [number, number] = [pn.min[1], pn.min[1] + pn.size[1]];
      const inside = (x: number, y: number) => x > px[0] + 3 && x < px[1] - 3 && y > py[0] + 3 && y < py[1] - 3 && (!pn.outline || pointInPolygon([x, y], pn.outline));
      if (kind === 'acceso' && members.some((m) => ok.has(m.key))) {
        // primero, en los agujeros de acceso de los tornillos que ya están en la cara de arriba del perfil
        for (const sc of screws) {
          const v = [sc.from[0] - sc.to[0], sc.from[1] - sc.to[1], sc.from[2] - sc.to[2]];
          const len = Math.hypot(v[0], v[1], v[2]);
          if (!sc.hidden || len === 0 || v[2] / len < 0.9) continue;
          if (sc.from[2] > zb || zb - sc.from[2] > 25 + 12) continue;
          if (!inside(sc.from[0], sc.from[1]) || near(sc.from[0], sc.from[1])) continue;
          mine.push({ id: `tope-x${start + pads.length + mine.length + 1}`, kind, itemId: 'tope-goma-acceso-14', base: [sc.from[0], sc.from[1], sc.from[2] + sc.headHeight], top: zb, d: Math.ceil(sc.headDiameter + 1), panel: `tabla-extra-${d.id}` });
        }
      }
      const under = members.flatMap((m) => {
        if (m.axis === 'z' || !ok.has(m.key)) return [];
        const prof = cat.profiles.find((p) => p.id === m.profileId);
        if (!prof) return [];
        const ext = sectionExtents(m, prof);
        const top = m.start[2] + ext.z / 2;
        if (top > zb + 0.01 || zb - top > 12) return [];
        const i = axisIndex(m.axis);
        const j = i === 0 ? 1 : 0;
        const across = m.start[j];
        const pa = i === 0 ? px : py;
        const pc = j === 0 ? px : py;
        if (across < pc[0] || across > pc[1]) return [];
        const a0 = Math.max(m.start[i], pa[0]);
        const a1 = Math.min(m.start[i] + m.length, pa[1]);
        if (a1 - a0 < 20) return [];
        return [{ m, prof, top, i, j, across, pc, a0, a1 }];
      });
      for (const { m, prof, top, i, j, across, pc, a0, a1 } of under) {
        const len = a1 - a0;
        // perfiles del borde: los de más afuera de cada dirección (aunque la tabla tenga voladizo)
        // → apoyos cerca de las puntas; los de adentro (travesaños) sólo con "en el medio"
        const same = under.filter((u) => u.i === i).map((u) => u.across);
        const edge = Math.min(across - pc[0], pc[1] - across) < 60 || Math.abs(across - Math.min(...same)) < 5 || Math.abs(across - Math.max(...same)) < 5;
        const at: number[] = [];
        // punta que muere contra otro perfil horizontal del mismo nivel (travesaño entre largueros):
        // ese rincón ya lo apoya el perfil que pasa de largo, sobre la pata → sin goma acá
        const abuts = (t: number) => {
          if (Math.abs(t - m.start[i]) > 1 && Math.abs(t - (m.start[i] + m.length)) > 1) return false;
          const pt = [0, 0];
          pt[i] = t;
          pt[j] = across;
          return members.some((o) => {
            if (o === m || o.axis === 'z' || o.axis === m.axis) return false;
            const op = cat.profiles.find((q) => q.id === o.profileId);
            if (!op) return false;
            const bx = memberBox(o, op);
            return Math.abs(bx.max[2] - top) < 1 && pt[0] > bx.min[0] - 1.5 && pt[0] < bx.max[0] + 1.5 && pt[1] > bx.min[1] - 1.5 && pt[1] < bx.max[1] + 1.5;
          });
        };
        if (edge) {
          const ends = len > 2 * inset + 30 ? [[a0, a0 + inset], [a1, a1 - inset]] : [[NaN, (a0 + a1) / 2]];
          const free = ends.filter(([e]) => !(abuts(e) || (isNaN(e) && abuts(a0) && abuts(a1))));
          at.push(...free.map(([, t]) => t));
        }
        if (d.glass?.mid && (!edge || len > 900)) at.push((a0 + a1) / 2);
        for (const t of at) {
          const x = i === 0 ? t : across;
          const y = i === 0 ? across : t;
          if (!inside(x, y) || near(x, y)) continue;
          const id = `tope-x${start + pads.length + mine.length + 1}`;
          if (kind === 'acceso') {
            const D = accessHoleD(screws, prof.series);
            drillPadHole(m, prof, x, y, D);
            drilled++;
            mine.push({ id, kind, itemId: 'tope-goma-acceso-14', base: [x, y, top - prof.slot.neckDepth], top: zb, d: D, panel: `tabla-extra-${d.id}` });
          }
          else mine.push({ id, kind, itemId: kind === 'ranura' ? 'tope-goma-ranura-m6' : 'almohadilla-vidrio', base: [x, y, top], top: zb, d: kind === 'ranura' ? 15 : 12, panel: `tabla-extra-${d.id}` });
        }
      }
    }
    // tablas justo debajo (madera, MDF…): almohadillas adhesivas cerca de las esquinas de la zona de apoyo
    let onBoards = 0;
    for (const pn of pns) {
      const zb = pn.min[2];
      const own = `tabla-extra-${d.id}`;
      for (const b of panels) {
        if (!okOf.get(pn)?.has(b.key.split('~')[0])) continue;
        const top = b.min[2] + b.size[2];
        const x0 = Math.max(pn.min[0], b.min[0]);
        const x1 = Math.min(pn.min[0] + pn.size[0], b.min[0] + b.size[0]);
        const y0 = Math.max(pn.min[1], b.min[1]);
        const y1 = Math.min(pn.min[1] + pn.size[1], b.min[1] + b.size[1]);
        if (x1 - x0 < 20 || y1 - y0 < 20) continue;
        const both = (x: number, y: number) => (!pn.outline || pointInPolygon([x, y], pn.outline)) && (!b.outline || pointInPolygon([x, y], b.outline));
        const along = (a: number, c: number) => {
          const ins = Math.min(inset, (c - a) / 2);
          const t = c - a > 2 * ins + 30 ? [a + ins, c - ins] : [(a + c) / 2];
          if (t.length === 2 && (d.glass?.mid || c - a > 900)) t.splice(1, 0, (a + c) / 2);
          return t;
        };
        const xs = along(x0, x1);
        const ys = along(y0, y1);
        const cand: [number, number][] = [];
        for (const x of xs) for (const y of ys) if (x === xs[0] || x === xs[xs.length - 1] || y === ys[0] || y === ys[ys.length - 1]) cand.push([x, y]);
        // contorno curvo (tabla redonda, esquinas con radio): acercar al centro hasta que el apoyo quede adentro
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        for (const [x, y] of cand) {
          let q: [number, number] | null = null;
          for (let f = 1; f > 0.05 && !q; f -= 0.05) {
            const P: [number, number] = [cx + (x - cx) * f, cy + (y - cy) * f];
            if (both(P[0], P[1]) && both(P[0] + 8, P[1]) && both(P[0] - 8, P[1]) && both(P[0], P[1] + 8) && both(P[0], P[1] - 8)) q = P;
          }
          if (!q || near(q[0], q[1])) continue;
          // sobre madera: la almohadilla transparente, o un tope de goma negro atornillado (alto = separación elegida)
          mine.push(kind === 'adhesivo' ? { id: `tope-x${start + pads.length + mine.length + 1}`, kind: 'adhesivo', itemId: 'almohadilla-vidrio', base: [q[0], q[1], top], top: zb, d: 12, panel: own } : { id: `tope-x${start + pads.length + mine.length + 1}`, kind: 'ranura', itemId: 'tope-goma-madera', base: [q[0], q[1], top], top: zb, d: 15, panel: own });
          onBoards++;
        }
      }
    }
    const name = d.name ?? pns[0].label.split(' ').slice(0, 3).join(' ');
    if (!mine.length) {
      notes.push(`${name}: no se encontraron perfiles ni tablas justo debajo para poner los apoyos del vidrio.`);
      continue;
    }
    const byItem = new Map<string, number>();
    for (const p of mine) byItem.set(p.itemId, (byItem.get(p.itemId) ?? 0) + 1);
    for (const [itemId, qty] of byItem) hardware.push({ itemId, qty, jointId: null, reason: `Apoyos de goma de ${name}` });
    if (onBoards && kind !== 'adhesivo') notes.push(`${name}: sobre la tabla de abajo van ${onBoards} topes de goma negros atornillados a la madera (los de ranura o de agujero de acceso sólo se pueden poner en un perfil).`);
    if (kind === 'acceso' && drilled) notes.push(`${name}: ${drilled} apoyos van en agujeros hechos a propósito en la cara superior del perfil (mismo Ø que el acceso a la cabeza de los tornillos); el resto, en los agujeros de acceso de los tornillos.`);
    pads.push(...mine);
  }
  return pads;
}

function pointInPolygon(p: [number, number], poly: [number, number][]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
