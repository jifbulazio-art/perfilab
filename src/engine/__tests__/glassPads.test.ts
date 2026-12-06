import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { freezeProject } from '../freeze';

const cat = createDefaultCatalog();

function setup(glass?: object) {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, lower: { ...(p.params.lower as object), front: true, rear: true, sides: true } };
  p.extraPanels = [{ id: 'b', a: 'larguero-inf-F', thickness: 6, overhang: 0, mount: 'apoyada', materialId: 'vidrio-templado', ...(glass ? { glass } : {}) }];
  return p;
}

it('tabla agregada de vidrio apoyada: apoyos visibles sobre los perfiles, a la altura del vidrio', () => {
  const m = buildModel(setup(), cat);
  const pn = m.assembly.panels.find((x) => x.key === 'tabla-extra-b')!;
  const pads = (m.assembly.pads ?? []).filter((p) => p.panel === 'tabla-extra-b');
  expect(pads.length).toBeGreaterThanOrEqual(4);
  for (const p of pads) {
    expect(p.top).toBeCloseTo(pn.min[2], 3);
    expect(p.top - p.base[2]).toBeCloseTo(2, 3);
  }
  expect(m.assembly.hardware.some((h) => h.itemId === 'almohadilla-vidrio' && h.qty === pads.length)).toBe(true);
  const mid = buildModel(setup({ support: 'ranura', mid: true }), cat);
  const pads2 = (mid.assembly.pads ?? []).filter((p) => p.panel === 'tabla-extra-b');
  expect(pads2.length).toBeGreaterThan(pads.length);
  expect(pads2[0].top - pads2[0].base[2]).toBeCloseTo(5, 3);
});

it('Comenzar con tapa de vidrio apoyada: la tapa queda a la misma altura y conserva sus apoyos', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, topMaterial: 'vidrio-templado', topThickness: 8 };
  const before = buildModel(p, cat).assembly.panels[0];
  const fr = freezeProject(p, cat);
  const q = { ...p, ...fr.patch };
  const m = buildModel(q, cat);
  const top = m.assembly.panels.find((x) => x.key.startsWith('tabla-extra-'))!;
  expect(top.min[2]).toBeCloseTo(before.min[2], 2);
  expect((m.assembly.pads ?? []).filter((x) => x.panel).length).toBeGreaterThanOrEqual(4);
});
