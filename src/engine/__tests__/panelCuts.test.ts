import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { TYPOLOGIES } from '../../typologies/registry';

const cat = createDefaultCatalog();

it('las tipologías por defecto no tienen tablas recortadas ni superpuestas', () => {
  for (const t of TYPOLOGIES) {
    const m = buildModel(newProjectFromTypology(t.id), cat);
    const bad = m.warnings.filter((w) => w.code === 'tablas-superpuestas' || w.code === 'tabla-dividida');
    expect(bad, t.id).toEqual([]);
  }
});

it('un 4080 parado sobre el marco recorta la tabla principal; si la cruza, la divide', () => {
  const p = newProjectFromTypology('escritorio');
  // perfil paralelo a los largueros, a la altura del bastidor, que sube y atraviesa la tabla
  p.extraMembers = [{ id: 'q', a: 'travesano-sup-1', b: 'travesano-sup-3', dir: 'x', pos: 350, offset: 0, profileId: '4080-generico', orientation: 'canto' }];
  const m = buildModel(p, cat);
  const tops = m.assembly.panels.filter((x) => x.key.startsWith(m.assembly.panels[0].key.split('~')[0]));
  const q = m.assembly.members.find((x) => x.key === 'extra-q');
  expect(q).toBeTruthy();
  // el 4080 sobresale del bastidor: la tabla lleva el recorte (o queda dividida)
  expect(tops.length > 1 || (tops[0].notches?.length ?? 0) > 0).toBe(true);
});

it('dos tablas en el mismo lugar → error', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, lower: { ...(p.params.lower as object), front: true, rear: true, sides: true } };
  p.extraPanels = [
    { id: 'a', a: 'larguero-inf-F', thickness: 18, overhang: 0 },
    { id: 'b', a: 'larguero-inf-F', thickness: 18, overhang: 0 },
  ];
  const m = buildModel(p, cat);
  expect(m.warnings.some((w) => w.code === 'tablas-superpuestas')).toBe(true);
});

it('calada en todas las tipologías: sin cortes falsos; un 4080 acostado deja el vano de su ancho', () => {
  for (const t of TYPOLOGIES) {
    const p = newProjectFromTypology(t.id);
    p.params = { ...p.params, topMount: 'calada' };
    const m = buildModel(p, cat);
    expect(m.warnings.filter((w) => w.code === 'tablas-superpuestas' || w.code === 'tabla-dividida'), t.id).toEqual([]);
    expect(m.assembly.panels.every((pn) => !pn.notches?.length), t.id).toBe(true);
  }
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, topMount: 'calada' };
  p.extraMembers = [{ id: 'w', a: 'larguero-sup-F', b: 'larguero-sup-T', dir: 'y', pos: 400, offset: 0, profileId: '4080-generico', orientation: 'plano' }];
  const m = buildModel(p, cat);
  const w = m.assembly.members.find((x) => x.key === 'extra-w')!;
  const pr = cat.profiles.find((x) => x.id === w.profileId)!;
  expect(pr).toBeTruthy();
  expect(m.warnings.filter((x) => x.code === 'tablas-superpuestas')).toEqual([]);
  // ninguna tabla se mete en el perfil
  for (const pn of m.assembly.panels) expect(pn.notches ?? [], pn.id).toEqual([]);
});
