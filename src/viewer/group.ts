import type { ExtraMember, Member, Project, Vec3 } from '../domain/types';
import type { Model } from '../engine/model';
import { useStore } from '../state/store';

// ============================================================================
// Edición en grupo: cuando hay varias piezas seleccionadas, mover o estirar
// una arrastra a las demás piezas sueltas de la selección.
// ============================================================================

export type GroupItem = { def: ExtraMember; m: Member };

/** Otras piezas sueltas (fijo) de la selección múltiple, si `key` es parte de ella. */
export function groupOthers(project: Project, model: Model, key: string): GroupItem[] {
  const multi = useStore.getState().multi;
  if (multi.length < 2 || !multi.includes(key)) return [];
  const out: GroupItem[] = [];
  for (const k of multi) {
    if (k === key) continue;
    const def = (project.extraMembers ?? []).find((d) => `extra-${d.id}` === k);
    const m = model.assembly.members.find((x) => x.key === k);
    if (def && m && def.kind === 'fijo') out.push({ def, m });
  }
  return out;
}

const r = (v: number) => Math.round(v * 1000) / 1000;

/** Corre las piezas `d` mm sobre el eje k (las apoyadas en el piso no suben ni bajan). */
export function movePatches(items: GroupItem[], k: number, d: number): Record<string, Partial<ExtraMember>> {
  const out: Record<string, Partial<ExtraMember>> = {};
  for (const { def, m } of items) {
    if (k === 2 && def.to === '@piso') continue;
    const s = [...m.start] as Vec3;
    s[k] = r(s[k] + d);
    out[def.id] = { start: s, length: m.length };
  }
  return out;
}

/** Estira (o acorta) `d` mm el mismo extremo de las piezas paralelas a `axis`. */
export function stretchPatches(items: GroupItem[], axis: Member['axis'], sign: 1 | -1, d: number): Record<string, Partial<ExtraMember>> {
  const out: Record<string, Partial<ExtraMember>> = {};
  const i = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  for (const { def, m } of items) {
    if (m.axis !== axis) continue;
    const length = Math.max(10, m.length + d);
    const s = [...m.start] as Vec3;
    if (sign < 0) s[i] = r(m.start[i] + m.length - length);
    out[def.id] = { start: s, length: r(length), ...(sign < 0 && def.to === '@piso' ? { to: undefined } : {}) };
  }
  return out;
}
