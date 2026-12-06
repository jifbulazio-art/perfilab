import type { Catalog, DrawerDef, DrawerSlide, HardwareUse, Member, Panel, PanelLook, Vec3, Warning } from '../domain/types';
import { memberBox } from '../domain/geometry';

// ============================================================================
// Cajones automáticos. Con el hueco (caja libre) y la cara por donde se abre,
// se arma el cajón estándar de carpintería:
//   - frente (tapa) embutido o superpuesto;
//   - caja: 2 costados + contrafrente + trasera (entre costados) del espesor `boxT`;
//   - fondo en ranura de 4 mm a 10 mm del canto de abajo, en las 4 piezas;
//   - par de rieles (luz por lado según el tipo) y su tornillería.
// Todo sale como tablas del modelo (3D, lista de materiales, planos) agrupadas
// bajo el nombre del cajón, con sus trabajos (ranuras, agujeros) anotados.
// ============================================================================

type Rng = [number, number];
type Box = { min: Vec3; max: Vec3 };

/** Rieles: luz por lado, largos que se consiguen y luces arriba/abajo del cajón. */
export const SLIDES: Record<string, { clear: number; lengths: number[]; bottom: number; top: number; minH: number; kind: 'lateral' | 'canto' | 'oculto'; label: string }> = {
  'riel-telescopico-45': { clear: 12.7, lengths: [250, 300, 350, 400, 450, 500, 550], bottom: 10, top: 15, minH: 60, kind: 'lateral', label: 'Telescópico 45 mm' },
  'riel-telescopico-cierre-suave': { clear: 12.7, lengths: [250, 300, 350, 400, 450, 500, 550], bottom: 10, top: 15, minH: 60, kind: 'lateral', label: 'Telescópico con cierre suave' },
  'riel-telescopico-push': { clear: 12.7, lengths: [250, 300, 350, 400, 450, 500, 550], bottom: 10, top: 15, minH: 60, kind: 'lateral', label: 'Telescópico push-open' },
  'riel-epoxi': { clear: 12.5, lengths: [250, 300, 350, 400, 450, 500], bottom: 15, top: 10, minH: 50, kind: 'canto', label: 'Riel Z / epoxi' },
  'riel-oculto': { clear: 5, lengths: [270, 300, 350, 400, 450, 500, 550], bottom: 14, top: 15, minH: 70, kind: 'oculto', label: 'Oculto bajo cajón' },
};
export const DEFAULT_SLIDE = 'riel-telescopico-45';

export const drawerDefaults = (d: DrawerDef) => ({
  mount: d.mount ?? 'embutido',
  gap: d.gap ?? 2,
  overlap: d.overlap ?? 0,
  frontT: d.frontT ?? 18,
  boxT: d.boxT ?? 15,
  /** sin dato: 3 mm, o 5,5 mm si el cajón es ancho (lo decide buildDrawer) */
  bottomT: d.bottomT,
  slide: d.slide && SLIDES[d.slide] ? d.slide : DEFAULT_SLIDE,
});

const r1 = (v: number) => Math.round(v * 10) / 10;
const ax = (f: DrawerDef['front']) => ({ fa: f[0] === 'x' ? 0 : 1, fs: f[1] === '-' ? -1 : 1, la: f[0] === 'x' ? 1 : 0 });

export interface DrawerResult {
  panels: Panel[];
  slides: DrawerSlide[];
}

/**
 * Piezas del cajón. `lookFor(materialId)` da el aspecto de cada material; `walls`
 * dice si a cada costado del hueco hay tabla (se atornilla el riel) o perfil.
 */
export function buildDrawer(d: DrawerDef, index: number, cat: Catalog, lookFor: (id: string, part: 'frente' | 'caja' | 'fondo') => PanelLook, defMat: string, walls: { lo: 'tabla' | 'perfil' | null; hi: 'tabla' | 'perfil' | null }, hardware: HardwareUse[], warnings: Warning[]): DrawerResult {
  const o = drawerDefaults(d);
  const sl = SLIDES[o.slide];
  const name = d.name ?? `Cajón ${index + 1}`;
  const { fa, fs, la } = ax(d.front);
  const F = fs < 0 ? d.min[fa] : d.max[fa];
  const depth = d.max[fa] - d.min[fa];
  const L: Rng = [d.min[la], d.max[la]];
  const W = L[1] - L[0];
  const Z: Rng = [d.min[2], d.max[2]];
  const H = Z[1] - Z[0];
  const out: Panel[] = [];
  const slides: DrawerSlide[] = [];
  const warn = (message: string, severity: Warning['severity'] = 'advertencia') => warnings.push({ severity, code: 'cajon', message: `${name}: ${message}`, refs: [] });
  if (W < 120 || H < sl.minH || depth < 200) {
    warn(`el hueco (${r1(W)} × ${r1(H)} × ${r1(depth)} mm) es muy chico para un cajón con ${sl.label.toLowerCase()} (mínimo ~120 de ancho, ${sl.minH} de alto, 200 de profundidad).`, 'error');
    return { panels: out, slides };
  }
  /** caja en coordenadas del mueble: lateral (mundo), profundidad desde el frente hacia adentro, altura (mundo) */
  const box = (l: Rng, t: Rng, z: Rng): Box => {
    const min: Vec3 = [0, 0, 0];
    const max: Vec3 = [0, 0, 0];
    min[la] = l[0];
    max[la] = l[1];
    const a = F - fs * t[0];
    const b = F - fs * t[1];
    min[fa] = Math.min(a, b);
    max[fa] = Math.max(a, b);
    min[2] = z[0];
    max[2] = z[1];
    return { min, max };
  };
  const normalOf = (i: number): 'x' | 'y' | undefined => (i === 0 ? 'x' : i === 1 ? 'y' : undefined);
  const push = (part: string, label: string, b: Box, materialId: string, normal: 'x' | 'y' | undefined, works: string[], cut?: [number, number]) => {
    const look = lookFor(materialId, part === 'frente' ? 'frente' : part === 'fondo' ? 'fondo' : 'caja');
    const size: Vec3 = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
    out.push({
      id: '',
      key: `cajon-${d.id}-${part}`,
      label: `${name} · ${label}`,
      materialId,
      min: [...b.min] as Vec3,
      size,
      color: look.face.color,
      look,
      inset: null,
      edgeRadius: part === 'frente' ? 1 : 0.5,
      ...(normal ? { normal } : {}),
      group: name,
      works,
      ...(cut ? { cut } : {}),
    });
  };

  // ------------------------------------------------------------------ frente
  const frontMat = d.frontMaterialId || defMat;
  const boxMat = d.boxMaterialId || frontMat;
  const bottomMat = d.bottomMaterialId || (cat.surfaces.some((s) => s.id === 'fibroplus') ? 'fibroplus' : boxMat);
  const push2 = o.slide === 'riel-telescopico-push';
  let t0: number; // donde empieza la caja (desde el plano del frente hacia adentro)
  if (o.mount === 'embutido') {
    push('frente', 'Frente', box([L[0] + o.gap, L[1] - o.gap], [0, o.frontT], [Z[0] + o.gap, Z[1] - o.gap]), frontMat, normalOf(fa), [push2 ? 'Sin manija (push-open)' : 'Manija: a definir (agujeros según la manija elegida)', '4 agujeros ciegos Ø3 desde atrás para atornillarlo al contrafrente']);
    t0 = o.frontT;
  } else {
    push('frente', 'Frente', box([L[0] - o.overlap, L[1] + o.overlap], [-o.frontT, 0], [Z[0] - o.overlap, Z[1] + o.overlap]), frontMat, normalOf(fa), [push2 ? 'Sin manija (push-open)' : 'Manija: a definir (agujeros según la manija elegida)', '4 agujeros ciegos Ø3 desde atrás para atornillarlo al contrafrente']);
    t0 = 0;
  }

  // ------------------------------------------------------------------- caja
  const avail = depth - t0 - 10;
  const fits = sl.lengths.filter((x) => x <= avail);
  const len = d.slideLen && d.slideLen <= avail ? d.slideLen : fits.length ? fits[fits.length - 1] : Math.floor(avail / 10) * 10;
  if (!fits.length) warn(`no entra ningún riel ${sl.label.toLowerCase()} estándar (hay ${r1(avail)} mm de profundidad útil; el más corto es de ${sl.lengths[0]} mm).`, 'error');
  if (d.slideLen && d.slideLen > avail) warn(`el riel de ${d.slideLen} mm no entra (hay ${r1(avail)} mm útiles): se usa ${len} mm.`);
  const tb = o.boxT;
  const lb: Rng = [L[0] + sl.clear, L[1] - sl.clear];
  const Wb = lb[1] - lb[0];
  const zb = Z[0] + sl.bottom;
  const Hb = Math.floor((H - sl.bottom - sl.top) / 5) * 5;
  if (Hb < 40) {
    warn(`queda muy bajo (${Hb} mm de caja).`, 'error');
    return { panels: out, slides };
  }
  const zr: Rng = [zb, zb + Hb];
  const tr: Rng = [t0, t0 + len];
  const gd = Math.min(8, Math.round(tb / 2)); // profundidad de la ranura del fondo
  const groove = `Ranura 4 × ${gd} mm a 10 mm del canto inferior (fondo)`;
  const innerW = Wb - 2 * tb;
  push('costado-1', 'Costado izquierdo', box([lb[0], lb[0] + tb], tr, zr), boxMat, normalOf(la), [groove, `2 agujeros Ø3 pasantes en cada extremo (tornillo 4×40 al contrafrente y a la trasera)`, sl.kind === 'lateral' ? `Riel atornillado a la cara de afuera, centrado en el alto (${len} mm)` : sl.kind === 'canto' ? 'Riel en el canto de abajo' : 'Muesca trasera para el riel oculto (según fabricante)']);
  push('costado-2', 'Costado derecho', box([lb[1] - tb, lb[1]], tr, zr), boxMat, normalOf(la), [groove, `2 agujeros Ø3 pasantes en cada extremo (tornillo 4×40 al contrafrente y a la trasera)`, sl.kind === 'lateral' ? `Riel atornillado a la cara de afuera, centrado en el alto (${len} mm)` : sl.kind === 'canto' ? 'Riel en el canto de abajo' : 'Muesca trasera para el riel oculto (según fabricante)']);
  push('contrafrente', 'Contrafrente', box([lb[0] + tb, lb[1] - tb], [tr[0], tr[0] + tb], zr), boxMat, normalOf(fa), [groove, '4 agujeros Ø4 pasantes para atornillar el frente desde adentro']);
  push('trasera', 'Trasera', box([lb[0] + tb, lb[1] - tb], [tr[1] - tb, tr[1]], zr), boxMat, normalOf(fa), [groove]);
  // fondo: visible entre las 4 piezas; se corta con lo que entra en las ranuras (1 mm de juego)
  const bt = o.bottomT ?? (innerW > 550 ? 5.5 : 3);
  const cutW = r1(innerW + 2 * (gd - 1));
  const cutD = r1(len - 2 * tb + 2 * (gd - 1));
  const bb = box([lb[0] + tb, lb[1] - tb], [tr[0] + tb, tr[1] - tb], [zb + 10, zb + 10 + bt]);
  const bcut: [number, number] = la === 0 ? [cutW, cutD] : [cutD, cutW];
  push('fondo', 'Fondo', bb, bottomMat, undefined, [`Entra en la ranura de las 4 piezas (corte ${cutW} × ${cutD} mm)`], bcut);
  if (innerW > 600 && bt < 5 && o.bottomT != null) warn(`fondo de ${bt} mm en un cajón de ${r1(innerW)} mm de ancho: conviene 5,5 mm o un listón de refuerzo.`, 'info');

  // ------------------------------------------------------------------ rieles
  const zc = sl.kind === 'lateral' ? zb + Hb / 2 : sl.kind === 'canto' ? zb + 6 : zb - 7;
  const hh = sl.kind === 'lateral' ? 45 : 12;
  for (const [side, lr] of [
    ['izq', sl.kind === 'oculto' ? ([lb[0] + 4, lb[0] + 14] as Rng) : ([L[0], lb[0]] as Rng)],
    ['der', sl.kind === 'oculto' ? ([lb[1] - 14, lb[1] - 4] as Rng) : ([lb[1], L[1]] as Rng)],
  ] as const) {
    const b = box(lr, tr, [zc - hh / 2, zc + hh / 2]);
    slides.push({ id: `${d.id}-${side}`, drawer: name, itemId: o.slide, min: b.min, max: b.max, length: len });
  }

  // ------------------------------------------------------------ herrajes
  const why = (s: string) => `${name}: ${s}`;
  hardware.push({ itemId: o.slide, qty: 1, jointId: null, reason: why(`par de rieles de ${len} mm`) });
  const both = [walls.lo, walls.hi];
  const onBoard = both.filter((w) => w !== 'perfil').length;
  const onProfile = both.filter((w) => w === 'perfil').length;
  hardware.push({ itemId: 'tornillo-madera-3.5x16', qty: 6 + 3 * onBoard, jointId: null, reason: why('rieles: 3 por lado al cajón y 3 por lado al mueble (si es tabla)') });
  if (onProfile) hardware.push({ itemId: 'tornillo-martillo-m5x10', qty: 3 * onProfile, jointId: null, reason: why('rieles atornillados a la ranura del perfil') });
  hardware.push({ itemId: 'tornillo-madera-4x40', qty: 8, jointId: null, reason: why('armado de la caja (2 por esquina, con cola)') });
  hardware.push({ itemId: 'tornillo-madera-4x25', qty: 4, jointId: null, reason: why('frente al contrafrente, desde adentro') });
  if (both.some((w) => w === null)) warn('de un lado del hueco no hay tabla ni perfil donde atornillar el riel: agregá un costado (tabla) o un perfil.');
  if (onProfile && sl.kind === 'lateral') warn('el riel va directo al perfil de aluminio (tornillo M5 + tuerca martillo): revisá que la ranura quede a la altura de los agujeros del riel, o poné un taco de madera.', 'info');
  return { panels: out, slides };
}

/** Qué hay a cada costado del hueco: tabla, perfil o nada. */
export function drawerWalls(d: DrawerDef, members: Member[], panels: Panel[], cat: Catalog): { lo: 'tabla' | 'perfil' | null; hi: 'tabla' | 'perfil' | null } {
  const { fa, la } = ax(d.front);
  const zc = (d.min[2] + d.max[2]) / 2;
  const touching = (b: Box, face: number, side: -1 | 1) => {
    const f = side < 0 ? b.max[la] : b.min[la];
    return Math.abs(f - face) < 3 && b.min[2] < zc + 20 && b.max[2] > zc - 20 && b.max[fa] > d.min[fa] + 5 && b.min[fa] < d.max[fa] - 5;
  };
  const kind = (face: number, side: -1 | 1) => {
    if (panels.some((p) => !p.key.startsWith('cajon-') && touching({ min: p.min, max: [p.min[0] + p.size[0], p.min[1] + p.size[1], p.min[2] + p.size[2]] }, face, side))) return 'tabla' as const;
    if (members.some((m) => {
      const pr = cat.profiles.find((q) => q.id === m.profileId);
      return pr && touching(memberBox(m, pr), face, side);
    })) return 'perfil' as const;
    return null;
  };
  return { lo: kind(d.min[la], -1), hi: kind(d.max[la], 1) };
}

/**
 * Hueco libre alrededor de un punto (clic sobre el piso del hueco): se buscan las
 * piezas más cercanas arriba, a los costados y al fondo. La cara abierta es por
 * donde se abre el cajón (si hay varias, la de adelante).
 */
export function findDrawerOpening(p: Vec3, members: Member[], panels: Panel[], cat: Catalog): Omit<DrawerDef, 'id'> | { error: string } {
  const boxes: Box[] = [];
  for (const m of members) {
    const pr = cat.profiles.find((q) => q.id === m.profileId);
    if (pr) boxes.push(memberBox(m, pr));
  }
  for (const pn of panels) if (!pn.key.startsWith('cajon-')) boxes.push({ min: pn.min, max: [pn.min[0] + pn.size[0], pn.min[1] + pn.size[1], pn.min[2] + pn.size[2]] });
  const all = boxes.reduce((a, b) => ({ min: a.min.map((v, i) => Math.min(v, b.min[i])) as Vec3, max: a.max.map((v, i) => Math.max(v, b.max[i])) as Vec3 }), { min: [Infinity, Infinity, Infinity] as Vec3, max: [-Infinity, -Infinity, -Infinity] as Vec3 });
  /** distancia hasta la primera caja en el eje i, sentido s (Infinity si no hay) */
  const ray = (o: Vec3, i: number, s: 1 | -1): number => {
    let best = Infinity;
    for (const b of boxes) {
      let inside = true;
      for (let k = 0; k < 3; k++) if (k !== i && (o[k] <= b.min[k] + 0.01 || o[k] >= b.max[k] - 0.01)) inside = false;
      if (!inside) continue;
      const dd = s > 0 ? b.min[i] - o[i] : o[i] - b.max[i];
      if (dd > -0.5 && dd < best) best = Math.max(0, dd);
    }
    return best;
  };
  const z0 = p[2];
  const o: Vec3 = [p[0], p[1], z0 + 1];
  const up = ray(o, 2, 1);
  if (!isFinite(up)) return { error: 'arriba de ese punto no hay nada (hacé clic en el piso de un hueco con techo)' };
  const z1 = z0 + 1 + up;
  const zm = (z0 + z1) / 2;
  const c: Vec3 = [p[0], p[1], zm];
  const dirs = [
    { f: 'y-' as const, i: 1, s: -1 as const },
    { f: 'y+' as const, i: 1, s: 1 as const },
    { f: 'x-' as const, i: 0, s: -1 as const },
    { f: 'x+' as const, i: 0, s: 1 as const },
  ];
  const open = dirs.filter((d) => !isFinite(ray(c, d.i, d.s)));
  const fr = open[0] ?? dirs[0];
  const fa = fr.i;
  const la = fa === 0 ? 1 : 0;
  // costados: en varias profundidades (las patas pueden estar sólo en las esquinas)
  const lo: number[] = [];
  const hi: number[] = [];
  const back = ray(c, fa, (-fr.s) as 1 | -1);
  const backC = isFinite(back) ? c[fa] - fr.s * back : fr.s < 0 ? all.max[fa] : all.min[fa];
  const frontEdge = fr.s < 0 ? all.min[fa] : all.max[fa];
  for (const k of [0.02, 0.25, 0.5, 0.75, 0.98]) {
    for (const zz of [z0 + 5, zm, z1 - 5]) {
      const q: Vec3 = [...c] as Vec3;
      q[fa] = frontEdge + (backC - frontEdge) * k;
      q[2] = zz;
      const a = ray(q, la, -1);
      const b = ray(q, la, 1);
      if (isFinite(a)) lo.push(q[la] - a);
      if (isFinite(b)) hi.push(q[la] + b);
    }
  }
  if (!lo.length || !hi.length) return { error: 'no se encontraron los costados del hueco' };
  const l0 = Math.max(...lo);
  const l1 = Math.min(...hi);
  // frente: al ras de la cara de afuera de lo que limita el hueco (patas o costados)
  const sideBoxes = boxes.filter((b) => (Math.abs(b.max[la] - l0) < 1 || Math.abs(b.min[la] - l1) < 1) && b.min[2] < z1 && b.max[2] > z0);
  const F = sideBoxes.length ? (fr.s < 0 ? Math.min(...sideBoxes.map((b) => b.min[fa])) : Math.max(...sideBoxes.map((b) => b.max[fa]))) : frontEdge;
  const min: Vec3 = [0, 0, 0];
  const max: Vec3 = [0, 0, 0];
  min[la] = l0;
  max[la] = l1;
  min[fa] = Math.min(F, backC);
  max[fa] = Math.max(F, backC);
  min[2] = z0;
  max[2] = z1;
  if (max[la] - min[la] < 80 || max[fa] - min[fa] < 150 || z1 - z0 < 40) return { error: `el hueco es muy chico (${r1(max[la] - min[la])} × ${r1(z1 - z0)} × ${r1(max[fa] - min[fa])} mm)` };
  return { min: min.map(r1) as Vec3, max: max.map(r1) as Vec3, front: fr.f };
}

/**
 * Espacio útil adentro del cajón (entre las 4 paredes, desde el fondo hasta el canto de arriba
 * de los costados), con las piezas ya armadas. `la` = eje del ancho, `fa` = eje de la profundidad.
 */
export function drawerInterior(parts: Panel[], front: DrawerDef['front']): { w: number; d: number; h: number } | null {
  const get = (p: string) => parts.find((x) => x.key.endsWith(`-${p}`));
  const c1 = get('costado-1');
  const c2 = get('costado-2');
  const cf = get('contrafrente');
  const tr = get('trasera');
  const fo = get('fondo');
  if (!c1 || !c2 || !cf || !tr || !fo) return null;
  const fa = front[0] === 'x' ? 0 : 1;
  const la = 1 - fa;
  const lo = (p: Panel, i: number) => p.min[i];
  const hi = (p: Panel, i: number) => p.min[i] + p.size[i];
  const [a, b] = lo(c1, la) < lo(c2, la) ? [c1, c2] : [c2, c1];
  const w = lo(b, la) - hi(a, la);
  const [f, t] = lo(cf, fa) < lo(tr, fa) ? [cf, tr] : [tr, cf];
  const d = lo(t, fa) - hi(f, fa);
  const h = hi(c1, 2) - hi(fo, 2);
  const r = (v: number) => Math.round(v * 10) / 10;
  return { w: r(w), d: r(d), h: r(h) };
}
