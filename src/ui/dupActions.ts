import { useStore } from '../state/store';
import { toast } from './widgets';

/** Perfiles seleccionados (uno o varios). */
export function selectedMemberKeys(): string[] {
  const st = useStore.getState();
  const keys = st.multi.length ? st.multi : st.selection ? [st.selection.key] : [];
  return keys.filter((k) => !k.startsWith('tabla') && !k.startsWith('cajon-'));
}

/** Duplica (queda encima, listo para mover) o espeja (copia del otro lado del mueble). */
export function duplicateSelection(mirror?: 'x' | 'y', keys = selectedMemberKeys()) {
  const st = useStore.getState();
  if (!keys.length) return toast('Seleccioná uno o varios perfiles para duplicar');
  const nk = st.duplicateMembers(keys, mirror);
  if (!nk.length) return toast(mirror ? 'Del otro lado ya hay piezas iguales: no hace falta espejar' : 'No se pudo duplicar');
  st.setTool('seleccionar');
  st.select({ kind: 'member', key: nk[0] });
  if (nk.length > 1) st.addMulti(nk.slice(1));
  if (mirror) toast(`${nk.length} pieza(s) espejada(s) ${mirror === 'x' ? 'de izquierda a derecha' : 'de adelante hacia atrás'} respecto del centro del mueble · Ctrl+Z deshace`);
  else {
    st.setMoveMode(true);
    toast(`${nk.length} pieza(s) duplicada(s) en el mismo lugar: arrastrá las flechas para ubicarlas · Esc termina · Ctrl+Z deshace`);
  }
}
