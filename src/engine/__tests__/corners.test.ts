import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import type { CornerMode } from '../../domain/types';

const cat = createDefaultCatalog();
const out = (globalThis as any).process.stdout;

it('mesa: encuentra las 4 esquinas de arriba (pata + larguero + travesaño)', () => {
  const p = newProjectFromTypology('mesa');
  const m = buildModel(p, cat);
  const cs = m.assembly.corners ?? [];
  out.write(`\nesquinas ${cs.length}: ${JSON.stringify(cs.map((c) => [c.members.map((k) => m.assembly.members.find((x) => x.key === k)?.id), c.center, c.dirs]))}\n`);
  expect(cs.length).toBe(4);
  expect(cs.every((c) => c.blockItem === 'union-triple-externa-4040' && c.tripleItem === 'conector-triple-4040')).toBe(true);
});

const withAll = (mode: CornerMode) => {
  const p = newProjectFromTypology('mesa');
  const keys = (buildModel(p, cat).assembly.corners ?? []).map((c) => c.key);
  p.cornerModes = Object.fromEntries(keys.map((k) => [k, mode]));
  return { before: buildModel(newProjectFromTypology('mesa'), cat), after: buildModel(p, cat) };
};

it('bloque: los perfiles terminan contra el cubo, sin uniones ni escuadras entre ellos, con roscado y tornillos', () => {
  const { before, after } = withAll('bloque');
  const a = after.assembly;
  expect(a.corners!.every((c) => c.mode === 'bloque')).toBe(true);
  for (const c of a.corners!) {
    const trio = new Set(c.members);
    expect(a.joints.some((j) => trio.has(j.a) && trio.has(j.b))).toBe(false);
    expect(a.brackets.some((b) => trio.has(b.a) && trio.has(b.b))).toBe(false);
    for (const k of c.members) {
      const m = a.members.find((x) => x.key === k)!;
      const i = m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2;
      const near = c.dirs[i] > 0 ? m.start[i] : m.start[i] + m.length;
      expect(Math.abs(near - c.center[i])).toBeCloseTo(20, 3);
      expect(m.machining.some((h) => h.kind === 'roscado-extremo' && h.note.includes('bloque'))).toBe(true);
    }
  }
  // el larguero, que pasaba por encima de las patas, pierde 40 mm en cada punta (el ancho de la pata, que ahora ocupa el cubo); el mueble mide lo mismo
  const rail = (asm: typeof a) => asm.members.find((m) => m.role === 'larguero-superior')!;
  expect(rail(before.assembly).length - rail(a).length).toBeCloseTo(80, 3);
  expect(a.bbox).toEqual(before.assembly.bbox);
  const hw = (id: string) => a.hardware.filter((h) => h.itemId === id).reduce((s, h) => s + h.qty, 0);
  expect(hw('union-triple-externa-4040')).toBe(4);
  expect(hw('tornillo-bloque-m8')).toBe(12);
  out.write(`bloque avisos: ${JSON.stringify(after.warnings.filter((w) => w.severity === 'error').map((w) => w.message))}\n`);
  expect(after.warnings.filter((w) => w.severity === 'error')).toEqual([]);
});

it('escuadra triple: el parado llega arriba y los acostados contra él, sin tornillos entre ellos, 1 escuadra + 6 prisioneros por esquina, sin roscar puntas', () => {
  const { after } = withAll('triple');
  const a = after.assembly;
  for (const c of a.corners!) {
    const trio = new Set(c.members);
    expect(a.joints.some((j) => trio.has(j.a) && trio.has(j.b))).toBe(false);
    for (const k of c.members) {
      const m = a.members.find((x) => x.key === k)!;
      const i = m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2;
      const near = c.dirs[i] > 0 ? m.start[i] : m.start[i] + m.length;
      // el parado sube hasta la cara de afuera menos la tapa (4 mm); los acostados terminan contra el parado
      expect((near - c.center[i]) * c.dirs[i]).toBeCloseTo(k === c.members[0] ? -16 : 20, 3);
      expect(m.machining.some((h) => h.kind === 'roscado-extremo' && h.note.includes('bloque'))).toBe(false);
    }
  }
  const hw = (id: string) => a.hardware.filter((h) => h.itemId === id).reduce((s, h) => s + h.qty, 0);
  expect(hw('conector-triple-4040')).toBe(4);
  expect(hw('prisionero-escuadra-triple')).toBe(24);
  out.write(`triple avisos: ${JSON.stringify(after.warnings.filter((w) => w.severity === 'error').map((w) => w.message))}\n`);
  expect(after.warnings.filter((w) => w.severity === 'error')).toEqual([]);
});

it('piezas sueltas: esquina de una pata y dos travesaños apoyados; con bloque se acortan y quedan fijas, sin errores', () => {
  const p = newProjectFromTypology('personalizada');
  const f = (id: string, dir: 'x' | 'y' | 'z', start: [number, number, number], length: number, widthAxis: 'x' | 'y' | 'z') => ({ id, kind: 'fijo' as const, a: '', b: '', dir, pos: 0, offset: 0, profileId: '4040-aluar-cncshop', orientation: 'canto' as const, start, length, widthAxis });
  p.extraMembers = [f('leg', 'z', [20, 20, 0], 700, 'x'), f('rx', 'x', [40, 20, 680], 500, 'y'), f('ry', 'y', [20, 40, 680], 400, 'x')];
  const m0 = buildModel(p, cat);
  const cs = m0.assembly.corners ?? [];
  expect(cs.length).toBe(1);
  p.cornerModes = { [cs[0].key]: 'bloque' };
  const m1 = buildModel(p, cat);
  const len = (k: string) => m1.assembly.members.find((x) => x.key === k)!.length;
  expect(len('extra-leg')).toBeCloseTo(660, 3); // 700 − 40: la punta de arriba la ocupa el cubo (660..700)
  expect(len('extra-rx')).toBeCloseTo(500, 3);
  expect(m1.warnings.filter((w) => w.severity === 'error')).toEqual([]);
  expect(m1.assembly.hardware.some((h) => h.itemId === 'union-triple-externa-4040')).toBe(true);
});

it('Comenzar (piezas sueltas) y duplicar conservan la unión de la esquina', async () => {
  const { useStore } = await import('../../state/store');
  const st = useStore.getState();
  st.newProject('mesa');
  const keys = (buildModel(st.current(), cat).assembly.corners ?? []).map((c) => c.key);
  st.setCornerMode(keys, 'bloque');
  const before = buildModel(useStore.getState().current(), cat);
  useStore.getState().freeze();
  const after = buildModel(useStore.getState().current(), cat);
  const blocks = (m: typeof after) => m.assembly.hardware.filter((h) => h.itemId === 'union-triple-externa-4040').reduce((s, h) => s + h.qty, 0);
  expect(blocks(before)).toBe(4);
  expect(blocks(after)).toBe(4);
  expect(after.assembly.members.map((m) => Math.round(m.length)).sort()).toEqual(before.assembly.members.map((m) => Math.round(m.length)).sort());
  // duplicar una esquina entera (sus 3 piezas) copia también su unión
  const c = after.assembly.corners!.find((x) => x.mode === 'bloque')!;
  useStore.getState().duplicateMembers([...c.members]);
  const dup = buildModel(useStore.getState().current(), cat);
  expect(Object.keys(useStore.getState().current().cornerModes ?? {}).length).toBe(5);
  void dup;
});
