import { describe, expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { setPath } from '../../typologies/types';

const cat = createDefaultCatalog();
const desk = (over: Record<string, unknown>) => {
  const p = newProjectFromTypology('escritorio');
  for (const [k, v] of Object.entries(over)) p.params = setPath(p.params, k, v);
  return buildModel(p, cat);
};

describe('tabla calada en ranuras', () => {
  it('25 mm enrasada: patas más largas, 2 piezas, lengüeta y rebajes', () => {
    const m = desk({ topMount: 'calada' });
    const legs = m.assembly.members.filter((x) => x.role === 'pata');
    expect(legs[0].length).toBeCloseTo(750 - 40 - 10, 6); // la tabla ya no suma altura
    expect(m.assembly.panels).toHaveLength(2); // dividida por el travesaño intermedio
    const t = m.assembly.panels[0];
    expect(t.inset!.tongueThickness).toBeCloseTo(7.5, 6);
    expect(t.inset!.rebateBottom).toBeCloseTo(1.25, 6);
    expect(t.inset!.rebateTop).toBeCloseTo(16.25, 6);
    expect(t.size[0]).toBeCloseTo(689, 6);
    expect(t.inset!.cutSize[0]).toBeCloseTo(706, 6);
    expect(t.inset!.cutSize[1]).toBeCloseTo(636, 6);
    expect(m.warnings.some((w) => w.code === 'calado-incompatible')).toBe(false);
  });
  it('una sola pieza sin travesaño intermedio', () => {
    const m = desk({ topMount: 'calada', crossIntermediate: 0 });
    expect(m.assembly.panels).toHaveLength(1);
    expect(m.assembly.panels[0].size[0]).toBeCloseTo(1500 - 80 - 1, 6);
  });
  it('18 mm enrasada no alcanza la ranura → la lengüeta queda en la ranura y la tabla más abajo (aviso)', () => {
    const m = desk({ topMount: 'calada', topThickness: 18 });
    expect(m.warnings.some((w) => w.code === 'calado-no-llega-al-ras')).toBe(true);
    const pn = m.assembly.panels[0];
    const st = pn.inset!.strips[0];
    expect(st.min[2]).toBeGreaterThanOrEqual(pn.min[2] - 0.01);
    expect(st.min[2] + st.size[2]).toBeLessThanOrEqual(pn.min[2] + pn.size[2] + 0.01);
    const c = desk({ topMount: 'calada', topThickness: 18, insetAlign: 'centrada' });
    expect(c.warnings.some((w) => w.code === 'calado-incompatible')).toBe(false);
  });
});

describe('tabla calada según los travesaños reales', () => {
  it('al borrar el travesaño intermedio la tabla se une en una sola pieza', () => {
    const p = newProjectFromTypology('escritorio');
    p.params = setPath(p.params, 'topMount', 'calada');
    p.removed = ['travesano-sup-2'];
    const m = buildModel(p, cat);
    expect(m.assembly.panels).toHaveLength(1);
    expect(m.assembly.panels[0].size[0]).toBeCloseTo(1500 - 80 - 1, 6);
  });
  it('un perfil agregado entre largueros divide la tabla', () => {
    const p = newProjectFromTypology('escritorio');
    p.params = setPath(setPath(p.params, 'topMount', 'calada'), 'crossIntermediate', 0);
    p.extraMembers = [{ id: 'd1', a: 'larguero-sup-F', b: 'larguero-sup-T', dir: 'y', pos: 500, offset: 0, profileId: null, orientation: 'canto' }];
    const m = buildModel(p, cat);
    expect(m.assembly.panels).toHaveLength(2);
  });
});
