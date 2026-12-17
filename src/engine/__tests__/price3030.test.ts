import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { buildCutList } from '../cutlist';
import { buildBudget } from '../bom';

it('mesa en 3030: perfil, escuadras y cubos de esquina tienen precio (estimado)', () => {
  const cat = createDefaultCatalog();
  const p = newProjectFromTypology('mesa');
  const P = '3030-generico';
  (p as any).params.profiles = { legs: P, rails: P, cross: P, lower: P };
  const keys = (buildModel(p, cat).assembly.corners ?? []).map((c) => c.key);
  p.cornerModes = Object.fromEntries(keys.map((k) => [k, 'bloque' as const]));
  const m = buildModel(p, cat);
  const b = buildBudget(p, m.assembly, buildCutList(m.assembly, cat), cat, []);
  const rows = b.lines.filter((l) => l.itemId.includes('3030'));
  (globalThis as any).process.stdout.write('\n' + rows.map((l) => `${l.itemId} ${l.qty} ${l.unitPrice} ${l.status}`).join('\n') + '\n');
  expect(rows.some((l) => l.itemId === '3030-generico')).toBe(true);
  expect(rows.every((l) => l.unitPrice !== null && l.status === 'estimado')).toBe(true);
});
