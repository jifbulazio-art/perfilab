import { describe, expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { findBridgeCandidate } from '../extraMembers';
import { lieOnCandidate } from '../lieOn';
import type { Vec3 } from '../../domain/types';

const cat = createDefaultCatalog();
const spec = { method: 'tornillo-axial' as const, bracketType: 'ninguna' as const, bracketCount: 0 };

describe('perfil nuevo que baja: llega solo al piso', () => {
  const p = newProjectFromTypology('escritorio');
  const m = buildModel(p, cat);
  const fz = m.assembly.floorZ ?? 0;
  const rail = m.assembly.members.find((x) => x.axis === 'x' && x.start[2] > fz + 300)!;
  const pr = cat.profiles.find((x) => x.id === rail.profileId)!;
  const bottom = rail.start[2] - pr.height / 2;
  const hit: Vec3 = [rail.start[0] + rail.length / 2, rail.start[1], bottom];

  it('libre desde la cara de abajo de un larguero', () => {
    const c = findBridgeCandidate(rail.key, hit, [0, 0, -1], m.assembly.members, cat, spec, true, 40);
    expect('error' in c).toBe(false);
    if ('error' in c) return;
    expect(c.def.to).toBe('@piso');
    expect(c.geometry.member.start[2]).toBeCloseTo(fz, 0);
    expect(c.geometry.member.start[2] + c.geometry.member.length).toBeCloseTo(bottom, 0);
  });

  it('parado sobre la cara (dirección vertical) también', () => {
    const c = lieOnCandidate(rail, hit, [0, 0, -1], cat, 40, 'z', false, undefined, fz);
    expect('error' in c).toBe(false);
    if ('error' in c) return;
    expect(c.def.to).toBe('@piso');
    expect(c.member.start[2]).toBeCloseTo(fz, 0);
  });

  it('hacia arriba queda chiquito, como un cubo', () => {
    const top: Vec3 = [hit[0], hit[1], rail.start[2] + pr.height / 2];
    const c = findBridgeCandidate(rail.key, top, [0, 0, 1], m.assembly.members, cat, spec, true, 40);
    if ('error' in c) throw new Error(c.error);
    expect(c.def.to).toBeUndefined();
    expect(c.geometry.member.length).toBe(40);
  });

  it('una pieza suelta no atraviesa el piso', () => {
    const q = structuredClone(p);
    q.extraMembers = [{ id: 'z1', kind: 'fijo', a: '', b: '', dir: 'z', pos: 0, offset: 0, profileId: rail.profileId, orientation: 'canto', start: [0, 0, -100], length: 300, widthAxis: 'x' }];
    const mm = buildModel(q, cat).assembly.members.find((x) => x.key === 'extra-z1')!;
    expect(mm.start[2]).toBeCloseTo(0, 0); // apoya en el suelo
  });
});
