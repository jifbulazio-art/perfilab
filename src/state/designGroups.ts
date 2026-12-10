import type { Template } from '../domain/types';

/** nombre sin el sufijo de variante/copia */
export function baseDesignName(n: string): string {
  return n.replace(/\s+—\s+Variante [A-Z]+(\s+\d+)?$/, '').replace(/\s+\(copia\)(\s+\d+)?$/, '').trim();
}

export const groupKey = (t: Template) => t.group ?? `nombre:${baseDesignName(t.name).toLowerCase()}`;

/**
 * Diseños guardados con las variantes de un mismo mueble juntas: cada grupo en el
 * lugar de su diseño más viejo ('creado') o del que se tocó último ('reciente');
 * dentro del grupo, en el orden en que se crearon. `child`: no es el primero del grupo.
 */
export function groupedTemplates(list: Template[], order: 'creado' | 'reciente' = 'creado'): { t: Template; child: boolean; size: number }[] {
  return orderedGroups(list, order).flatMap((g) => g.map((t, i) => ({ t, child: i > 0, size: g.length })));
}

/**
 * Grupos de variantes en orden. Si el usuario los reordenó (campo `order`) manda ese
 * orden; los que todavía no tienen lugar van arriba (los nuevos), por fecha.
 * Dentro de un grupo: por `order` y si no por creación. El primero es el "original".
 */
export function orderedGroups(list: Template[], order: 'creado' | 'reciente' = 'creado'): Template[][] {
  const groups = new Map<string, Template[]>();
  for (const t of list) groups.set(groupKey(t), [...(groups.get(groupKey(t)) ?? []), t]);
  const when = (t: Template) => (order === 'reciente' ? (t.updatedAt ?? t.createdAt) : t.createdAt) ?? '';
  const byOrder = (a: Template, b: Template) => {
    const oa = a.order ?? Infinity;
    const ob = b.order ?? Infinity;
    if (oa !== ob) return oa - ob;
    return (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
  };
  const arr = [...groups.values()].map((g) => g.slice().sort(byOrder));
  const minOrd = (g: Template[]) => Math.min(...g.map((t) => t.order ?? Infinity));
  arr.sort((a, b) => {
    const oa = minOrd(a);
    const ob = minOrd(b);
    if (oa !== ob) return isFinite(oa) && isFinite(ob) ? oa - ob : isFinite(oa) ? 1 : -1;
    const ka = order === 'reciente' ? a.map(when).sort().at(-1)! : when(a[0]);
    const kb = order === 'reciente' ? b.map(when).sort().at(-1)! : when(b[0]);
    return order === 'reciente' ? kb.localeCompare(ka) : ka.localeCompare(kb);
  });
  return arr;
}

/**
 * Lista de ids después de arrastrar `dragId` antes/después de `targetId`.
 * El primero de un grupo (o uno suelto) arrastra todo su grupo; una variante sólo se
 * reacomoda dentro de su grupo. null: no se puede (variante soltada en otro grupo).
 */
export function moveTemplate(list: Template[], dragId: string, targetId: string, after: boolean, order: 'creado' | 'reciente' = 'creado'): string[] | null {
  const groups = orderedGroups(list, order);
  const gi = groups.findIndex((g) => g.some((t) => t.id === dragId));
  const ti = groups.findIndex((g) => g.some((t) => t.id === targetId));
  if (gi < 0 || ti < 0 || dragId === targetId) return null;
  const head = groups[gi][0].id === dragId;
  if (gi === ti) {
    // dentro del grupo (también el original: se puede poner una variante primero)
    const g = groups[gi].filter((t) => t.id !== dragId);
    const at = g.findIndex((t) => t.id === targetId) + (after ? 1 : 0);
    g.splice(at, 0, groups[gi][0].id === dragId ? groups[gi][0] : groups[gi].find((t) => t.id === dragId)!);
    groups[gi] = g;
  } else {
    if (!head) return null;
    const moving = groups[gi];
    const rest = groups.filter((_, i) => i !== gi);
    const at = rest.findIndex((g) => g.some((t) => t.id === targetId)) + (after ? 1 : 0);
    rest.splice(at, 0, moving);
    return rest.flat().map((t) => t.id);
  }
  return groups.flat().map((t) => t.id);
}
