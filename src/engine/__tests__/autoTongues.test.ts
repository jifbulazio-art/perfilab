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

it('calada: el borde que se despega pierde la lengüeta; a mano se prende (galce) o se apaga', () => {
  const p = base();
  const d = betweenPanelDef('larguero-inf-F', 'larguero-inf-T', 'calada', 1, 15, raw(p) as never, cat) as ExtraPanel;
  const P = d.plane!;
  // achicada: el borde u1 ya no toca el travesaño
  const plane = { ...P, u: [P.u[0], (P.u[0] + P.u[1]) / 2] as [number, number] };
  p.extraPanels = [{ ...d, id: 'x', plane }];
  expect(panel(p).inset!.strips.map((s) => s.edge).sort()).toEqual(['u0', 'v0', 'v1']);
  // galce en el borde libre, abajo de todo
  p.extraPanels = [{ ...d, id: 'x', plane: { ...plane, edges: { u1: { on: true, depth: 12, t: 6, at: 0 } } } }];
  const gp = panel(p);
  const g = gp.inset!.strips.find((s) => s.edge === 'u1')!;
  expect(g.size[0]).toBeCloseTo(12);
  expect(g.size[2]).toBeCloseTo(6);
  expect(g.min[2]).toBeCloseTo(gp.min[2]);
  // apagado a mano un borde que sí toca
  p.extraPanels = [{ ...d, id: 'x', plane: { ...plane, edges: { v0: { on: false } } } }];
  expect(panel(p).inset!.strips.map((s) => s.edge).sort()).toEqual(['u0', 'v1']);
});

it('calada: al ras / centrada / libre mueven la tabla, la lengüeta queda en la ranura', () => {
  const p = base();
  const d = betweenPanelDef('larguero-inf-F', 'larguero-inf-T', 'calada', 1, 30, raw(p) as never, cat) as ExtraPanel;
  const tongueZ = (x: ReturnType<typeof panel>) => x.inset!.strips[0].min[2];
  p.extraPanels = [{ ...d, id: 'x', insetAlign: 'centrada' }];
  const c = panel(p);
  p.extraPanels = [{ ...d, id: 'x', insetAlign: 'ras' }];
  const r = panel(p);
  const rail = buildModel(p, cat).assembly.members.find((m) => m.key === 'larguero-inf-F')!;
  expect(tongueZ(r)).toBeCloseTo(tongueZ(c));
  expect(r.min[2] + r.size[2]).toBeCloseTo(rail.start[2] + 20);
  p.extraPanels = [{ ...d, id: 'x', insetAlign: 'libre', insetDrop: 3 }];
  const l = panel(p);
  expect(tongueZ(l)).toBeCloseTo(tongueZ(c));
  expect(l.min[2] + l.size[2]).toBeCloseTo(rail.start[2] + 17);
  // 18 mm no llega al ras → aviso
  p.extraPanels = [{ ...d, id: 'x', thickness: 18, insetAlign: 'ras' }];
  expect(buildModel(p, cat).warnings.some((w) => w.code === 'calado-espesor-insuficiente')).toBe(true);
});

it('galce en borde libre (12 mm abajo) + vidrio de 6 apoyado encima: al ras, y sigue la altura del galce', () => {
  const p = base();
  const d = betweenPanelDef('larguero-inf-F', 'larguero-inf-T', 'calada', 1, 18, raw(p) as never, cat) as ExtraPanel;
  const P = d.plane!;
  const plane = { ...P, u: [P.u[0], 600] as [number, number], edges: { u1: { on: true } } };
  p.extraPanels = [
    { ...d, id: 'x', plane },
    { id: 'v', a: '', thickness: 6, overhang: 0, mount: 'apoyada', materialId: 'vidrio-templado', outline: [[600, 100], [700, 100], [700, 500], [600, 500]], z: 0, restOn: { panel: 'tabla-extra-x', edge: 'u1' } },
  ];
  const m = buildModel(p, cat).assembly.panels;
  const w = m.find((x) => x.key === 'tabla-extra-x')!;
  const g = w.inset!.strips.find((s) => s.edge === 'u1')!;
  expect(g.size[2]).toBeCloseTo(12);
  expect(g.min[2]).toBeCloseTo(w.min[2]);
  const v = m.find((x) => x.key === 'tabla-extra-v')!;
  expect(v.min[2] + v.size[2]).toBeCloseTo(w.min[2] + w.size[2]);
  // galce 2 mm más bajo → el vidrio baja 2 mm
  p.extraPanels[0] = { ...d, id: 'x', plane: { ...plane, edges: { u1: { on: true, t: 10 } } } };
  const v2 = buildModel(p, cat).assembly.panels.find((x) => x.key === 'tabla-extra-v')!;
  expect(v2.min[2]).toBeCloseTo(v.min[2] - 2);
});

it('calada estirada más allá del final del perfil: la lengüeta termina donde termina el perfil', () => {
  const p = base();
  p.params = { ...p.params, lower: { ...(p.params.lower as object), sides: false } };
  const d = betweenPanelDef('larguero-inf-F', 'larguero-inf-T', 'calada', 1, 15, raw(p) as never, cat) as ExtraPanel;
  const P = d.plane!;
  const plane = { ...P, u: [P.u[0], P.u[1] + 300] as [number, number] };
  p.extraPanels = [{ ...d, id: 'x', plane }];
  const pn = panel(p);
  const iu = P.normal === 'x' ? 1 : 0;
  const lF = raw(p).find((m) => m.key === 'larguero-inf-F')!;
  const endF = lF.start[iu] + lF.length;
  const sv = pn.inset!.strips.filter((s) => s.edge === 'v0' || s.edge === 'v1');
  expect(sv.length).toBe(2);
  for (const s of sv) expect(s.min[iu] + s.size[iu]).toBeLessThanOrEqual(endF + 0.6);
  expect(pn.inset!.strips.some((s) => s.edge === 'u1')).toBe(false);
  // la tabla sí sigue hasta donde se estiró
  expect(pn.min[iu] + pn.size[iu]).toBeGreaterThan(endF + 200);
});
