import { useStore } from './store';

// ============================================================================
// Deshacer / rehacer global. Se guarda una "foto" del estado editable
// (proyectos, proyecto actual, catálogo, plantillas, visibilidad de piezas y
// vistas) antes de cada cambio. Los cambios muy seguidos (arrastrar un
// control, tipear un número) se agrupan en un solo paso.
// ============================================================================

type Snap = Pick<ReturnType<typeof useStore.getState>, 'projects' | 'currentId' | 'catalog' | 'templates' | 'flags' | 'isolated' | 'isoKeys'>;

const past: Snap[] = [];
const future: Snap[] = [];
const LIMIT = 150;
const GROUP_MS = 450;
let applying = false;
let lastPush = 0;

const pick = (s: ReturnType<typeof useStore.getState>): Snap => ({ projects: s.projects, currentId: s.currentId, catalog: s.catalog, templates: s.templates, flags: s.flags, isolated: s.isolated, isoKeys: s.isoKeys });

export function startHistory() {
  let prev = pick(useStore.getState());
  useStore.subscribe((s) => {
    const cur = pick(s);
    const changed = cur.projects !== prev.projects || cur.currentId !== prev.currentId || cur.catalog !== prev.catalog || cur.templates !== prev.templates || cur.flags !== prev.flags || cur.isoKeys !== prev.isoKeys;
    if (!changed) return;
    if (!applying) {
      const now = Date.now();
      if (now - lastPush > GROUP_MS) {
        past.push(prev);
        if (past.length > LIMIT) past.shift();
        future.length = 0;
      }
      lastPush = now;
    }
    prev = cur;
  });
}

function apply(s: Snap) {
  applying = true;
  useStore.setState({ ...s, selection: null });
  applying = false;
  lastPush = 0;
}

export function undo(): boolean {
  const s = past.pop();
  if (!s) return false;
  future.push(pick(useStore.getState()));
  apply(s);
  return true;
}

export function redo(): boolean {
  const s = future.pop();
  if (!s) return false;
  past.push(pick(useStore.getState()));
  apply(s);
  return true;
}

/**
 * Ensayo: corre `fn` (que usa las acciones del store) y devuelve cómo quedaría el
 * proyecto, sin aplicar nada (se restaura el estado completo y no entra al historial).
 * Sirve para la vista previa al pasar el mouse sobre las opciones de una lista.
 */
let dry = false;
export const isDryRun = () => dry;
export function dryRunProject(fn: () => void) {
  const saved = useStore.getState();
  applying = true;
  dry = true;
  try {
    fn();
    return useStore.getState().current();
  } catch {
    return null;
  } finally {
    useStore.setState(saved, true);
    dry = false;
    applying = false;
  }
}

export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;
