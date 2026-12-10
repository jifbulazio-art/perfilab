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
  const groups = new Map<string, Template[]>();
  for (const t of list) groups.set(groupKey(t), [...(groups.get(groupKey(t)) ?? []), t]);
  const when = (t: Template) => (order === 'reciente' ? (t.updatedAt ?? t.createdAt) : t.createdAt) ?? '';
  const arr = [...groups.values()].map((g) => g.slice().sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')));
  arr.sort((a, b) => {
    const ka = order === 'reciente' ? a.map(when).sort().at(-1)! : when(a[0]);
    const kb = order === 'reciente' ? b.map(when).sort().at(-1)! : when(b[0]);
    return order === 'reciente' ? kb.localeCompare(ka) : ka.localeCompare(kb);
  });
  return arr.flatMap((g) => g.map((t, i) => ({ t, child: i > 0, size: g.length })));
}
