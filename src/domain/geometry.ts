import type { Axis, Member, ProfileModel, Vec3 } from './types';

export const AXES: Axis[] = ['x', 'y', 'z'];
export const axisIndex = (a: Axis): number => (a === 'x' ? 0 : a === 'y' ? 1 : 2);
export const unit = (a: Axis): Vec3 => (a === 'x' ? [1, 0, 0] : a === 'y' ? [0, 1, 0] : [0, 0, 1]);
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const round = (v: number, d = 2): number => Math.round(v * 10 ** d) / 10 ** d;

/** Tercer eje dado dos ejes distintos. */
export function otherAxis(a: Axis, b: Axis): Axis {
  return AXES.find((x) => x !== a && x !== b)!;
}

/** Dimensiones de la sección proyectadas sobre los ejes mundiales. */
export function sectionExtents(m: Pick<Member, 'axis' | 'widthAxis'>, p: ProfileModel): Record<Axis, number> {
  const heightAxis = otherAxis(m.axis, m.widthAxis);
  const r: Record<Axis, number> = { x: 0, y: 0, z: 0 };
  r[m.widthAxis] = p.width;
  r[heightAxis] = p.height;
  return r;
}

/** Caja envolvente de una pieza (min, max). */
export function memberBox(m: Member, p: ProfileModel): { min: Vec3; max: Vec3 } {
  const ext = sectionExtents(m, p);
  const min: Vec3 = [0, 0, 0];
  const max: Vec3 = [0, 0, 0];
  for (const a of AXES) {
    const i = axisIndex(a);
    if (a === m.axis) {
      min[i] = m.start[i];
      max[i] = m.start[i] + m.length;
    } else {
      min[i] = m.start[i] - ext[a] / 2;
      max[i] = m.start[i] + ext[a] / 2;
    }
  }
  return { min, max };
}

export function boxesOverlap(a: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }, eps = 0.01): boolean {
  for (let i = 0; i < 3; i++) {
    if (a.max[i] - eps <= b.min[i] || b.max[i] - eps <= a.min[i]) return false;
  }
  return true;
}

export function fmtMm(v: number, d = 1): string {
  const r = round(v, d);
  return `${r.toLocaleString('es-AR', { maximumFractionDigits: d })} mm`;
}
