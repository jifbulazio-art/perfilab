import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';

const cat = createDefaultCatalog();

it('acortar una pieza base no mueve el resto del mueble', () => {
  const p = newProjectFromTypology('escritorio');
  const before = buildModel(p, cat).assembly;
  const rail = before.members.find((m) => m.axis === 'x' && m.length > 800)!;
  p.memberTrim = { [rail.key]: [0, -200] };
  const after = buildModel(p, cat).assembly;
  const r2 = after.members.find((m) => m.key === rail.key)!;
  expect(r2.length).toBeCloseTo(rail.length - 200);
  expect(r2.start).toEqual(rail.start);
  for (const m of before.members) {
    if (m.key === rail.key) continue;
    const o = after.members.find((x) => x.key === m.key)!;
    expect([o.start, o.length], m.key).toEqual([m.start, m.length]);
  }
  // la unión del extremo acortado se quita y el extremo queda libre
  expect(after.joints.length).toBeLessThan(before.joints.length);
  expect(r2.ends[1].kind).toBe('libre');
  expect(after.bbox).toEqual(before.bbox);
});

it('un perfil agregado marcado como pata llega al piso y sigue a la altura', () => {
  const p = newProjectFromTypology('escritorio');
  p.extraMembers = [{ id: 'q', a: 'larguero-sup-F', b: '', dir: 'z', pos: 750, offset: 0, profileId: null, orientation: 'canto', kind: 'libre', sign: -1, length: 300, to: '@piso' }];
  for (const h of [750, 900]) {
    p.params = { ...p.params, height: h };
    const asm = buildModel(p, cat).assembly;
    const leg = asm.members.find((m) => m.key === 'pata-F1')!;
    const q = asm.members.find((m) => m.key === 'extra-q')!;
    expect(q.start[2]).toBeCloseTo(leg.start[2]);
    expect(q.ends[0].kind).toBe(leg.ends[0].kind);
  }
});
