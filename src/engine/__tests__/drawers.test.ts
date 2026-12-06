import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { findDrawerOpening } from '../drawers';

const cat = createDefaultCatalog();

it('cajón automático en el hueco de abajo de un escritorio con estante', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, lower: { ...(p.params.lower as object), front: true, rear: true, sides: true } };
  p.extraPanels = [{ id: 's', a: 'larguero-inf-F', thickness: 18, overhang: 0, mount: 'apoyada' }];
  const m = buildModel(p, cat);
  const shelf = m.assembly.panels.find((x) => x.key === 'tabla-extra-s')!;
  const top = shelf.min[2] + shelf.size[2];
  const o = findDrawerOpening([400, 350, top], m.assembly.members, m.assembly.panels, cat);
  expect('error' in o).toBe(false);
  if ('error' in o) return;
  expect(o.front).toBe('y-');
  expect(o.min[2]).toBeCloseTo(top, 1);
  p.drawers = [{ ...o, id: 'c1' }];
  const m2 = buildModel(p, cat);
  const parts = m2.assembly.panels.filter((x) => x.key.startsWith('cajon-c1-'));
  expect(parts.map((x) => x.key.split('-').slice(2).join('-')).sort()).toEqual(['contrafrente', 'costado-1', 'costado-2', 'fondo', 'frente', 'trasera']);
  expect(parts.every((x) => x.group === 'Cajón 1')).toBe(true);
  expect(m2.assembly.slides?.length).toBe(2);
  expect(m2.assembly.hardware.some((h) => h.itemId === 'riel-telescopico-45')).toBe(true);
  const lines = m2.budget.lines.filter((l) => l.description.startsWith('Cajón 1'));
  expect(lines.length).toBe(6);
  // ninguna pieza del cajón se sale del hueco (salvo el frente superpuesto)
  for (const pn of parts) for (let i = 0; i < 3; i++) {
    expect(pn.min[i]).toBeGreaterThanOrEqual(o.min[i] - 0.01);
    expect(pn.min[i] + pn.size[i]).toBeLessThanOrEqual(o.max[i] + 0.01);
  }
});
