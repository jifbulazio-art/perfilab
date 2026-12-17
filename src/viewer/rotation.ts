import type { Assembly, Catalog, Vec3, ViewRotation } from '../domain/types';
import * as THREE from 'three';
import { memberBox } from '../domain/geometry';
import type { AccPrim } from '../engine/accessories';

// Giros sólo de vista: las piezas se dibujan giradas alrededor de un eje vertical,
// pero el modelo (medidas, uniones, planos) sigue derecho.

const base = (k: string) => k.split('~')[0];

/** caja (sin girar) de las piezas de un giro, un poco agrandada: lo que cae adentro (herrajes) gira con ellas */
export function rotationRegion(r: ViewRotation, asm: Assembly, cat: Catalog): { min: Vec3; max: Vec3 } | null {
  const ks = new Set(r.keys.map(base));
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const add = (lo: number[], hi: number[]) => {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], lo[i]);
      max[i] = Math.max(max[i], hi[i]);
    }
  };
  for (const m of asm.members) {
    if (!ks.has(m.key)) continue;
    const p = cat.profiles.find((x) => x.id === m.profileId);
    if (!p) continue;
    const b = memberBox(m, p);
    add(b.min, b.max);
  }
  for (const pn of asm.panels) if (ks.has(base(pn.key))) add(pn.min, [pn.min[0] + pn.size[0], pn.min[1] + pn.size[1], pn.min[2] + pn.size[2]]);
  if (!isFinite(min[0])) return null;
  const e = 3;
  return { min: [min[0] - e, min[1] - e, min[2] - 30], max: [max[0] + e, max[1] + e, max[2] + e] };
}

/** centro en planta de las piezas (para el eje del giro) */
export function piecesCenter(keys: string[], asm: Assembly, cat: Catalog): [number, number] {
  const r = rotationRegion({ id: '', keys, angle: 0, pivot: [0, 0] }, asm, cat);
  return r ? [Math.round((r.min[0] + r.max[0]) / 2), Math.round((r.min[1] + r.max[1]) / 2)] : [0, 0];
}

const inside = (p: Vec3, r: { min: Vec3; max: Vec3 }) => p[0] >= r.min[0] && p[0] <= r.max[0] && p[1] >= r.min[1] && p[1] <= r.max[1] && p[2] >= r.min[2] && p[2] <= r.max[2];

function rotP(p: Vec3, c: number, s: number, pv: [number, number]): Vec3 {
  const x = p[0] - pv[0];
  const y = p[1] - pv[1];
  return [pv[0] + x * c - y * s, pv[1] + x * s + y * c, p[2]];
}
const rotV = (v: Vec3, c: number, s: number): Vec3 => [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];

function anchor(p: AccPrim): Vec3 {
  switch (p.kind) {
    case 'cyl':
      return [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.a[2] + p.b[2]) / 2];
    case 'box':
    case 'ring':
    case 'corner':
      return p.center;
    case 'leveler':
      return p.top;
    default:
      return p.origin;
  }
}

function rotatePrim(p: AccPrim, deg: number, pv: [number, number]): AccPrim {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const P = (v: Vec3) => rotP(v, c, s, pv);
  const V = (v: Vec3) => rotV(v, c, s);
  switch (p.kind) {
    case 'cyl':
      return { ...p, a: P(p.a), b: P(p.b) };
    case 'box': {
      // caja alineada a los ejes: gira su centro (y a 90° intercambia lados)
      const q = Math.abs(Math.round(deg / 90)) % 2 === 1 && Math.abs(deg % 90) < 1;
      return { ...p, center: P(p.center), size: q ? [p.size[1], p.size[0], p.size[2]] : p.size };
    }
    case 'ring':
      return { ...p, center: P(p.center), axis: V(p.axis) };
    case 'screw':
      return { ...p, origin: P(p.origin), u: V(p.u) };
    case 'bracket':
      return { ...p, origin: P(p.origin), X: V(p.X), Y: V(p.Y), Z: V(p.Z) };
    case 'cap':
      return { ...p, origin: P(p.origin), n: V(p.n), U: V(p.U), V: V(p.V) };
    case 'leveler':
      return { ...p, floor: P(p.floor), top: P(p.top) };
    case 'corner':
      return { ...p, center: P(p.center), rotZ: (p.rotZ ?? 0) + a };
  }
}

/** herrajes de las piezas giradas, girados con ellas */
export function rotatePrims(prims: AccPrim[], rots: ViewRotation[], asm: Assembly, cat: Catalog): AccPrim[] {
  if (!rots.length) return prims;
  const regs = rots.map((r) => ({ r, reg: rotationRegion(r, asm, cat) })).filter((x) => x.reg);
  return prims.map((p) => {
    const a = anchor(p);
    const hit = regs.find((x) => inside(a, x.reg!));
    return hit ? rotatePrim(p, hit.r.angle, hit.r.pivot) : p;
  });
}

/** de coordenadas del mueble a three, teniendo en cuenta el giro de vista (para arrastrar manijas de piezas giradas) */
export function viewToW(r?: ViewRotation | null) {
  const a = r?.angle ? (r.angle * Math.PI) / 180 : 0;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const px = r?.pivot[0] ?? 0;
  const py = r?.pivot[1] ?? 0;
  const pt = (v: Vec3) => {
    const x = px + (v[0] - px) * c - (v[1] - py) * s;
    const y = py + (v[0] - px) * s + (v[1] - py) * c;
    return new THREE.Vector3(x, v[2], -y);
  };
  const dir = (v: Vec3) => new THREE.Vector3(v[0] * c - v[1] * s, v[2], -(v[0] * s + v[1] * c));
  return { pt, dir };
}

/** herrajes de perfiles ocultos: se ocultan con ellos (uniones con alguna pieza oculta, patas/tapas de la pieza, o por posición) */
export function hideMemberPrims(prims: AccPrim[], hidden: Set<string>, asm: Assembly, cat: Catalog): AccPrim[] {
  const hid = asm.members.filter((m) => hidden.has(m.key));
  if (!hid.length) return prims;
  const vis = asm.members.filter((m) => !hidden.has(m.key));
  const boxOf = (m: (typeof asm.members)[number], e: number) => {
    const p = cat.profiles.find((x) => x.id === m.profileId);
    if (!p) return null;
    const b = memberBox(m, p);
    return { min: b.min.map((v) => v - e) as Vec3, max: b.max.map((v) => v + e) as Vec3 };
  };
  const hidBoxes = hid.map((m) => boxOf(m, 30)).filter((b): b is NonNullable<typeof b> => !!b);
  const visBoxes = vis.map((m) => boxOf(m, 1)).filter((b): b is NonNullable<typeof b> => !!b);
  const hidIds = new Set(hid.map((m) => m.id));
  const byKey = new Map(asm.joints.map((j) => [j.key, j]));
  const jointHidden = (j?: { a: string; b: string }) => !!j && (hidden.has(j.a) || hidden.has(j.b));
  // claves de unión que no están en la lista (p. ej. "esq:A|B|0"): se leen las piezas del nombre
  const keyHidden = (k: string) => {
    const j = byKey.get(k);
    if (j) return jointHidden(j);
    return k.replace(/^[a-z]+:/, '').split('|').some((x) => hidden.has(x));
  };
  const byId = new Map(asm.joints.map((j) => [j.id, j]));
  return prims.filter((p) => {
    const r = p.info?.ref;
    // el cubo / esquinero se oculta sólo si se ocultan los tres perfiles de la esquina
    if (r?.type === 'corner') return !r.key.replace(/^esq3:/, '').split('|').every((x) => hidden.has(x));
    if (r?.type === 'bracket') return !keyHidden(r.jointKey);
    if (r?.type === 'screw') return r.jointKey ? !keyHidden(r.jointKey) : !jointHidden(byId.get(r.jointId));
    if (r?.type === 'foot' || r?.type === 'cap') return !hidIds.has(r.memberId);
    if ('pick' in p && p.pick) return !keyHidden(p.pick.jointKey);
    for (const j of asm.joints) if (p.id.includes(j.key)) return !jointHidden(j);
    if (p.owner) return true;
    const a = anchor(p);
    return !(hidBoxes.some((b) => inside(a, b)) && !visBoxes.some((b) => inside(a, b)));
  });
}
