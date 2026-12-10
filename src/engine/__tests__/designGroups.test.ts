import { expect, it } from 'vitest';
import type { Template } from '../../domain/types';
import { groupedTemplates } from '../../state/designGroups';

const t = (id: string, name: string, createdAt: string, group?: string): Template => ({ id, name, createdAt, group, typologyId: 'escritorio', params: {} }) as Template;

it('las variantes del mismo mueble quedan juntas aunque se hayan creado días después o tengan otro nombre', () => {
  const list = [
    t('1', 'Mesa comedor nuevo', '2026-12-01', 'g1'),
    t('2', 'Mesa comedor nuevo — Variante B', '2026-12-01T10', 'g1'),
    t('3', 'Escritorio', '2026-12-02', 'g2'),
    t('4', 'Ratona', '2026-12-03', 'g3'),
    t('5', 'Comedor con vidrio', '2026-12-08', 'g1'), // variante renombrada
    t('6', 'Mesa comedor nuevo — Variante C', '2026-12-09'), // vieja, sin grupo guardado
  ];
  const names = groupedTemplates(list).map((x) => x.t.id);
  expect(names.slice(0, 3)).toEqual(['1', '2', '5']);
  expect(names.slice(3)).toEqual(['3', '4', '6']);
  const r = groupedTemplates(list.map((x) => (x.id === '6' ? { ...x, group: 'g1' } : x)));
  expect(r.slice(0, 4).map((x) => x.t.id)).toEqual(['1', '2', '5', '6']);
  expect(r.filter((x) => x.child).length).toBe(3);
});

it('cambiar el nombre en el título y Guardar renombra el diseño (no crea otro)', async () => {
  const { useStore } = await import('../../state/store');
  const st = () => useStore.getState();
  st().newProject('escritorio');
  st().updateProject({ name: 'Mesa prueba renombre' });
  st().saveCurrent();
  const n0 = st().templates.length;
  st().updateProject({ name: 'Mesa prueba nueva' });
  st().saveCurrent();
  expect(st().templates.length).toBe(n0);
  expect(st().templates.some((t) => t.name === 'Mesa prueba nueva')).toBe(true);
  expect(st().templates.some((t) => t.name === 'Mesa prueba renombre')).toBe(false);
});

it('reordenar Mis diseños: el original arrastra su grupo; las variantes se mueven dentro del grupo', async () => {
  const { moveTemplate, groupedTemplates } = await import('../../state/designGroups');
  const mk = (id: string, group: string, c: number) => ({ id, name: id, group, typologyId: 'escritorio', params: {}, createdAt: `2026-01-0${c}` }) as never;
  let list = [mk('A', 'gA', 1), mk('A2', 'gA', 2), mk('B', 'gB', 3), mk('B2', 'gB', 4), mk('B3', 'gB', 5), mk('C', 'gC', 6)];
  const apply = (ids: string[] | null) => {
    expect(ids).not.toBeNull();
    list = list.map((t: { id: string }) => ({ ...t, order: ids!.indexOf(t.id) })) as never;
  };
  // B (con sus variantes) antes de A
  apply(moveTemplate(list, 'B', 'A', false));
  expect(groupedTemplates(list).map((x) => x.t.id)).toEqual(['B', 'B2', 'B3', 'A', 'A2', 'C']);
  // variante B3 antes de B2
  apply(moveTemplate(list, 'B3', 'B2', false));
  expect(groupedTemplates(list).map((x) => x.t.id)).toEqual(['B', 'B3', 'B2', 'A', 'A2', 'C']);
  // una variante no se va a otro grupo
  expect(moveTemplate(list, 'A2', 'C', true)).toBeNull();
  // C después de A2 (cae después de todo el grupo A... y A queda arriba de C)
  apply(moveTemplate(list, 'C', 'B', false));
  expect(groupedTemplates(list).map((x) => x.t.id)).toEqual(['C', 'B', 'B3', 'B2', 'A', 'A2']);
});

it('arrastrar: al medio se hace variante; una variante al borde de otro grupo queda suelta', async () => {
  const { useStore } = await import('../../state/store');
  const { planDrop, groupedTemplates } = await import('../../state/designGroups');
  const mk = (id: string, group: string, c: number) => ({ id, name: id, group, typologyId: 'escritorio', params: {}, createdAt: `2026-01-0${c}` }) as never;
  useStore.setState({ templates: [mk('A', 'gA', 1), mk('A2', 'gA', 2), mk('B', 'gB', 3), mk('C', 'gC', 4)] });
  const st = () => useStore.getState();
  const view = () => groupedTemplates(st().templates).map((x) => `${x.child ? '↳' : ''}${x.t.id}`);
  // C (suelto) al medio de A → variante de A
  st().applyDrop(planDrop(st().templates, 'C', 'A', 'into')!);
  expect(view()).toEqual(['A', '↳A2', '↳C', 'B']);
  // A2 (variante) al borde de B → suelta, después de B
  st().applyDrop(planDrop(st().templates, 'A2', 'B', 'after')!);
  expect(view()).toEqual(['A', '↳C', 'B', 'A2']);
  // A2 (ahora original suelto) al medio de B → variante de B
  st().applyDrop(planDrop(st().templates, 'A2', 'B', 'into')!);
  expect(view()).toEqual(['A', '↳C', 'B', '↳A2']);
  // A (original con variante) al medio de B → todo el grupo entra a B
  st().applyDrop(planDrop(st().templates, 'A', 'B', 'into')!);
  expect(view()).toEqual(['B', '↳A2', '↳A', '↳C']);
});
