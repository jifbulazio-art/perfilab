import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';

const cat = createDefaultCatalog();

// lo mismo que hacen las manijas de la tabla la primera vez que se tira de un borde
it('tabla limitada por perfiles → rectángulo propio en el mismo lugar, y se agranda', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, lower: { ...(p.params.lower as object), front: true, rear: true, sides: true } };
  p.extraPanels = [{ id: 'b', a: 'larguero-inf-F', thickness: 18, overhang: 0 }];
  const before = buildModel(p, cat).assembly.panels.find((x) => x.key === 'tabla-extra-b')!;
  expect(before).toBeTruthy();
  const [x0, y0, z] = before.min;
  const x1 = x0 + before.size[0];
  const y1 = y0 + before.size[1];
  p.extraPanels = [{ ...p.extraPanels[0], bounds: undefined, hint: undefined, side: undefined, mount: 'apoyada', z, outline: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }];
  const same = buildModel(p, cat).assembly.panels.find((x) => x.key === 'tabla-extra-b')!;
  for (let i = 0; i < 3; i++) {
    expect(same.min[i]).toBeCloseTo(before.min[i], 3);
    expect(same.size[i]).toBeCloseTo(before.size[i], 3);
  }
  p.extraPanels[0].outline = [[x0, y0], [x1 + 100, y0], [x1 + 100, y1], [x0, y1]];
  const big = buildModel(p, cat).assembly.panels.find((x) => x.key === 'tabla-extra-b')!;
  expect(big.size[0]).toBeCloseTo(before.size[0] + 100, 3);
});
