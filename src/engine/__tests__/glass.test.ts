import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { setPath } from '../../typologies/types';

const cat = createDefaultCatalog();

it('vidrio apoyado sobre topes encastrados en los agujeros de los tornillos', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = setPath(setPath(p.params, 'topMaterial', 'vidrio-templado'), 'topThickness', 8);
  const m = buildModel(p, cat);
  const pads = m.assembly.pads ?? [];
  // 4 esquinas (tornillos pata→larguero) + medio de los 2 largueros (sobre el travesaño intermedio)
  expect(pads.filter((x) => x.kind === 'acceso').length).toBeGreaterThanOrEqual(6);
  const top = m.assembly.panels[0];
  expect(top.min[2] + top.size[2]).toBeCloseTo(750, 6);
  expect(top.min[2]).toBeCloseTo(pads[0].top, 6);
  expect(m.budget.lines.some((l) => l.itemId === 'tope-goma-acceso-14')).toBe(true);
  expect(m.warnings.filter((w) => w.code.startsWith('vidrio'))).toHaveLength(0);
});

it('vidrio calado de 6 mm entra en la ranura 8 con burlete; 8 mm no', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = setPath(setPath(setPath(p.params, 'topMaterial', 'vidrio-templado'), 'topThickness', 6), 'topMount', 'calada');
  let m = buildModel(p, cat);
  expect(m.warnings.some((w) => w.code === 'vidrio-no-entra')).toBe(false);
  const t = m.assembly.panels[0];
  expect(t.inset!.rebateTop).toBeCloseTo(0, 6);
  expect(t.inset!.rebateBottom).toBeCloseTo(0, 6);
  expect(m.budget.lines.some((l) => l.itemId === 'burlete-ranura-8')).toBe(true);
  p.params = setPath(p.params, 'topThickness', 8);
  m = buildModel(p, cat);
  expect(m.warnings.some((w) => w.code === 'vidrio-no-entra')).toBe(true);
});

it('topes roscados en ranura y almohadillas', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = setPath(setPath(setPath(p.params, 'topMaterial', 'acrilico'), 'topThickness', 8), 'glassSupport', 'ranura');
  let m = buildModel(p, cat);
  expect((m.assembly.pads ?? []).filter((x) => x.kind === 'ranura').length).toBe(6);
  expect(m.budget.lines.some((l) => l.itemId === 'tuerca-martillo-m6')).toBe(true);
  p.params = setPath(p.params, 'glassSupport', 'adhesivo');
  m = buildModel(p, cat);
  expect(m.assembly.panels[0].min[2]).toBeCloseTo(750 - 8, 6);
});

it('tabla agregada calada (vidrio 6 mm) en un marco cerrado', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = setPath(setPath(p.params, 'topEnabled', false), 'crossIntermediate', 0);
  p.extraPanels = [{ id: 'g', a: 'larguero-sup-F', thickness: 6, overhang: 0, mount: 'calada', materialId: 'vidrio-templado' }];
  const m = buildModel(p, cat);
  const g = m.assembly.panels.find((x) => x.key === 'tabla-extra-g')!;
  expect(g.inset).toBeTruthy();
  expect(g.size[0]).toBeCloseTo(1500 - 80 - 1, 6);
  expect(g.inset!.rebateTop).toBeCloseTo(0, 6);
  expect(m.budget.lines.some((l) => l.itemId === 'burlete-ranura-8')).toBe(true);
  expect(m.warnings.some((w) => w.code === 'vidrio-no-entra')).toBe(false);
});
