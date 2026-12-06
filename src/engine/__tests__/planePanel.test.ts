import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { betweenPanelDef } from '../extraMembers';
import { panelFace, panelThickness } from '../../domain/geometry';

const cat = createDefaultCatalog();

it('tabla parada entre las dos patas delanteras: calada y apoyada', () => {
  const p = newProjectFromTypology('escritorio');
  const m0 = buildModel(p, cat);
  const legs = m0.assembly.members.filter((m) => m.role === 'pata').sort((a, b) => a.start[1] - b.start[1] || a.start[0] - b.start[0]);
  const [l1, l2] = legs; // las dos de adelante
  expect(l1.start[1]).toBeCloseTo(l2.start[1], 3);
  const cal = betweenPanelDef(l1.key, l2.key, 'calada', 1, 18, m0.assembly.members, cat);
  expect('error' in cal).toBe(false);
  if ('error' in cal) return;
  expect(cal.plane!.normal).toBe('y');
  const ap = betweenPanelDef(l1.key, l2.key, 'apoyada', -1, 18, m0.assembly.members, cat);
  if ('error' in ap) throw new Error(ap.error);
  p.extraPanels = [{ ...cal, id: 'c' }, { ...ap, id: 'a' }];
  const m = buildModel(p, cat);
  const c = m.assembly.panels.find((x) => x.key === 'tabla-extra-c')!;
  const a = m.assembly.panels.find((x) => x.key === 'tabla-extra-a')!;
  expect(c.normal).toBe('y');
  expect(panelThickness(c)).toBe(18);
  // entre las caras interiores (40 mm de perfil), con lengüeta en las ranuras
  const gap = l2.start[0] - l1.start[0] - 40;
  expect(c.size[0]).toBeCloseTo(gap - 1, 3);
  expect(c.inset!.cutSize[0]).toBeGreaterThan(gap);
  expect(c.inset!.strips).toHaveLength(2);
  // apoyada por delante: de borde exterior a borde exterior, pegada a la cara
  expect(a.size[0]).toBeCloseTo(gap + 80, 3);
  expect(a.min[1] + a.size[1]).toBeCloseTo(l1.start[1] - 20, 3);
  expect(panelFace(a)[1]).toBeCloseTo(l1.length, 0);
  // no aparecen errores nuevos por las tablas
  expect(m.assembly.warnings.filter((w) => w.severity === 'error' && w.refs.some((r) => r.startsWith('tabla-extra') || r.startsWith('T0')))).toHaveLength(0);
  expect(m.budget.lines.some((l) => l.ref === a.id && l.measures.includes('× 18 mm'))).toBe(true);
});

it('perfiles no paralelos o desalineados: no se puede', () => {
  const p = newProjectFromTypology('escritorio');
  const m0 = buildModel(p, cat);
  const leg = m0.assembly.members.find((m) => m.role === 'pata')!;
  const rail = m0.assembly.members.find((m) => m.axis === 'x')!;
  expect('error' in betweenPanelDef(leg.key, rail.key, 'calada', 1, 18, m0.assembly.members, cat)).toBe(true);
  const legs = m0.assembly.members.filter((m) => m.role === 'pata');
  const diag = legs.find((l) => Math.abs(l.start[0] - leg.start[0]) > 10 && Math.abs(l.start[1] - leg.start[1]) > 10)!;
  expect('error' in betweenPanelDef(leg.key, diag.key, 'calada', 1, 18, m0.assembly.members, cat)).toBe(true);
});
