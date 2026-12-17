import type { Assembly, Catalog, ComponentItem, ProfileModel, Project, RemnantPiece } from '../domain/types';
import { buildBudget, type Budget } from './bom';
import { buildCutList } from './cutlist';

// ============================================================================
// "¿Y si fuera otro perfil?": el MISMO armado (mismas piezas, mismos largos,
// mismas uniones) pero con perfiles y herrajes de otra serie (20, 30, 40).
// Es un aproximado: no se recalcula la geometría (los largos reales cambian
// unos milímetros según el ancho del perfil) ni la resistencia.
// ============================================================================

export interface SeriesQuote {
  series: string;
  budget: Budget;
  /** perfil original → perfil usado */
  profiles: { from: ProfileModel; to: ProfileModel }[];
  /** herraje original → reemplazo (sólo los que cambian) */
  items: { from: string; to: string }[];
  /** herrajes que no tienen equivalente en la serie (se dejan igual) */
  kept: string[];
}

/** Series disponibles en el catálogo, de menor a mayor. */
export function catalogSeries(cat: Catalog): string[] {
  return [...new Set(cat.profiles.map((p) => p.series))].sort((a, b) => Number(a) - Number(b));
}

/** Perfil equivalente en otra serie: misma forma (cantidad de módulos en cada lado), si no el cuadrado. */
export function equivalentProfile(cat: Catalog, from: ProfileModel, series: string): ProfileModel | null {
  if (from.series === series) return from;
  const cands = cat.profiles.filter((p) => p.series === series);
  if (!cands.length) return null;
  const cw = Math.round(from.width / from.module);
  const ch = Math.round(from.height / from.module);
  const shape = (p: ProfileModel) => [Math.round(p.width / p.module), Math.round(p.height / p.module)].sort().join('x');
  const want = [cw, ch].sort().join('x');
  return cands.find((p) => shape(p) === want) ?? cands.find((p) => shape(p) === '1x1') ?? cands[0];
}

/** Cambia las medidas que aparecen en el id ("escuadra-interna-4040" → "-2020", "tapa-4080" → "tapa-2040"). */
function scaleIdTokens(id: string, from: number, to: number): string {
  return id.replace(/(?<!\d)(\d{2})(\d{2})(?!\d)/g, (all, a: string, b: string) => {
    const A = Number(a);
    const B = Number(b);
    if (A % from || B % from) return all;
    return `${(A / from) * to}${(B / from) * to}`;
  }).replace(new RegExp(`-${from}$`), `-${to}`);
}

/** Herrajes sin serie que igual cambian con la medida del perfil. */
const ALIASES: Record<string, Record<string, string>> = {
  'tornillo-bloque-m8': { '20': 'tornillo-bloque-m6' },
  'tornillo-bloque-m6': { '30': 'tornillo-bloque-m8', '40': 'tornillo-bloque-m8' },
};

const fits = (c: ComponentItem, series: string) => !c.series.length || c.series.includes(series);

/** Herraje equivalente en otra serie. null = no cambia. */
export function equivalentItem(cat: Catalog, id: string, fromModule: number, series: string): string | null {
  const alias = ALIASES[id]?.[series];
  if (alias && cat.components.some((c) => c.id === alias)) return alias;
  const item = cat.components.find((c) => c.id === id);
  if (!item || fits(item, series)) return null;
  const toModule = Number(series);
  const byName = scaleIdTokens(id, fromModule, toModule);
  if (byName !== id && cat.components.some((c) => c.id === byName)) return byName;
  // misma familia (mismo id sin rosca ni largo), misma categoría, compatible con la serie; el de largo más parecido
  const fam = (s: string) => s.replace(/-m\d+(x\d+)?/g, '').replace(/\d{4}/g, '');
  const pool = cat.components.filter((c) => c.category === item.category && c.series.includes(series));
  const same = pool.filter((c) => fam(c.id) === fam(id));
  const list = same.length ? same : [];
  if (!list.length) return null;
  const scaledLen = item.length != null ? (item.length * toModule) / fromModule : null;
  list.sort((a, b) => Math.abs((a.length ?? 0) - (scaledLen ?? 0)) - Math.abs((b.length ?? 0) - (scaledLen ?? 0)));
  return list[0].id;
}

/** Presupuesto del mismo armado hecho en otra serie de perfil. */
export function quoteInSeries(project: Project, asm: Assembly, cat: Catalog, inventory: RemnantPiece[], series: string): SeriesQuote | null {
  const profOf = new Map(cat.profiles.map((p) => [p.id, p]));
  const pmap = new Map<string, ProfileModel>();
  for (const m of asm.members) {
    const from = profOf.get(m.profileId);
    if (!from || pmap.has(from.id)) continue;
    const to = equivalentProfile(cat, from, series);
    if (!to) return null;
    pmap.set(from.id, to);
  }
  // módulo de origen de cada herraje: el del perfil de la unión (o el más usado)
  const modules = asm.members.map((m) => profOf.get(m.profileId)?.module ?? 40);
  const mainModule = modules.sort((a, b) => modules.filter((x) => x === b).length - modules.filter((x) => x === a).length)[0] ?? 40;
  const imap = new Map<string, string>();
  const kept = new Set<string>();
  for (const h of asm.hardware) {
    if (imap.has(h.itemId) || kept.has(h.itemId)) continue;
    const item = cat.components.find((c) => c.id === h.itemId);
    if (!item || (fits(item, series) && !ALIASES[h.itemId]?.[series])) continue;
    const srcModule = item.series.length ? Number(item.series.find((s) => modules.includes(Number(s))) ?? item.series[0]) : mainModule;
    const to = equivalentItem(cat, h.itemId, srcModule, series);
    if (to) imap.set(h.itemId, to);
    else kept.add(h.itemId);
  }
  const swapped: Assembly = {
    ...asm,
    members: asm.members.map((m) => ({ ...m, profileId: pmap.get(m.profileId)?.id ?? m.profileId })),
    hardware: asm.hardware.map((h) => ({ ...h, itemId: imap.get(h.itemId) ?? h.itemId })),
  };
  const budget = buildBudget(project, swapped, buildCutList(swapped, cat), cat, inventory);
  return {
    series,
    budget,
    profiles: [...pmap.entries()].map(([f, to]) => ({ from: profOf.get(f)!, to })),
    items: [...imap.entries()].map(([from, to]) => ({ from, to })),
    kept: [...kept],
  };
}
