import { axisIndex, memberBox, sectionExtents } from '../domain/geometry';
import type { Axis, FaceDir, LedColor, LedStrip, Member, ProfileModel, Vec3 } from '../domain/types';

// ============================================================================
// Tiras LED dentro de las canaletas: dónde van (cara, canaleta, desde/hasta),
// su geometría (tira pegada al fondo, difusor en la boca) y su color.
// ============================================================================

export const LED_DEFAULTS: Omit<LedStrip, 'id' | 'member' | 'face' | 'from' | 'to'> = {
  width: 5,
  color: { kind: 'temp', kelvin: 3000 },
  brightness: 0.7,
  diffuser: false,
  diffuserType: 'opal',
};

export const faceAxis = (f: FaceDir): Axis => f[1] as Axis;
export const faceSign = (f: FaceDir): 1 | -1 => (f[0] === '+' ? 1 : -1);

/** Caras con canaletas de una pieza (las 4 de los costados, no las puntas). */
export function memberFaces(m: Pick<Member, 'axis'>): FaceDir[] {
  return (['x', 'y', 'z'] as Axis[]).filter((a) => a !== m.axis).flatMap((a) => [`+${a}`, `-${a}`] as FaceDir[]);
}

/** Eje de la cara sobre el que se reparten las canaletas (el que no es el de la pieza ni la normal). */
export function faceTangent(m: Pick<Member, 'axis'>, f: FaceDir): Axis {
  return (['x', 'y', 'z'] as Axis[]).find((a) => a !== m.axis && a !== faceAxis(f))!;
}

/** Cuántas canaletas tiene esa cara (un 2040 tiene 2 en la cara ancha). */
export function slotsOnFace(m: Pick<Member, 'axis' | 'widthAxis'>, p: ProfileModel, f: FaceDir): number {
  const ext = sectionExtents(m, p);
  return Math.max(1, Math.round(ext[faceTangent(m, f)] / p.module));
}

/** Corrimiento de la canaleta `slot` respecto del eje de la pieza, sobre la tangente de la cara. */
export function slotOffset(m: Pick<Member, 'axis' | 'widthAxis'>, p: ProfileModel, f: FaceDir, slot = 0): number {
  const ext = sectionExtents(m, p);
  const w = ext[faceTangent(m, f)];
  const n = slotsOnFace(m, p, f);
  const s = Math.min(n - 1, Math.max(0, slot));
  return -w / 2 + (w / n) * (s + 0.5);
}

export interface LedBox {
  center: Vec3;
  size: Vec3;
}

export interface LedGeometry {
  strip: LedBox;
  diffuser: LedBox | null;
  /** boca de la canaleta (para la luz): centro, normal hacia afuera, largo y ancho */
  mouth: { center: Vec3; normal: Vec3; axis: Axis; length: number; width: number };
}

const clampRange = (a: number, b: number, L: number): [number, number] => {
  const lo = Math.max(0, Math.min(L, Math.min(a, b)));
  const hi = Math.max(0, Math.min(L, Math.max(a, b)));
  return [lo, hi];
};

/** Geometría en coordenadas del mueble (todo alineado a los ejes). */
/** La tira con su desde/hasta reales sobre la pieza (las de punta a punta siguen al largo). */
export function effLed(l: LedStrip, length: number): LedStrip {
  return l.full ? { ...l, from: 0, to: length } : l;
}

/** Cara que ocupa `f` después de girar la pieza de `from` a `to` (se intercambian esos dos ejes). */
export function rotateFace(f: FaceDir, from: Axis, to: Axis): FaceDir {
  const a = faceAxis(f);
  if (a === to) return `${f[0]}${from}` as FaceDir;
  if (a === from) return `${f[0]}${to}` as FaceDir;
  return f;
}

export function ledGeometry(l: LedStrip, m: Pick<Member, 'axis' | 'widthAxis' | 'start' | 'length'>, p: ProfileModel): LedGeometry | null {
  const fa = faceAxis(l.face);
  if (fa === m.axis) return null;
  const sg = faceSign(l.face);
  const ext = sectionExtents(m, p);
  const t = faceTangent(m, l.face);
  const ai = axisIndex(m.axis);
  const ni = axisIndex(fa);
  const ti = axisIndex(t);
  const off = slotOffset(m, p, l.face, l.slot);
  const half = ext[fa] / 2;
  const depth = Math.max(p.slot.neckDepth + 1.5, Math.min(p.slot.innerDepth, half - 1));
  const box = (from: number, to: number, nOut: number, thick: number, width: number): LedBox | null => {
    const [a, b] = clampRange(from, to, m.length);
    if (b - a < 1) return null;
    const center: Vec3 = [...m.start];
    center[ai] = m.start[ai] + (a + b) / 2;
    center[ni] = m.start[ni] + sg * nOut;
    center[ti] = m.start[ti] + off;
    const size: Vec3 = [0, 0, 0];
    size[ai] = b - a;
    size[ni] = thick;
    size[ti] = width;
    return { center, size };
  };
  // tira: pegada al fondo de la cámara
  const stripW = Math.min(l.width, Math.max(3, p.slot.innerWidth - 1));
  const strip = box(l.from, l.to, half - depth + 0.8, 1.6, stripW);
  if (!strip) return null;
  // difusor: justo debajo de los labios, por dentro (encastra en la cámara, más ancho que la boca)
  const dW = Math.max(p.slot.opening + 1, Math.min(p.slot.innerWidth - 0.6, p.slot.opening + 4));
  const diffuser = l.diffuser ? box(l.diffFrom ?? l.from, l.diffTo ?? l.to, half - p.slot.neckDepth - 0.9, 1.4, dW) : null;
  const [a, b] = clampRange(l.from, l.to, m.length);
  const mc: Vec3 = [...m.start];
  mc[ai] = m.start[ai] + (a + b) / 2;
  mc[ni] = m.start[ni] + sg * (half + 0.2);
  mc[ti] = m.start[ti] + off;
  const normal: Vec3 = [0, 0, 0];
  normal[ni] = sg;
  return { strip, diffuser, mouth: { center: mc, normal, axis: m.axis, length: b - a, width: p.slot.opening } };
}

/** Temperatura de color (K) → color RGB aproximado (Tanner Helland). */
export function kelvinToHex(k: number): string {
  const t = Math.max(1000, Math.min(40000, k)) / 100;
  let r: number;
  let g: number;
  let b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const h = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export const ledHex = (c: LedColor) => (c.kind === 'temp' ? kelvinToHex(c.kelvin) : c.hex);

export const ledColorName = (c: LedColor) => {
  if (c.kind === 'rgb') return `RGB ${c.hex}`;
  const k = c.kelvin;
  return `${k} K ${k <= 3200 ? 'cálida' : k <= 4500 ? 'neutra' : 'fría'}`;
};

/** Largo de tira por pieza (mm) y de difusor, para el listado de materiales. */
export function ledTotals(leds: LedStrip[], members: Pick<Member, 'key' | 'length'>[]) {
  let strip = 0;
  let diff = 0;
  for (const l of leds) {
    const m = members.find((x) => x.key === l.member);
    if (!m) continue;
    const [a, b] = clampRange(l.from, l.to, m.length);
    strip += b - a;
    if (l.diffuser) {
      const [c, d] = clampRange(l.diffFrom ?? l.from, l.diffTo ?? l.to, m.length);
      diff += d - c;
    }
  }
  return { strip, diff, count: leds.filter((l) => members.some((m) => m.key === l.member)).length };
}

/** Nombre de una cara en palabras, según el mundo (Z arriba, -Y = frente). */
export const FACE_WORDS: Record<FaceDir, string> = { '+x': 'derecha', '-x': 'izquierda', '+y': 'atrás', '-y': 'frente', '+z': 'arriba', '-z': 'abajo' };

/**
 * Piezas del mismo conjunto (p. ej. una lámpara): todo lo que se toca con `key`, pasando de pieza en pieza
 * (perfiles, tablas de por medio y piezas agrupadas). Devuelve claves de perfiles.
 */
export function connectedMembers(
  members: Member[],
  panels: { key: string; min: Vec3; size: Vec3 }[],
  profOf: (id: string) => ProfileModel | undefined,
  key: string,
  groups: { keys: string[] }[] = [],
  all = false,
): string[] {
  const TOL = 0.6;
  const boxes: { key: string; member: boolean; min: Vec3; max: Vec3 }[] = [];
  for (const m of members) {
    const p = profOf(m.profileId);
    if (p) boxes.push({ key: m.key, member: true, ...memberBox(m, p) });
  }
  for (const pn of panels) boxes.push({ key: pn.key, member: false, min: pn.min, max: [pn.min[0] + pn.size[0], pn.min[1] + pn.size[1], pn.min[2] + pn.size[2]] });
  const touch = (a: (typeof boxes)[number], b: (typeof boxes)[number]) => [0, 1, 2].every((i) => a.min[i] <= b.max[i] + TOL && b.min[i] <= a.max[i] + TOL);
  const base = (k: string) => k.split('~')[0];
  const seen = new Set<string>([key]);
  const todo = [key];
  while (todo.length) {
    const k = todo.pop()!;
    const bk = boxes.filter((b) => b.key === k);
    const mates = new Set<string>();
    for (const b of boxes) if (!seen.has(b.key) && bk.some((x) => touch(x, b))) mates.add(b.key);
    for (const g of groups) if (g.keys.some((x) => base(x) === base(k))) for (const x of g.keys) for (const b of boxes) if (base(b.key) === base(x) && !seen.has(b.key)) mates.add(b.key);
    for (const x of mates) {
      seen.add(x);
      todo.push(x);
    }
  }
  return all ? [...seen] : members.filter((m) => seen.has(m.key)).map((m) => m.key);
}

/** Todo lo que está unido (se toca, o está agrupado) a alguna de `keys`: perfiles y tablas. */
export function connectedPieces(
  members: Member[],
  panels: { key: string; min: Vec3; size: Vec3 }[],
  profOf: (id: string) => ProfileModel | undefined,
  keys: string[],
  groups: { keys: string[] }[] = [],
): string[] {
  const out = new Set<string>();
  for (const k of keys) if (!out.has(k)) for (const x of connectedMembers(members, panels, profOf, k, groups, true)) out.add(x);
  return [...out];
}

/** Lámparas: grupos de perfiles que se tocan y tienen tiras (sin pasar por tablas). */
export function lampGroups(members: Member[], profOf: (id: string) => ProfileModel | undefined, leds: LedStrip[], groups: { keys: string[] }[] = []): string[][] {
  const have = new Set(members.map((m) => m.key));
  const lit = [...new Set(leds.map((l) => l.member))].filter((k) => have.has(k));
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const k of lit) {
    if (seen.has(k)) continue;
    const keys = connectedMembers(members, [], profOf, k, groups);
    if (!keys.includes(k)) keys.push(k);
    keys.forEach((x) => seen.add(x));
    out.push(keys);
  }
  return out;
}

/**
 * Reparte las luces reales (caras de calcular) entre las lámparas: cada lámpara recibe su parte, empezando por
 * sus tiras más largas/brillantes, y esas luces se refuerzan para cubrir lo que tiran las demás tiras de la misma
 * lámpara. Devuelve id de tira → factor de intensidad (sin entrada = sólo brilla, no ilumina).
 */
export function lightBudget(leds: (LedStrip & { to: number; from: number })[], lamps: string[][], max = 24): Map<string, number> {
  const weight = (l: LedStrip) => Math.abs(l.to - l.from) * Math.max(0.05, l.brightness);
  const lampOf = new Map<string, number>();
  lamps.forEach((ks, i) => ks.forEach((k) => lampOf.set(k, i)));
  const per = new Map<number, LedStrip[]>();
  for (const l of leds) {
    const i = lampOf.get(l.member) ?? -1 - per.size;
    per.set(i, [...(per.get(i) ?? []), l]);
  }
  const lists = [...per.values()].map((ls) => [...ls].sort((a, b) => weight(b) - weight(a)));
  const chosen: LedStrip[][] = lists.map(() => []);
  let left = max;
  for (let round = 0; left > 0; round++) {
    let any = false;
    for (let i = 0; i < lists.length && left > 0; i++) {
      if (round < lists[i].length) {
        chosen[i].push(lists[i][round]);
        left--;
        any = true;
      }
    }
    if (!any) break;
  }
  const out = new Map<string, number>();
  lists.forEach((ls, i) => {
    const tot = ls.reduce((s, l) => s + weight(l), 0);
    const got = chosen[i].reduce((s, l) => s + weight(l), 0);
    const k = got > 0 ? Math.min(4, tot / got) : 1;
    for (const l of chosen[i]) out.set(l.id, k);
  });
  return out;
}
