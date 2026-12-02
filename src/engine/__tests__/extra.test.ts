import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { buildAssembly } from '../assembly';
import { findBridgeCandidate } from '../extraMembers';
import { setPath } from '../../typologies/types';

const cat = createDefaultCatalog();

it('perfil agregado entre las dos patas delanteras sigue al ancho', () => {
  const p = newProjectFromTypology('escritorio');
  p.extraMembers = [{ id: 'x1', a: 'pata-F1', b: 'pata-F2', dir: 'x', pos: 290, offset: 0, profileId: null, orientation: 'canto' }];
  let m = buildModel(p, cat);
  const ex = m.assembly.members.find((x) => x.key === 'extra-x1')!;
  expect(ex.length).toBeCloseTo(1420, 6);
  expect(ex.start[2]).toBeCloseTo(300, 6);
  expect(m.assembly.joints.filter((j) => j.b === 'extra-x1')).toHaveLength(2);
  expect(m.cutList.totalMeters).toBeCloseTo(7.56 + 1.42, 6);
  p.params = setPath(p.params, 'width', 1800);
  m = buildModel(p, cat);
  expect(m.assembly.members.find((x) => x.key === 'extra-x1')!.length).toBeCloseTo(1720, 6);
});

it('candidato con imán: desde la cara interior del larguero delantero encuentra el trasero', () => {
  const p = newProjectFromTypology('escritorio');
  const asm = buildAssembly(p, cat);
  const spec = { method: 'tornillo-axial' as const, bracketType: 'interna' as const, bracketCount: 1 };
  const c = findBridgeCandidate('larguero-sup-F', [503, 40, 715], [0, 1, 0], asm.members, cat, spec);
  expect('error' in c).toBe(false);
  if ('error' in c) return;
  expect(c.targetKey).toBe('larguero-sup-T');
  expect(c.geometry.length).toBeCloseTo(620, 6);
  expect(c.def.pos).toBe(505); // grilla de 5 mm
});

it('al reactivar un refuerzo borrado a mano vuelve a aparecer', async () => {
  const { useStore } = await import('../../state/store');
  const st = useStore.getState();
  st.newProject('escritorio');
  useStore.getState().setParam('lower.rear', true);
  useStore.getState().removeMember('larguero-inf-T');
  let p = useStore.getState().current();
  expect(p.params.lower).toMatchObject({ rear: false }); // se apagó solo
  expect(p.removed).not.toContain('larguero-inf-T');
  useStore.getState().setParam('lower.rear', true);
  p = useStore.getState().current();
  expect(buildAssembly(p, cat).members.some((m) => m.key === 'larguero-inf-T')).toBe(true);
});
