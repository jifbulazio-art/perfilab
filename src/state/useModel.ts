import { useMemo } from 'react';
import { useStore } from './store';
import { buildModel, type Model } from '../engine/model';

/** Modelo derivado del proyecto actual (fuente única para 3D, planos, BOM...). */
export function useModel(): Model {
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId) ?? s.projects[0]);
  const catalog = useStore((s) => s.catalog);
  const inventory = useStore((s) => s.inventory);
  return useMemo(() => buildModel(project, catalog, inventory), [project, catalog, inventory]);
}

export function useProject() {
  return useStore((s) => s.projects.find((p) => p.id === s.currentId) ?? s.projects[0]);
}
