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
