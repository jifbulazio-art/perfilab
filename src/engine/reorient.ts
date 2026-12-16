import { axisIndex, memberBox, sectionExtents } from '../domain/geometry';
import type { Axis, Member, ProfileModel, Vec3 } from '../domain/types';

/**
 * Gira una pieza para que vaya en otro eje, apoyada donde estaba: conserva la esquina de abajo
 * (mínimo x, y, z) y el largo. Acostada, el lado ancho del perfil queda apoyado (plano).
 */
export function reorient(m: Pick<Member, 'axis' | 'widthAxis' | 'start' | 'length'>, p: ProfileModel, axis: Axis): { start: Vec3; widthAxis: Axis } {
  const box = memberBox(m as Member, p);
  const widthAxis: Axis = axis === 'z' ? (m.widthAxis !== 'z' ? m.widthAxis : 'x') : axis === 'x' ? 'y' : 'x';
  const ext = sectionExtents({ axis, widthAxis }, p);
  const start: Vec3 = [0, 0, 0];
  for (const a of ['x', 'y', 'z'] as Axis[]) {
    const i = axisIndex(a);
    start[i] = a === axis ? box.min[i] : box.min[i] + ext[a] / 2;
  }
  return { start, widthAxis };
}
