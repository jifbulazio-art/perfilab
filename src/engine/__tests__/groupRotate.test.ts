import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { rotatePrims, piecesCenter } from '../../viewer/rotation';
import type { AccPrim } from '../accessories';

const cat = createDefaultCatalog();

it('agrupar: un clic elige todo el grupo; desagrupar lo deshace', async () => {
  const { useStore } = await import('../../state/store');
  useStore.getState().newProject('escritorio');
  const st = () => useStore.getState();
  st().groupKeys(['pata-F1', 'pata-F2', 'tabla']);
  expect(st().current().groups).toHaveLength(1);
  st().pickPiece('pata-F2');
  expect(st().selection).toEqual({ kind: 'member', key: 'pata-F2' });
  expect([...st().multi].sort()).toEqual(['pata-F1', 'pata-F2', 'tabla']);
  // un grupo nuevo con una pieza ya agrupada se la saca al anterior
  st().groupKeys(['tabla', 'pata-T1']);
  expect(st().current().groups!.map((g) => g.keys.length).sort()).toEqual([2, 2]);
  st().ungroupKeys(['pata-F1']);
  expect(st().current().groups).toHaveLength(1);
  st().pickPiece('pata-F1');
  expect(st().multi).toEqual([]);
});

it('girar suma ángulos, se normaliza y restablecer vuelve al origen', async () => {
  const { useStore, rotationOf } = await import('../../state/store');
  useStore.getState().newProject('escritorio');
  const st = () => useStore.getState();
  st().rotateKeys(['pata-F1', 'tabla'], 90, [100, 200]);
  st().rotateKeys(['tabla', 'pata-F1'], 135, [0, 0]);
  const r = rotationOf(st().current(), 'tabla')!;
  expect(r.angle).toBe(-135);
  expect(r.pivot).toEqual([100, 200]);
  st().rotateKeys(['pata-F1', 'tabla'], 135, [0, 0]);
  expect(st().current().rotations ?? []).toHaveLength(0);
  st().rotateKeys(['pata-F1'], 45, [0, 0]);
  st().resetRotation(['pata-F1']);
  expect(rotationOf(st().current(), 'pata-F1')).toBeUndefined();
});

it('los herrajes dentro de la zona girada giran con las piezas', () => {
  const p = newProjectFromTypology('escritorio');
  const m = buildModel(p, cat);
  const leg = m.assembly.members.find((x) => x.key === 'pata-F1')!;
  const pv = piecesCenter(['pata-F1'], m.assembly, cat);
  const inside: AccPrim = { id: 'a', kind: 'box', group: 'herrajes', center: [leg.start[0] + 5, leg.start[1], leg.start[2] + 100], size: [1, 1, 1] } as unknown as AccPrim;
  const far: AccPrim = { id: 'b', kind: 'box', group: 'herrajes', center: [5000, 5000, 100], size: [1, 1, 1] } as unknown as AccPrim;
  const out = rotatePrims([inside, far], [{ id: 'r', keys: ['pata-F1'], angle: 180, pivot: pv }], m.assembly, cat);
  const c = (out[0] as unknown as { center: number[] }).center;
  expect(c[0]).toBeCloseTo(2 * pv[0] - (leg.start[0] + 5), 6);
  expect(c[2]).toBeCloseTo(leg.start[2] + 100, 6);
  expect((out[1] as unknown as { center: number[] }).center).toEqual([5000, 5000, 100]);
});

it('Shift+clic suma y saca grupos enteros; copiar y pegar mantiene los grupos', async () => {
  const { useStore } = await import('../../state/store');
  const { duplicateSelection } = await import('../../ui/dupActions');
  useStore.getState().newProject('escritorio');
  const st = () => useStore.getState();
  st().groupKeys(['pata-F1', 'pata-F2']);
  st().groupKeys(['pata-T1', 'pata-T2', 'tabla']);
  st().pickPiece('pata-F1');
  st().toggleMulti('tabla');
  expect([...st().multi].sort()).toEqual(['pata-F1', 'pata-F2', 'pata-T1', 'pata-T2', 'tabla']);
  st().toggleMulti('pata-T2');
  expect([...st().multi].sort()).toEqual(['pata-F1', 'pata-F2']);
  // Ctrl+clic (single) sobre una pieza de un grupo ya elegido entero: queda sólo esa
  st().toggleMulti('pata-F2', true);
  expect(st().multi).toEqual([]);
  expect(st().selection?.key).toBe('pata-F2');
  st().pickPiece('pata-F1');
  st().toggleMulti('tabla');
  duplicateSelection(undefined, [...st().multi]);
  const gs = st().current().groups!;
  expect(gs.map((g) => g.keys.length).sort()).toEqual([2, 2, 3, 3]);
  expect(gs.filter((g) => g.keys.every((k) => k.startsWith('extra-') || k.startsWith('tabla-extra-')))).toHaveLength(2);
});

it('segundo clic sobre un grupo ya elegido elige sólo esa pieza', async () => {
  const { useStore } = await import('../../state/store');
  useStore.getState().newProject('escritorio');
  const st = () => useStore.getState();
  st().groupKeys(['pata-F1', 'pata-F2', 'tabla']);
  st().pickPiece('tabla');
  expect(st().multi).toHaveLength(3);
  st().pickPiece('pata-F2');
  expect(st().multi).toEqual([]);
  expect(st().selection).toEqual({ kind: 'member', key: 'pata-F2' });
});

it('manijas de piezas giradas: puntos y direcciones giran alrededor del eje', async () => {
  const { viewToW } = await import('../../viewer/rotation');
  const vw = viewToW({ id: 'r', keys: [], angle: 90, pivot: [100, 0] });
  const p = vw.pt([200, 0, 50]);
  expect([p.x, p.y, p.z].map((v) => Math.round(v))).toEqual([100, 50, -100]);
  const d = vw.dir([1, 0, 0]);
  expect([d.x, d.y, d.z].map((v) => Math.round(v) + 0)).toEqual([0, 0, -1]);
});

it('al ocultar perfiles se ocultan sus herrajes (escuadras, tornillos, patitas)', async () => {
  const { hideMemberPrims } = await import('../../viewer/rotation');
  const { buildAccessories } = await import('../accessories');
  const p = newProjectFromTypology('escritorio');
  const m = buildModel(p, cat);
  const all = buildAccessories(m.assembly, cat, '#000');
  const legs = m.assembly.members.filter((x) => x.key.startsWith('pata-')).map((x) => x.key);
  const hidden = new Set(m.assembly.members.map((x) => x.key));
  expect(hideMemberPrims(all, hidden, m.assembly, cat).filter((q) => !q.owner)).toHaveLength(0);
  const someLegs = hideMemberPrims(all, new Set(legs.slice(0, 1)), m.assembly, cat);
  expect(someLegs.length).toBeLessThan(all.length);
  expect(someLegs.length).toBeGreaterThan(0);
});
