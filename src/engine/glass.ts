import type { Catalog, GlassPad, HardwareUse, Member, Panel, Screw, Warning } from '../domain/types';
import { axisIndex, sectionExtents } from '../domain/geometry';
import type { GeneratedStructure } from '../typologies/types';

type GlassInfo = NonNullable<GeneratedStructure['finishing']['glass']>;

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
    notes.push('Vidrio calado: colocar el burlete en la ranura y el vidrio ANTES de cerrar el último lado del bastidor. Esquinas del vidrio recortadas (no se rebaja).');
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
      pads.push({ id: `tope-${pads.length + 1}`, kind: 'acceso', itemId: 'tope-goma-acceso-14', base: [s.from[0], s.from[1], headTop], top: zTopOf, d: s.headDiameter + 1 });
    }
    if (!pads.length) warnings.push({ severity: 'advertencia', code: 'vidrio-sin-agujeros', message: 'Apoyo del vidrio: no hay tornillos verticales con agujero de acceso en la cara superior (config. B o uniones con escuadras). Usar "tope roscado en la ranura" o almohadillas.', refs: [] });
  }
  const slotPad = (x: number, y: number, why: string) => {
    if (near(x, y)) return;
    if (info.support === 'acceso') {
      // mismo tope, en un agujero ciego Ø14 hecho a propósito
      pads.push({ id: `tope-${pads.length + 1}`, kind: 'acceso', itemId: 'tope-goma-acceso-14', base: [x, y, zFrame - 3], top: zTopOf, d: 14 });
      notes.push(`Apoyo del vidrio ${why}: perforar Ø14 la pared superior del perfil para alojar el tope.`);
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
