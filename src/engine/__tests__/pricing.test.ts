import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { resolvePrice } from '../../catalog/pricing';
import { buildModel, newProjectFromTypology } from '../model';
import { setPath } from '../../typologies/types';

const cat = createDefaultCatalog();
const q = (itemId: string, qty: number) => resolvePrice(cat, { itemId, qty, supplierId: 'cncshop', currency: 'ARS' })!;

it('4040: un solo precio por metro (promedio lista / transferencia, 08/12/2026)', () => {
  expect(q('4040-aluar-cncshop', 1).unitPrice).toBeCloseTo(57867.22, 2);
  expect(cat.prices.filter((p) => p.itemId === '4040-aluar-cncshop' && p.supplierId === 'cncshop')).toHaveLength(1);
});
it('escuadras internas 4040: combina pack ×10 + sueltas', () => {
  const r = q('escuadra-interna-4040', 14);
  expect(r.buyQty).toBe(14);
  expect(r.total).toBeCloseTo(45657.3 + 4 * 5029.05, 1);
  expect(r.breakdown).toContain('pack × 10');
});
it('tuercas martillo (sólo packs): redondea al pack más conveniente', () => {
  const r = q('tuerca-martillo-m8', 13);
  expect(r.buyQty).toBe(20);
  expect(r.total).toBeCloseTo(12601.88, 1);
});
it('perfil anodizado usa su precio; si no existe vuelve al natural', () => {
  const an = resolvePrice(cat, { itemId: '4080-generico', qty: 1, supplierId: 'cncshop', currency: 'ARS', finish: 'anodizado' })!;
  expect(an.unitPrice).toBeCloseTo(120608.48, 2);
  const neg = resolvePrice(cat, { itemId: '4040-aluar-cncshop', qty: 1, supplierId: 'cncshop', currency: 'ARS', finish: 'anodizado-negro' })!;
  expect(neg.finishFallback).toBe(true);
});
it('productos nuevos con precio y ficha', () => {
  expect(q('union-triple-externa-2020', 1).unitPrice).toBeCloseTo(7373.93, 2);
  expect(q('soporte-sk16', 2).total).toBeCloseTo(2 * 5308.88, 2);
  // Ø16: se elige la barra por metro (el tramo de 500 mm es más caro por metro y no entra en el precio por metro)
  expect(q('eje-lineal-d16', 1).unitPrice).toBeCloseTo(46887.75, 2);
  const e = q('tapa-2020', 1).entry;
  expect(e.supplierName).toMatch(/Tapa/i);
  expect(e.imageUrl).toMatch(/^https:\/\//);
  expect(e.inUse).toBe('si');
  expect(cat.prices.some((p) => p.itemId === 'tapa-4040')).toBe(false);
  expect(cat.prices.some((p) => p.itemId === 'nivelador-m8')).toBe(false);
});
it('corte CNC Shop: 4040 sin cargo; 2020 cobra $2.000 por tramo menor a 1000 mm', () => {
  const m4040 = buildModel(newProjectFromTypology('escritorio'), cat);
  expect(m4040.budget.purchase.cutServiceCost).toBe(0);
  const p = newProjectFromTypology('escritorio');
  p.params = setPath(p.params, 'profiles', { legs: '2020-generico', rails: '2020-generico', cross: '2020-generico', lower: '2020-generico' });
  const m = buildModel(p, cat);
  const short = m.cutList.items.filter((i) => i.length < 1000).reduce((s, i) => s + i.qty, 0);
  expect(short).toBeGreaterThan(0);
  expect(m.cutList.items.some((i) => i.length >= 1000)).toBe(true);
  expect(m.budget.purchase.cutServiceCost).toBe(2000 * short);
  const line = m.budget.lines.find((l) => l.itemId === 'servicio-corte')!;
  expect(line.qty).toBe(short);
  expect(line.subtotal).toBe(2000 * short);
});
