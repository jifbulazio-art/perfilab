import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { catalogSeries, quoteInSeries } from '../seriesSwap';

const cat = createDefaultCatalog();
const out = (globalThis as any).process.stdout;

it('mesa 4040: el mismo armado en 2020 y 3030 sale más barato, con piezas de esa serie', () => {
  const p = newProjectFromTypology('mesa');
  const m = buildModel(p, cat);
  expect(catalogSeries(cat)).toEqual(['20', '30', '40']);
  const totals: Record<string, number> = {};
  for (const s of catalogSeries(cat)) {
    const q = quoteInSeries(p, m.assembly, cat, [], s)!;
    totals[s] = q.budget.total;
    out.write(`\n${s}: ${q.budget.total.toFixed(0)} sin precio ${q.budget.missingPrices} · ${q.profiles.map((x) => `${x.from.id}→${x.to.id}`).join(', ')} · ${q.items.map((x) => `${x.from}→${x.to}`).join(', ')} · igual: ${q.kept.join(', ')}\n`);
    if (s !== '40') expect(q.budget.lines.filter((l) => l.category === 'Perfiles').every((l) => l.itemId.startsWith(s))).toBe(true);
  }
  expect(Math.round(totals['40'])).toBe(Math.round(m.budget.total));
  expect(totals['20']).toBeLessThan(totals['30']);
  expect(totals['30']).toBeLessThan(totals['40']);
});

it('cubos de esquina y escuadras se cambian por los de la otra serie', () => {
  const p = newProjectFromTypology('mesa');
  const keys = (buildModel(p, cat).assembly.corners ?? []).map((c) => c.key);
  p.cornerModes = Object.fromEntries(keys.map((k) => [k, 'bloque' as const]));
  const m = buildModel(p, cat);
  const q = quoteInSeries(p, m.assembly, cat, [], '20')!;
  const ids = q.budget.lines.map((l) => l.itemId);
  expect(ids).toContain('union-triple-externa-2020');
  expect(ids).not.toContain('union-triple-externa-4040');
  expect(ids).toContain('tornillo-bloque-m6');
  expect(ids).not.toContain('tornillo-bloque-m8');
});
