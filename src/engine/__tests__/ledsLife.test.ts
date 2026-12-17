import { beforeEach, expect, it } from 'vitest';
import { useStore } from '../../state/store';
import { addLed, updateLeds } from '../../ui/ledActions';
import { buildModel } from '../model';
import { effLed, ledGeometry, rotateFace } from '../leds';
import type { ExtraMember, LedStrip } from '../../domain/types';

// Las tiras LED tienen que acompañar a la pieza en todo lo que se le hace.
const f = (id: string, start: [number, number, number], dir: 'x' | 'y' | 'z' = 'x', widthAxis: 'x' | 'y' | 'z' = 'y'): ExtraMember => ({ id, kind: 'fijo', a: '', b: '', dir, pos: 0, offset: 0, profileId: '4040-aluar-cncshop', orientation: 'canto', start, length: 600, widthAxis });
const L = (id: string, member: string, face: LedStrip['face'], from: number, to: number): LedStrip => ({ id, member, face, from, to, width: 5, color: { kind: 'temp', kelvin: 3000 }, brightness: 0.7, diffuser: false });
const st = () => useStore.getState();
const leds = () => st().current().leds ?? [];
const member = (k: string) => buildModel(st().current(), st().catalog).assembly.members.find((m) => m.key === k)!;

beforeEach(() => {
  st().newProject('personalizada');
  st().updateProject({ extraMembers: [f('a', [100, 20, 20]), f('b', [800, 500, 20])], leds: [L('l1', 'extra-a', '-y', 0, 200), L('l2', 'extra-a', '+z', 0, 600)] });
});

it('duplicar copia las tiras a la copia', () => {
  const [k] = st().duplicateMembers(['extra-a']);
  expect(leds().filter((l) => l.member === k).length).toBe(2);
});

it('espejar copia las tiras espejadas (la cara que mira al frente pasa a mirar atrás)', () => {
  const [k] = st().duplicateMembers(['extra-a'], 'y');
  const ml = leds().filter((l) => l.member === k);
  expect(ml.map((l) => l.face).sort()).toEqual(['+y', '+z']);
});

it('borrar la pieza borra sus tiras', () => {
  st().removeMember('extra-a');
  expect(leds().length).toBe(0);
});

it('una tira de punta a punta sigue a la pieza si se estira; una parcial queda igual', () => {
  const id = addLed(member('extra-b'), '-y', 0);
  const id2 = addLed(member('extra-b'), '+y', 0);
  updateLeds([id2], () => ({ from: 0, to: 300 }));
  st().updateExtraMember('b', { length: 900 });
  const m = member('extra-b');
  const all = leds().map((l) => effLed(l, m.length));
  expect(all.find((l) => l.id === id)!.to).toBe(900);
  expect(all.find((l) => l.id === id2)!.to).toBe(300);
});

it('girar la pieza gira sus tiras con ella (siguen dibujándose)', () => {
  expect(rotateFace('+z', 'x', 'z')).toBe('+x');
  const m = { ...member('extra-a'), axis: 'z' as const, widthAxis: 'y' as const };
  const p = st().catalog.profiles.find((x) => x.id === m.profileId)!;
  expect(ledGeometry({ ...L('x', m.key, '+z', 0, 200), face: rotateFace('+z', 'x', 'z') }, m, p)).not.toBeNull();
});
