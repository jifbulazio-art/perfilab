import { useMemo, useRef } from 'react';
import { useStore } from './store';
import { buildModel, type Model } from '../engine/model';

/** Modelo derivado del proyecto actual (fuente única para 3D, planos, BOM...). */
export function useModel(): Model {
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId) ?? s.projects[0]);
  const catalog = useStore((s) => s.catalog);
  const inventory = useStore((s) => s.inventory);
  const preview = useStore((s) => s.preview);
  const last = useRef<Model | null>(null);
  return useMemo(() => {
    if (preview) {
      // vista previa: si falla, se sigue viendo el modelo real
      try {
        return buildModel(preview(project), catalog, inventory);
      } catch {
        /* sigue abajo */
      }
    }
    try {
      const m = buildModel(project, catalog, inventory);
      last.current = m;
      return m;
    } catch (e) {
      // un cálculo que falla no debe tumbar la app: se muestra el último modelo válido + aviso
      console.error('PerfiLab: error al calcular el modelo', e);
      if (!last.current) throw e;
      return { ...last.current, warnings: [{ severity: 'error', code: 'calculo-fallido', message: `El último cambio no se pudo calcular (${(e as Error).message}). Se muestra el estado anterior: deshacé el cambio (Ctrl+Z).`, refs: [] }, ...last.current.warnings] };
    }
  }, [project, catalog, inventory, preview]);
}

export function useProject() {
  return useStore((s) => s.projects.find((p) => p.id === s.currentId) ?? s.projects[0]);
}

/** Para los paneles de opciones: mientras se prueba una opción con la vista previa (al pasar el mouse)
 *  siguen mostrando el modelo real. Si se redibujaran con la vista previa cambiarían de alto, se
 *  movería el scroll y se cerraría la lista que se está mirando. */
export function useStableModel(live: Model): Model {
  const previewing = useStore((s) => !!s.preview);
  const last = useRef(live);
  if (!previewing) last.current = live;
  return previewing ? last.current : live;
}
