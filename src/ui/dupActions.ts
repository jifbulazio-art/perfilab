import type { ExtraPanel, Panel } from '../domain/types';
import { buildModel } from '../engine/model';
import { extraGlassGap } from '../engine/extraMembers';
import { ownGeometryPatch } from '../engine/panelEdit';
import { useStore } from '../state/store';
import { toast } from './widgets';

const isPanelKey = (k: string) => k.startsWith('tabla');

/** Lo seleccionado (uno o varios): perfiles y tablas; los cajones no se duplican así. */
export function selectedKeys(): string[] {
  const st = useStore.getState();
  const keys = st.multi.length ? st.multi : st.selection ? [st.selection.key] : [];
  return keys.filter((k) => !k.startsWith('cajon-'));
}
/** sólo los perfiles seleccionados */
export function selectedMemberKeys(): string[] {
  return selectedKeys().filter((k) => !isPanelKey(k));
}

/** Copia de cada tabla, con medidas propias en el mismo lugar (no depende de los perfiles ni de otra tabla). */
function panelCopies(keys: string[]): { from: string; def: Omit<ExtraPanel, 'id'> }[] {
  const st = useStore.getState();
  const project = st.current();
  const model = buildModel(project, st.catalog, st.inventory);
  const bases = [...new Set(keys.filter(isPanelKey).map((k) => k.split('~')[0]))];
  const out: { from: string; def: Omit<ExtraPanel, 'id'> }[] = [];
  for (const b of bases) {
    const parts: Panel[] = model.assembly.panels.filter((p) => p.key.split('~')[0] === b);
    if (!parts.length) continue;
    const glass = parts[0].look.core === 'vidrio' || parts[0].look.core === 'acrilico';
    const lo = [0, 1, 2].map((i) => Math.min(...parts.map((p) => p.min[i])));
    const hi = [0, 1, 2].map((i) => Math.max(...parts.map((p) => p.min[i] + p.size[i])));
    const def = (project.extraPanels ?? []).find((d) => `tabla-extra-${d.id}` === b);
    if (def) {
      const { id: _id, ...rest } = structuredClone(def);
      void _id;
      const patch = ownGeometryPatch(def, parts) ?? {};
      const c: Omit<ExtraPanel, 'id'> = { ...rest, ...patch };
      // apoyada sobre otra tabla: la copia queda suelta, a la misma altura
      if (c.restOn) {
        c.restOn = undefined;
        c.z = lo[2] - (glass ? extraGlassGap(c) : 0);
      }
      if (c.name) c.name = `${c.name} (copia)`;
      out.push({ from: b, def: c });
    } else if (!parts[0].normal) {
      // tapa del diseño base: pasa a ser una tabla suelta igual
      out.push({ from: b, def: { a: '', thickness: parts[0].size[2], overhang: 0, mount: 'apoyada', outline: [[lo[0], lo[1]], [hi[0], lo[1]], [hi[0], hi[1]], [lo[0], hi[1]]], z: lo[2] - (glass ? extraGlassGap({}) : 0), materialId: parts[0].materialId } });
    }
  }
  return out;
}

/** Duplica (queda encima, listo para mover) o espeja (copia del otro lado del mueble). Perfiles y tablas. */
export function duplicateSelection(mirror?: 'x' | 'y', keys = selectedKeys()) {
  const st = useStore.getState();
  const mk = keys.filter((k) => !isPanelKey(k) && !k.startsWith('cajon-'));
  const pk = mirror ? [] : keys.filter(isPanelKey);
  if (!mk.length && !pk.length) return toast(mirror ? 'Seleccioná uno o varios perfiles para espejar' : 'Seleccioná perfiles o tablas para duplicar');
  const copies = pk.length ? panelCopies(pk) : [];
  const nk = mk.length ? st.duplicateMembers(mk, mirror) : [];
  const np = copies.length ? useStore.getState().addExtraPanels(copies.map((c) => c.def)).map((id) => `tabla-extra-${id}`) : [];
  // las copias de piezas agrupadas quedan agrupadas entre sí (cada grupo con su copia)
  if (!mirror) {
    const map = new Map<string, string>();
    const asm = buildModel(st.current(), st.catalog, st.inventory).assembly;
    const msKeys = mk.filter((k) => asm.members.some((m) => m.key === k));
    if (msKeys.length === nk.length) msKeys.forEach((k, i) => map.set(k, nk[i]));
    copies.forEach((c, i) => map.set(c.from, np[i]));
    for (const g of st.current().groups ?? []) {
      const ng = [...new Set(g.keys.map((k) => map.get(k) ?? map.get(k.split('~')[0])).filter((k): k is string => !!k))];
      if (ng.length > 1) useStore.getState().groupKeys(ng);
    }
    // tornillos sueltos (también los de arriba, que atraviesan la tabla) de los perfiles copiados
    const fs = (st.current().freeScrews ?? []).filter((f) => map.has(f.a));
    if (fs.length) {
      const copies2 = fs.map((f) => {
        const A = asm.members.find((m) => m.key === f.a);
        const rel: [number, number] | undefined = f.through ? f.rel ?? (A ? [(f.x ?? A.start[0]) - A.start[0], (f.y ?? A.start[1]) - A.start[1]] : undefined) : undefined;
        return { ...f, id: Math.random().toString(36).slice(2, 8), a: map.get(f.a)!, ...(rel ? { rel } : {}) };
      });
      // el original también pasa a seguir a su perfil (para que no quede atrás si se mueve)
      const fixed = (useStore.getState().current().freeScrews ?? []).map((f) => {
        if (!f.through || f.rel || !map.has(f.a)) return f;
        const A = asm.members.find((m) => m.key === f.a);
        return A ? { ...f, rel: [(f.x ?? A.start[0]) - A.start[0], (f.y ?? A.start[1]) - A.start[1]] as [number, number] } : f;
      });
      useStore.getState().updateProject({ freeScrews: [...fixed, ...copies2] });
    }
    // y las copias de piezas giradas quedan giradas igual
    const rots = st.current().rotations ?? [];
    const extra = rots
      .map((r) => ({ id: Math.random().toString(36).slice(2, 8), angle: r.angle, pivot: r.pivot, keys: [...new Set(r.keys.map((k) => map.get(k) ?? map.get(k.split('~')[0])).filter((k): k is string => !!k))] }))
      .filter((r) => r.keys.length);
    if (extra.length) useStore.getState().updateProject({ rotations: [...(useStore.getState().current().rotations ?? []), ...extra] });
  }
  const all = [...nk, ...np];
  if (!all.length) return toast(mirror ? 'Del otro lado ya hay piezas iguales: no hace falta espejar' : 'No se pudo duplicar');
  const s2 = useStore.getState();
  s2.setTool('seleccionar');
  s2.select(nk.length ? { kind: 'member', key: nk[0] } : { kind: 'panel', key: np[0] });
  if (all.length > 1) s2.addMulti(all.slice(1));
  const what = [nk.length ? `${nk.length} perfil(es)` : '', np.length ? `${np.length} tabla(s)` : ''].filter(Boolean).join(' y ');
  if (mirror) toast(`${what} espejado(s) ${mirror === 'x' ? 'de izquierda a derecha' : 'de adelante hacia atrás'} respecto del centro del mueble${keys.some(isPanelKey) ? ' (las tablas no se espejan)' : ''} · Ctrl+Z deshace`);
  else {
    s2.setMoveMode(true);
    toast(`${what} duplicado(s) en el mismo lugar: arrastrá las flechas para ubicarlos · Esc termina · Ctrl+Z deshace`);
  }
}
