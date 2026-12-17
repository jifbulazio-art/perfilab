import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import type { ExtraMember } from '../../domain/types';

const cat = createDefaultCatalog();
const f = (id: string, dir: 'x' | 'y' | 'z', start: [number, number, number], length: number, widthAxis: 'x' | 'y' | 'z'): ExtraMember => ({ id, kind: 'fijo', a: '', b: '', dir, pos: 0, offset: 0, profileId: '4040-aluar-cncshop', orientation: 'canto', start, length, widthAxis });

it('cruz al pie de un poste: los brazos metidos se cortan a tope, se unen y llevan escuadras sin cruzar tornillos', () => {
  const p = newProjectFromTypology('personalizada');
  p.extraMembers = [
    f('post', 'z', [500, 500, 0], 700, 'x'),
    f('ax1', 'x', [500, 500, 20], 170, 'y'), // metido hasta el eje del poste
    f('ax2', 'x', [330, 500, 20], 170, 'y'),
    f('ay1', 'y', [500, 520, 20], 150, 'x'),
    f('ay2', 'y', [500, 330, 20], 150, 'x'),
  ];
  const m = buildModel(p, cat);
  const ax1 = m.assembly.members.find((x) => x.key === 'extra-ax1')!;
  expect(ax1.start[0]).toBeCloseTo(520, 3);
  expect(ax1.length).toBeCloseTo(150, 3);
  const js = m.assembly.joints;
  expect(js.length).toBe(4);
  expect(js.filter((j) => j.spec.method === 'tornillo-axial').length).toBe(1);
  expect(m.assembly.brackets.filter((b) => b.used).length).toBeGreaterThanOrEqual(4);
  expect(m.warnings.filter((w) => w.severity === 'error')).toEqual([]);
});
