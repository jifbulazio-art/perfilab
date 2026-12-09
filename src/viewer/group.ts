import type { ExtraMember, ExtraPanel, Member, Project, Vec3 } from '../domain/types';
import { movePanelPatch, ownGeometryPatch } from '../engine/panelEdit';
import { extraGlassGap } from '../engine/extraMembers';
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

export type PanelGroupItem = { d0: ExtraPanel; z0: number };

/** Inicio del movimiento de una tabla: pasa a medidas propias si hace falta y toma su altura. */
export function panelMoveStart(def: ExtraPanel, model: Model): { d0: ExtraPanel; own: Partial<ExtraPanel> | null; z0: number } | null {
  const parts = model.assembly.panels.filter((p) => p.key.split('~')[0] === `tabla-extra-${def.id}`);
  if (!parts.length) return null;
  const own = ownGeometryPatch(def, parts);
  const d0: ExtraPanel = { ...def, ...(own ?? {}) };
  if (!d0.plane && !(d0.outline && d0.outline.length >= 3)) return null;
  const lo = Math.min(...parts.map((p) => p.min[2]));
  const glass = parts[0].look.core === 'vidrio' || parts[0].look.core === 'acrilico';
  const z0 = d0.restOn ? lo - (glass ? extraGlassGap(d0) : 0) : d0.z ?? lo - (glass ? extraGlassGap(d0) : 0);
  return { d0, own, z0 };
}

/**
 * Otras tablas agregadas de la selección múltiple (si `key` es parte de ella).
 * Devuelve también los cambios para que tengan medidas propias (aplicar antes de mover).
 */
export function panelGroupOthers(project: Project, model: Model, key: string): { items: PanelGroupItem[]; own: Record<string, Partial<ExtraPanel>> } {
  const multi = useStore.getState().multi;
  const items: PanelGroupItem[] = [];
  const own: Record<string, Partial<ExtraPanel>> = {};
  if (multi.length < 2 || !multi.includes(key)) return { items, own };
  const self = key.split('~')[0];
  const seen = new Set<string>([self]);
  for (const k of multi) {
    const b = k.split('~')[0];
    if (seen.has(b) || !b.startsWith('tabla-extra-')) continue;
    seen.add(b);
    const def = (project.extraPanels ?? []).find((d) => `tabla-extra-${d.id}` === b);
    const st = def && panelMoveStart(def, model);
    if (!st) continue;
    if (st.own) own[def!.id] = st.own;
    items.push({ d0: st.d0, z0: st.z0 });
  }
  return { items, own };
}

/** Corre las tablas `d` mm sobre el eje k. */
export function movePanelsPatches(items: PanelGroupItem[], k: 0 | 1 | 2, d: number): Record<string, Partial<ExtraPanel>> {
  const out: Record<string, Partial<ExtraPanel>> = {};
  for (const { d0, z0 } of items) out[d0.id] = movePanelPatch(d0, k, d, z0);
  return out;
}
