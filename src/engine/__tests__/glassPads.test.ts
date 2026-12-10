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

it('vidrio apoyado sobre una tabla de madera (no sobre perfiles): lleva almohadillas sobre la tabla', () => {
  const p = newProjectFromTypology('escritorio');
  const sq: [number, number][] = [[300, 200], [900, 200], [900, 500], [300, 500]];
  const g: [number, number][] = [[400, 250], [800, 250], [800, 450], [400, 450]];
  for (const restOn of [undefined, { panel: 'tabla-extra-w' }]) {
    p.extraPanels = [
      { id: 'w', a: '', thickness: 18, overhang: 0, mount: 'apoyada', outline: sq, z: 1200 },
      { id: 'g', a: '', thickness: 6, overhang: 0, mount: 'apoyada', outline: g, z: 1218, materialId: 'vidrio-templado', ...(restOn ? { restOn } : {}) },
    ];
    const m = buildModel(p, cat);
    const gl = m.assembly.panels.find((x) => x.key === 'tabla-extra-g')!;
    expect(gl.min[2]).toBeCloseTo(1220, 3);
    const pads = (m.assembly.pads ?? []).filter((x) => x.panel === 'tabla-extra-g');
    expect(pads.length).toBe(4);
    for (const pd of pads) {
      expect(pd.base[2]).toBeCloseTo(1218, 3);
      expect(pd.top).toBeCloseTo(1220, 3);
    }
  }
  // tabla redonda debajo: los apoyos quedan dentro del círculo
  p.extraPanels = [
    { id: 'w', a: '', thickness: 18, overhang: 0, mount: 'apoyada', outline: [[300, 0], [900, 0], [900, 600], [300, 600]], z: 1200, shape: 'circulo' },
    { id: 'g', a: '', thickness: 6, overhang: 0, mount: 'apoyada', outline: [[300, 0], [900, 0], [900, 600], [300, 600]], z: 1218, materialId: 'vidrio-templado', shape: 'circulo' },
  ];
  const m = buildModel(p, cat);
  const pads = (m.assembly.pads ?? []).filter((x) => x.panel === 'tabla-extra-g');
  expect(pads.length).toBe(4);
  for (const pd of pads) expect(Math.hypot(pd.base[0] - 600, pd.base[1] - 300)).toBeLessThan(295);
});

it('vidrio sobre una madera que sobresale unos mm de los perfiles: apoyos sólo en la madera; destildando la madera, van a los perfiles', () => {
  const p = newProjectFromTypology('escritorio');
  const m0 = buildModel(p, cat);
  const top = m0.assembly.panels[0];
  const zt = top.min[2]; // cara de arriba de los perfiles que llevan la tapa
  const box: [number, number][] = [[100, 100], [1400, 100], [1400, 600], [100, 600]];
  const wood = { id: 'w', a: '', thickness: 18, overhang: 0, mount: 'apoyada' as const, outline: [[-20, -20], [1520, -20], [1520, 720], [-20, 720]] as [number, number][], z: zt - 14 };
  const glass = { id: 'g', a: '', thickness: 6, overhang: 0, mount: 'apoyada' as const, outline: box, z: zt + 4, materialId: 'vidrio-templado' };
  p.removed = [...(p.removed ?? []), 'tabla'];
  p.extraPanels = [wood, glass];
  const m = buildModel(p, cat);
  const pads = (m.assembly.pads ?? []).filter((x) => x.panel === 'tabla-extra-g');
  expect(pads.length).toBeGreaterThan(0);
  for (const pd of pads) expect(pd.base[2]).toBeCloseTo(zt + 4, 3);
  expect(m.assembly.panels.find((x) => x.key === 'tabla-extra-g')!.min[2]).toBeCloseTo(zt + 6, 3);
  const pn = m.assembly.panels.find((x) => x.key === 'tabla-extra-g')!;
  expect(pn.supports?.some((s) => s.why === 'bajo')).toBe(true);
  p.extraPanels = [wood, { ...glass, glass: { exclude: ['tabla-extra-w'] } }];
  const m2 = buildModel(p, cat);
  const pads2 = (m2.assembly.pads ?? []).filter((x) => x.panel === 'tabla-extra-g');
  expect(pads2.length).toBeGreaterThan(0);
  for (const pd of pads2) expect(pd.base[2]).toBeCloseTo(zt, 3);
});

it('vidrio sin apoyos: apoya directo, sin topes', () => {
  const p = newProjectFromTypology('escritorio');
  p.extraPanels = [
    { id: 'w', a: '', thickness: 18, overhang: 0, mount: 'apoyada', outline: [[300, 200], [900, 200], [900, 500], [300, 500]], z: 1200 },
    { id: 'g', a: '', thickness: 6, overhang: 0, mount: 'apoyada', outline: [[400, 250], [800, 250], [800, 450], [400, 450]], z: 1218, materialId: 'vidrio-templado', glass: { support: 'ninguno' } },
  ];
  const m = buildModel(p, cat);
  expect(m.assembly.panels.find((x) => x.key === 'tabla-extra-g')!.min[2]).toBeCloseTo(1218, 3);
  expect((m.assembly.pads ?? []).filter((x) => x.panel === 'tabla-extra-g').length).toBe(0);
});
