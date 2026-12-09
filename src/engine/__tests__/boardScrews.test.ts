import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { findBoardScrewCandidate } from '../freeScrews';

const cat = createDefaultCatalog();

it('tornillo desde arriba a través de la tabla: agujero + cajeado, cabeza al ras y largo según el espesor', () => {
  const p = newProjectFromTypology('escritorio');
  const m0 = buildModel(p, cat);
  const top = m0.assembly.panels.find((x) => !x.normal && x.look.core !== 'vidrio')!;
  const under = m0.assembly.members.filter((m) => {
    const pr = cat.profiles.find((q) => q.id === m.profileId)!;
    const t = m.axis === 'z' ? m.start[2] + m.length : m.start[2] + (m.widthAxis === 'z' ? pr.width : pr.height) / 2;
    return Math.abs(t - top.min[2]) < 1;
  });
  expect(under.length).toBeGreaterThan(0);
  const A = under[0];
  const hit: [number, number, number] = [A.start[0] + (A.axis === 'x' ? A.length / 2 : 0), A.start[1] + (A.axis === 'y' ? A.length / 2 : 0), top.min[2] + top.size[2]];
  const c = findBoardScrewCandidate(top, hit, [0, 0, 1], m0.assembly.members, cat);
  if ('error' in c) throw new Error(c.error);
  p.freeScrews = [{ id: 's1', ...c.def }];
  const m = buildModel(p, cat);
  const sc = m.assembly.screws.find((s) => s.jointKey === 'libre:s1')!;
  const pn = m.assembly.panels.find((x) => x.key === top.key)!;
  const T = pn.size[2];
  const tz = pn.min[2] + T;
  expect(pn.holes?.length).toBe(1);
  const h = pn.holes![0];
  expect(h.cb).toBeTruthy();
  // la cabeza queda apenas hundida: su cara de arriba bajo la superficie de la tabla
  expect(sc.from[2]).toBeCloseTo(tz - h.cb!.depth, 3);
  expect(sc.from[2] + sc.headHeight).toBeLessThanOrEqual(tz);
  expect(sc.from[2] + sc.headHeight).toBeGreaterThan(tz - 1);
  // atraviesa la tabla y entra en el perfil
  expect(sc.to[2]).toBeLessThan(pn.min[2]);
  expect(pn.works?.some((w) => /cajeado/.test(w))).toBe(true);
  // tabla más gruesa → tornillo más largo
  p.params = { ...p.params, topThickness: 30 };
  const m2 = buildModel(p, cat);
  const sc2 = m2.assembly.screws.find((s) => s.jointKey === 'libre:s1');
  if (sc2) expect(Math.abs(sc2.from[2] - sc2.to[2])).toBeGreaterThan(Math.abs(sc.from[2] - sc.to[2]));
});

it('tabla apoyada sobre la punta de una pata: se imanta al orificio axial y enrosca en la pata', () => {
  const p = newProjectFromTypology('escritorio');
  const m0 = buildModel(p, cat);
  const leg = m0.assembly.members.find((m) => m.axis === 'z')!;
  const zt = leg.start[2] + leg.length;
  p.extraPanels = [{ id: 'c', a: '', thickness: 18, overhang: 0, mount: 'apoyada', outline: [[leg.start[0] - 100, leg.start[1] - 100], [leg.start[0] + 100, leg.start[1] - 100], [leg.start[0] + 100, leg.start[1] + 100], [leg.start[0] - 100, leg.start[1] + 100]], z: zt }];
  const m1 = buildModel(p, cat);
  const pn = m1.assembly.panels.find((x) => x.key === 'tabla-extra-c')!;
  expect(pn.min[2]).toBeCloseTo(zt, 3);
  const c = findBoardScrewCandidate(pn, [leg.start[0] + 4, leg.start[1] - 3, zt + 18], [0, 0, 1], m1.assembly.members, cat);
  if ('error' in c) throw new Error(c.error);
  expect(c.snapped).toBe('orificio');
  expect(c.def.a).toBe(leg.key);
  expect(c.def.x).toBeCloseTo(leg.start[0], 3);
  p.freeScrews = [{ id: 's', ...c.def }];
  const m = buildModel(p, cat);
  const sc = m.assembly.screws.find((s) => s.jointKey === 'libre:s')!;
  expect(sc.to[2]).toBeLessThan(zt - 8);
  const L = m.assembly.members.find((x) => x.key === leg.key)!;
  expect(L.machining.some((k) => k.kind === 'roscado-extremo' && k.face === 'B' && /desde arriba/.test(k.note ?? ''))).toBe(true);
  expect(m.assembly.warnings.some((w) => w.code === 'tornillo-fuera-de-orificio')).toBe(false);
});
