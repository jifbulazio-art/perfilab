import { expect, it } from 'vitest';
import type { ExtraPanel } from '../../domain/types';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { cornerOutline } from '../panelShape';

const cat = createDefaultCatalog();
const board = (extra: Partial<ExtraPanel>) => {
  const p = newProjectFromTypology('escritorio');
  p.extraPanels = [{ id: 'x', a: '', thickness: 18, overhang: 0, mount: 'apoyada', outline: [[0, 0], [600, 0], [600, 400], [0, 400]], z: 900, ...extra }];
  const m = buildModel(p, cat);
  return { m, pn: m.assembly.panels.find((q) => q.key === 'tabla-extra-x')! };
};

it('circular: círculo inscripto centrado, diámetro = lado menor', () => {
  const { pn, m } = board({ shape: 'circulo' });
  expect(pn.size[0]).toBeCloseTo(400);
  expect(pn.size[1]).toBeCloseTo(400);
  expect(pn.min[0]).toBeCloseTo(100);
  expect(pn.outline!.length).toBeGreaterThan(40);
  for (const q of pn.outline!) expect(Math.hypot(q[0] - 300, q[1] - 200)).toBeCloseTo(200, 0);
  expect(pn.shapeNote).toBe('circular Ø400');
  const line = m.budget.lines.find((l) => l.itemId && l.description.includes(pn.id) || l.ref === pn.id);
  expect(JSON.stringify(m.budget.lines)).toContain('circular Ø400');
  void line;
});

it('esquinas: radio y chaflán en planta', () => {
  const { pn } = board({ corners: [{ type: 'radio', size: 50 }, { type: 'chaflan', size: 30 }, { type: 'recta', size: 0 }, { type: 'recta', size: 0 }] });
  const o = pn.outline!;
  // la esquina viva (600,400) sigue; la del chaflán pasa por (570,0) y (600,30); la redondeada no toca (0,0)
  expect(o.some((q) => q[0] === 600 && q[1] === 400)).toBe(true);
  expect(o.some((q) => q[0] === 570 && q[1] === 0)).toBe(true);
  expect(o.some((q) => q[0] === 600 && q[1] === 30)).toBe(true);
  expect(o.some((q) => q[0] === 0 && q[1] === 0)).toBe(false);
  expect(Math.min(...o.map((q) => Math.hypot(q[0], q[1])))).toBeGreaterThan(20);
  expect(pn.size[0]).toBeCloseTo(600);
});

it('radio de esquina limitado a la mitad del lado menor', () => {
  const o = cornerOutline(0, 0, 100, 60, [0, 1, 2, 3].map(() => ({ type: 'radio' as const, size: 500 })));
  expect(Math.max(...o.map((q) => q[1]))).toBeCloseTo(60);
  expect(Math.min(...o.map((q) => q[0]))).toBeCloseTo(0);
});

it('perfil del canto: chaflán abajo y redondeo arriba, con nota para el listado', () => {
  const { pn } = board({ edgeTop: { type: 'redondeado', size: 3 }, edgeBottom: { type: 'chaflan', size: 8 } });
  expect(pn.edgeProfile).toEqual({ top: { type: 'redondeado', size: 3 }, bottom: { type: 'chaflan', size: 8 } });
  expect(pn.works?.join(' ')).toContain('Arista de abajo chaflán 8×45°');
  // no se pueden comer todo el espesor
  const big = board({ edgeTop: { type: 'chaflan', size: 15 }, edgeBottom: { type: 'chaflan', size: 15 } }).pn;
  expect(big.edgeProfile!.top.size + big.edgeProfile!.bottom.size).toBeLessThan(18);
});

it('calada: sin forma (sigue rectangular)', () => {
  const { pn } = board({ shape: 'circulo', mount: 'calada' });
  expect(pn?.shapeNote).toBeUndefined();
});
