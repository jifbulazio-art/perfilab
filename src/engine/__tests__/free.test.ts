import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { buildAssembly } from '../assembly';
import { findBridgeCandidate, findPanelPostCandidate } from '../extraMembers';

const cat = createDefaultCatalog();
const spec = { method: 'tornillo-axial' as const, bracketType: 'interna' as const, bracketCount: 1 };

it('perfil libre desde la cara exterior de una pata (escritorio en L)', () => {
  const p = newProjectFromTypology('escritorio');
  const asm = buildAssembly(p, cat);
  const leg = asm.members.find((m) => m.key === 'pata-F2')!;
  // cara frontal (-y) de la pata delantera derecha, a media altura
  const c = findBridgeCandidate('pata-F2', [leg.start[0], leg.start[1] - 20, 300], [0, -1, 0], asm.members, cat, spec);
  expect('error' in c).toBe(false);
  if ('error' in c) return;
  expect(c.def.kind).toBe('libre');
  expect(c.def.sign).toBe(-1);
  p.extraMembers = [{ ...c.def, id: 'L1', length: 600 }];
  const m = buildModel(p, cat);
  const ex = m.assembly.members.find((x) => x.key === 'extra-L1')!;
  expect(ex.axis).toBe('y');
  expect(ex.length).toBe(600);
  expect(ex.start[1] + ex.length).toBeCloseTo(leg.start[1] - 20, 6); // a tope con la cara de la pata
  expect(m.assembly.joints.filter((j) => j.b === 'extra-L1')).toHaveLength(1);
  expect(m.assembly.screws.some((s) => s.jointKey === 'j-extra-L1-a')).toBe(true);
  expect(m.cutList.totalMeters).toBeCloseTo(7.56 + 0.6, 6);
});

it('shift fuerza libre aunque haya un perfil enfrente', () => {
  const p = newProjectFromTypology('escritorio');
  const asm = buildAssembly(p, cat);
  const c = findBridgeCandidate('larguero-sup-F', [503, 40, 715], [0, 1, 0], asm.members, cat, spec, true, 250);
  expect('error' in c).toBe(false);
  if ('error' in c) return;
  expect(c.def.kind).toBe('libre');
  expect(c.geometry.length).toBe(250);
});

it('postes sobre la tabla + estante agregado + postes sobre el estante', () => {
  const p = newProjectFromTypology('escritorio');
  const asm = buildAssembly(p, cat);
  const top = asm.panels[0];
  const z = top.min[2] + top.size[2];
  const c = findPanelPostCandidate(top, [12, 688, z], [0, 0, 1], asm.members, cat, asm.members[0].profileId, 300);
  expect('error' in c).toBe(false);
  if ('error' in c) return;
  expect(c.def.pos).toBeCloseTo(20, 6); // imán al borde
  expect(c.def.offset).toBeCloseTo(680, 6);
  const post = (id: string, x: number) => ({ ...c.def, id, pos: x });
  p.extraMembers = [post('p1', 20), post('p2', 1480)];
  // larguero entre los dos postes, arriba
  let m = buildModel(p, cat);
  const p1 = m.assembly.members.find((x) => x.key === 'extra-p1')!;
  expect(p1.start[2]).toBeCloseTo(z, 6);
  expect(p1.machining.some((h) => h.kind === 'roscado-extremo')).toBe(true);
  p.extraMembers.push({ id: 'r1', a: 'extra-p1', b: 'extra-p2', dir: 'x', pos: 280, offset: 0, profileId: null, orientation: 'canto' });
  p.extraPanels = [{ id: 's1', a: 'extra-r1', thickness: 18, overhang: 0 }];
  m = buildModel(p, cat);
  const r1 = m.assembly.members.find((x) => x.key === 'extra-r1')!;
  expect(r1.length).toBeCloseTo(1420, 6);
  const shelf = m.assembly.panels.find((x) => x.key === 'tabla-extra-s1')!;
  expect(shelf).toBeTruthy();
  expect(shelf.size[0]).toBeCloseTo(1420, 6);
  expect(shelf.min[2]).toBeCloseTo(r1.start[2] + 20, 6);
  // poste parado sobre el estante agregado
  p.extraMembers.push({ ...c.def, id: 'q1', a: 'tabla-extra-s1', pos: 30, offset: 20, length: 150 });
  m = buildModel(p, cat);
  const q1 = m.assembly.members.find((x) => x.key === 'extra-q1')!;
  expect(q1.start[2]).toBeCloseTo(shelf.min[2] + 18, 6);
  expect(m.warnings.filter((w) => w.code.includes('invalid'))).toHaveLength(0);
});

it('una pata agregada bajo el larguero toma el nivelador; tapas a gusto', () => {
  const p = newProjectFromTypology('escritorio');
  const asm = buildAssembly(p, cat);
  const leg = asm.members.find((m) => m.key === 'pata-F1')!;
  const rail = asm.members.find((m) => m.key === 'larguero-sup-F')!;
  p.extraMembers = [{ id: 'k', a: rail.key, b: '', dir: 'z', pos: 750, offset: 0, profileId: null, orientation: 'canto', kind: 'libre', sign: -1, length: leg.length }];
  p.endCaps = { 'extra-k:1': true };
  const m = buildModel(p, cat);
  const k = m.assembly.members.find((x) => x.key === 'extra-k')!;
  expect(k.start[2]).toBeCloseTo(leg.start[2], 6);
  expect(k.ends[0].kind).toBe(leg.ends[0].kind);
  expect(m.assembly.hardware.filter((h) => /nivel/i.test(h.itemId)).reduce((a, h) => a + h.qty, 0)).toBe(5);
});

it('perfil que cierra el extremo cortado de otro (esquina)', () => {
  const p = newProjectFromTypology('escritorio');
  let asm = buildAssembly(p, cat);
  const leg = asm.members.find((m) => m.key === 'pata-F2')!;
  // corto que sale hacia adelante desde la pata
  p.extraMembers = [{ id: 's', a: 'pata-F2', b: '', dir: 'y', pos: 300, offset: 0, profileId: null, orientation: 'canto', kind: 'libre', sign: -1, length: 500 }];
  asm = buildAssembly(p, cat);
  const S = asm.members.find((m) => m.key === 'extra-s')!;
  // apuntando a la parte derecha (+x) de la cara cortada delantera (-y)
  const c = findBridgeCandidate('extra-s', [S.start[0] + 15, S.start[1], S.start[2]], [0, -1, 0], asm.members, cat, spec, false, 800);
  expect('error' in c).toBe(false);
  if ('error' in c) return;
  expect(c.def.kind).toBe('extremo');
  expect(c.def.dir).toBe('x');
  expect(c.def.sign).toBe(1);
  p.extraMembers.push({ ...c.def, id: 'e' });
  const m = buildModel(p, cat);
  const E = m.assembly.members.find((x) => x.key === 'extra-e')!;
  const S2 = m.assembly.members.find((x) => x.key === 'extra-s')!;
  expect(E.start[0]).toBeCloseTo(leg.start[0] - 20, 6); // a ras del borde exterior
  expect(E.start[1]).toBeCloseTo(S2.start[1] - 20, 6); // pegado a la cara cortada
  expect(S2.ends[0].kind).toBe('tope');
  expect(m.assembly.screws.some((s) => s.jointKey === 'j-extra-e-a')).toBe(true);
});

it('estirar hasta una pieza: el largo sigue a la pieza y lleva unión', () => {
  const p = newProjectFromTypology('escritorio');
  // desde la pata trasera derecha, hacia adelante, hasta el larguero inferior delantero
  p.params = { ...p.params, lower: { ...(p.params.lower as object), front: true, rear: true } };
  p.extraMembers = [{ id: 'r', a: 'larguero-inf-T', b: '', dir: 'y', pos: 300, offset: 0, profileId: null, orientation: 'canto', kind: 'libre', sign: -1, length: 100, to: 'larguero-inf-F' }];
  const m = buildModel(p, cat);
  const r = m.assembly.members.find((x) => x.key === 'extra-r')!;
  expect(r.length).toBeCloseTo(700 - 2 * 40, 6);
  expect(m.assembly.joints.filter((j) => j.b === 'extra-r')).toHaveLength(2);
});

it('tabla calada en un vano: se limita a los perfiles que la rodean', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, topEnabled: false, lower: { ...(p.params.lower as object), front: true, rear: true, sides: true } };
  // travesaño agregado en el medio del marco inferior
  p.extraMembers = [{ id: 'm', a: 'larguero-inf-F', b: 'larguero-inf-T', dir: 'y', pos: 700, offset: 0, profileId: null, orientation: 'canto' }];
  p.extraPanels = [{ id: 'k', a: 'larguero-inf-F', thickness: 18, overhang: 0, mount: 'calada', side: 1, at: 300 }];
  const m = buildModel(p, cat);
  const k = m.assembly.panels.find((x) => x.key === 'tabla-extra-k')!;
  expect(k).toBeTruthy();
  expect(k.min[0]).toBeCloseTo(40 + 0.5, 6);
  expect(k.min[0] + k.size[0]).toBeCloseTo(m.assembly.members.find((x) => x.key === 'extra-m')!.start[0] - 20 - 0.5, 6);
});

it('tabla apoyada a media altura: recortes para las patas', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, lower: { ...(p.params.lower as object), front: true, rear: true, sides: true } };
  p.extraPanels = [{ id: 'b', a: 'larguero-inf-F', thickness: 18, overhang: 0 }];
  const m = buildModel(p, cat);
  const b = m.assembly.panels.find((x) => x.key === 'tabla-extra-b')!;
  expect(b.notches?.length).toBe(4);
});

it('tabla calada con el frente abierto: lengüeta sólo donde hay perfil', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, topEnabled: false, lower: { ...(p.params.lower as object), front: false, rear: true, sides: true } };
  p.extraPanels = [{ id: 'k', a: 'larguero-inf-T', thickness: 18, overhang: 0, mount: 'calada', side: -1, at: 700 }];
  const m = buildModel(p, cat);
  const k = m.assembly.panels.find((x) => x.key === 'tabla-extra-k');
  expect(k, JSON.stringify(m.warnings.filter((w) => w.code === 'tabla-agregada-invalida'))).toBeTruthy();
  expect(k!.inset!.strips).toHaveLength(3);
  expect(k!.label).toContain('abierta: frente');
});

it('tabla apoyada en una mitad: llega hasta el eje del divisor', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, topEnabled: false, lower: { ...(p.params.lower as object), front: true, rear: true, sides: true } };
  p.extraMembers = [{ id: 'm', a: 'larguero-inf-F', b: 'larguero-inf-T', dir: 'y', pos: 700, offset: 0, profileId: null, orientation: 'canto' }];
  p.extraPanels = [
    { id: 'k', a: 'larguero-inf-F', thickness: 18, overhang: 0, mount: 'apoyada', side: 1, at: 300 },
    { id: 'j', a: 'larguero-inf-F', thickness: 18, overhang: 0, mount: 'apoyada', side: 1, at: 1100 },
  ];
  const m = buildModel(p, cat);
  const mid = m.assembly.members.find((x) => x.key === 'extra-m')!.start[0];
  const k = m.assembly.panels.find((x) => x.key === 'tabla-extra-k')!;
  const j = m.assembly.panels.find((x) => x.key === 'tabla-extra-j')!;
  expect(k.min[0]).toBeCloseTo(0, 6);
  expect(k.min[0] + k.size[0]).toBeCloseTo(mid, 6);
  expect(j.min[0]).toBeCloseTo(mid, 6);
  expect(j.min[0] + j.size[0]).toBeCloseTo(1500, 6);
});
