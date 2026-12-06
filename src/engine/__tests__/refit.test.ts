import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { freezeProject } from '../freeze';
import { changeProfiles } from '../refit';

const cat = createDefaultCatalog();
const errs = (m: ReturnType<typeof buildModel>) => m.warnings.filter((w) => w.severity === 'error').map((w) => w.code).sort();

for (const t of ['escritorio', 'mesa-trabajo', 'mesada']) {
  it(`${t}: todo a 2020 después de Comenzar, sin desarmarse`, () => {
    let p = newProjectFromTypology(t);
    p = { ...p, ...freezeProject(p, cat).patch };
    const m0 = buildModel(p, cat);
    const keys = m0.assembly.members.map((m) => m.key);
    const p2 = changeProfiles(p, m0, keys, '2020-generico', cat);
    const m = buildModel(p2, cat);
    expect(m.assembly.members.every((x) => x.profileId === '2020-generico')).toBe(true);
    // mismas medidas exteriores de la estructura y las mismas uniones
    for (let k = 0; k < 3; k++) {
      expect(m.assembly.bbox.min[k]).toBeCloseTo(m0.assembly.bbox.min[k], 3);
      expect(m.assembly.bbox.max[k]).toBeCloseTo(m0.assembly.bbox.max[k], 3);
    }
    expect(m.assembly.joints.length).toBe(m0.assembly.joints.length);
    const e = errs(m);
    expect(e.filter((c) => c === 'contacto-sin-union' || c === 'union-sin-fijacion')).toHaveLength(0);
  });
}

it('piezas base sin Comenzar: cambia el perfil del grupo', () => {
  const p = newProjectFromTypology('escritorio');
  const m0 = buildModel(p, cat);
  const leg = m0.assembly.members.find((x) => x.role === 'pata')!;
  const p2 = changeProfiles(p, m0, [leg.key], '2020-generico', cat);
  expect((p2.params.profiles as Record<string, string>).legs).toBe('2020-generico');
});
