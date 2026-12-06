import { expect, it } from 'vitest';
import type { ExtraPanel } from '../../domain/types';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { betweenPanelDef } from '../extraMembers';

const cat = createDefaultCatalog();
function base() {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, lower: { ...(p.params.lower as object), front: true, rear: true, sides: true } };
  return p;
}
const raw = (p: ReturnType<typeof base>) => buildModel(p, cat).assembly.members;
const panel = (p: ReturnType<typeof base>) => buildModel(p, cat).assembly.panels.find((x) => x.key === 'tabla-extra-x')!;

it('acostada calada entre largueros: también se cala contra los travesaños que toca', () => {
  const p = base();
  const d = betweenPanelDef('larguero-inf-F', 'larguero-inf-T', 'calada', 1, 15, raw(p) as never, cat);
  expect('error' in d).toBe(false);
  p.extraPanels = [{ ...(d as ExtraPanel), id: 'x' }];
  const pn = panel(p);
  expect(pn.inset?.strips.length).toBe(4);
  p.extraPanels = [{ ...(d as ExtraPanel), id: 'x', tongueEdges: 'manual' }];
  expect(panel(p).inset?.strips.length).toBe(2);
});

it('parada entre patas estirada hasta los largueros: laterales siempre; arriba/abajo sólo con "todos"', () => {
  const p = base();
  const d = betweenPanelDef('pata-F1', 'pata-F2', 'calada', 1, 15, raw(p) as never, cat) as ExtraPanel;
  expect('error' in d).toBe(false);
  const plane = { ...d.plane!, v: [160, 685] as [number, number] };
  p.extraPanels = [{ ...d, id: 'x', plane }];
  expect(panel(p).inset?.strips.length).toBe(2);
  p.extraPanels = [{ ...d, id: 'x', plane, tongueEdges: 'todos' }];
  const pn = panel(p);
  expect(pn.inset?.strips.length).toBe(4);
  // la medida de corte suma las 4 lengüetas
  expect(pn.inset!.cutSize[1]).toBeGreaterThan(685 - 160 + 10);
});
