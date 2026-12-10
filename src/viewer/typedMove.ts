import type { Project } from '../domain/types';
import { useStore } from '../state/store';

// Mover escribiendo los mm: cada tecla muestra el resultado al instante (vista previa);
// Enter lo deja, Esc / clic afuera / otra flecha lo deshace y vuelve a como estaba.

export interface TypedSession {
  snap: Project;
  apply: (d: number) => void;
}

export const parseMm = (v: string) => {
  const d = Number(v.replace(',', '.'));
  return v.trim() && Number.isFinite(d) ? Math.round(d * 10) / 10 : 0;
};

export function beginTyped(apply: (d: number) => void): TypedSession {
  return { snap: useStore.getState().current(), apply };
}

/** vuelve el proyecto a como estaba antes de empezar a escribir */
export function cancelTyped(s: TypedSession | null) {
  if (!s) return;
  useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id === s.snap.id ? s.snap : p)) }));
}
