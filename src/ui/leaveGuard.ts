import { isDirty, useStore } from '../state/store';
import { askChoice, askText, toast } from './widgets';

/**
 * Antes de dejar el diseño actual (abrir otro, una tipología base, etc.): si
 * tiene cambios sin guardar, pregunta. Devuelve false si el usuario cancela.
 */
export async function confirmLeave(targetId?: string): Promise<boolean> {
  const st = useStore.getState();
  const p = st.current();
  if (targetId && targetId === p.id) return true;
  if (!isDirty(p)) return true;
  const r = await askChoice(`"${p.name}" tiene cambios sin guardar. ¿Querés guardarlos antes de salir?`, [
    { id: 'cancelar', label: 'Cancelar' },
    { id: 'no', label: 'No guardar' },
    { id: 'guardar', label: p.baseOf ? 'Guardar como diseño nuevo…' : 'Guardar', primary: true },
  ]);
  if (!r || r === 'cancelar') return false;
  if (r === 'no') {
    if (p.saved) st.discardChanges();
    return true;
  }
  if (!p.baseOf) {
    st.saveCurrent();
    toast(`"${p.name}" guardado`);
    return true;
  }
  const name = await askText('Nombre de tu diseño nuevo:', p.name.replace(/ \(base\)$/, ' nuevo'));
  if (!name?.trim()) return false;
  if (st.projects.some((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase())) {
    toast('Ya hay un diseño con ese nombre: usá otro.');
    return false;
  }
  st.saveCurrentAs(name);
  toast(`Guardado como "${name.trim()}"`);
  return true;
}
