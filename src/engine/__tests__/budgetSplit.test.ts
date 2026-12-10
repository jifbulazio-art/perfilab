import { expect, it } from 'vitest';
import { buildModel } from '../model';
import { detectFurniture, pieceOf, piecesBounds, subProject } from '../budgetSplit';

it('dos mesas en el mismo archivo: presupuesto separado de cada una y detección automática', async () => {
  const { useStore } = await import('../../state/store');
  const { duplicateSelection } = await import('../../ui/dupActions');
  useStore.getState().newProject('escritorio');
  const st = () => useStore.getState();
  const m0 = buildModel(st().current(), st().catalog);
  const orig = [...new Set([...m0.assembly.members.map((m) => m.key), ...m0.assembly.panels.map((p) => pieceOf(p.key))])];
  duplicateSelection(undefined, orig);
  const p = st().current();
  // separar bien la copia (por si quedó pegada)
  const dx = 4000;
  st().updateExtras(
    Object.fromEntries(p.extraMembers!.map((e) => [e.id, { start: [e.start![0] + dx, e.start![1], e.start![2]] as [number, number, number] }])),
    Object.fromEntries(p.extraPanels!.map((e) => [e.id, { outline: e.outline!.map((q) => [q[0] + dx, q[1]] as [number, number]) }])),
  );
  const P = st().current();
  const whole = buildModel(P, st().catalog);
  const all = [...new Set([...whole.assembly.members.map((m) => m.key), ...whole.assembly.panels.map((x) => pieceOf(x.key))])];
  const copy = all.filter((k) => !orig.includes(k));
  expect(copy.length).toBe(orig.length);
  const a = buildModel(subProject(P, orig, whole.assembly), st().catalog);
  const b = buildModel(subProject(P, copy, whole.assembly), st().catalog);
  expect(a.assembly.members.length).toBe(m0.assembly.members.length);
  expect(b.assembly.members.length).toBe(m0.assembly.members.length);
  expect(a.assembly.panels.length).toBe(m0.assembly.panels.length);
  expect(b.assembly.panels.length).toBe(m0.assembly.panels.length);
  // el original solo cuesta lo mismo que la mesa sola
  expect(a.budget.total).toBeCloseTo(m0.budget.total, 0);
  expect(b.budget.total).toBeGreaterThan(m0.budget.total * 0.8);
  expect(b.budget.total).toBeLessThan(m0.budget.total * 1.2);
  expect(whole.budget.total).toBeGreaterThan(a.budget.total * 1.5);
  // sólo una parte del diseño base: sin la tabla
  const noTop = buildModel(subProject(P, orig.filter((k) => !k.startsWith('tabla')), whole.assembly), st().catalog);
  expect(noTop.assembly.panels.length).toBe(0);
  // detección automática: dos muebles, el original a la izquierda
  const comps = detectFurniture(whole.assembly, st().catalog);
  expect(comps.length).toBe(2);
  expect(new Set(comps[0])).toEqual(new Set(orig));
  expect(new Set(comps[1])).toEqual(new Set(copy));
  const bb = piecesBounds(whole.assembly, st().catalog, copy)!;
  expect(bb.center[0]).toBeGreaterThan(dx);
});
