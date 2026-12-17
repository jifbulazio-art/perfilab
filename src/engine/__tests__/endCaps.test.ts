import { beforeEach, expect, it } from 'vitest';
import { useStore } from '../../state/store';
import { buildModel } from '../model';
import { buildAccessories } from '../accessories';
import type { ExtraMember } from '../../domain/types';

// Tapas en los extremos libres: se ponen y se sacan pieza por pieza y viajan con la pieza.
const f = (id: string, start: [number, number, number], dir: 'x' | 'y' | 'z' = 'x', widthAxis: 'x' | 'y' | 'z' = 'y'): ExtraMember => ({ id, kind: 'fijo', a: '', b: '', dir, pos: 0, offset: 0, profileId: '3030-generico', orientation: 'canto', start, length: 600, widthAxis });
const st = () => useStore.getState();
const model = () => buildModel(st().current(), st().catalog);
const caps = () => model().assembly.hardware.filter((h) => h.itemId === 'tapa-3030').reduce((s, h) => s + h.qty, 0);

beforeEach(() => {
  st().newProject('personalizada');
  st().updateProject({ extraMembers: [f('a', [100, 20, 20]), f('far', [100, 900, 900], 'y', 'x')], endCaps: { 'extra-a:1': true } });
});

it('una tapa en el extremo B: aparece en 3D y en la lista; se saca y queda a la vista', () => {
  expect(caps()).toBe(1);
  const m = model();
  expect(buildAccessories(m.assembly, st().catalog).filter((a) => a.kind === 'cap').length).toBe(1);
  st().updateProject({ endCaps: { 'extra-a:1': false } });
  expect(caps()).toBe(0);
});

it('duplicar copia la tapa; espejar en el eje de la pieza la pasa al otro extremo', () => {
  const [k] = st().duplicateMembers(['extra-a']);
  expect(st().current().endCaps?.[`${k}:1`]).toBe(true);
  expect(caps()).toBe(2);
  const [k2] = st().duplicateMembers(['extra-a'], 'x');
  expect(st().current().endCaps?.[`${k2}:0`]).toBe(true);
  expect(st().current().endCaps?.[`${k2}:1`]).toBe(false);
});
