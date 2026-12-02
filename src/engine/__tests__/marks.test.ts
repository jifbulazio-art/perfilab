import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
it('largueros delantero y trasero (espejados) comparten marca', () => {
  const m = buildModel(newProjectFromTypology('escritorio'), createDefaultCatalog());
  const rails = m.cutList.items.filter((i) => i.length === 1500);
  expect(rails).toHaveLength(1);
  expect(rails[0].qty).toBe(2);
  console.log(m.cutList.items.map((i) => `${i.mark} ${i.length} x${i.qty} ${i.memberIds.join(',')}`).join('\n'));
});
