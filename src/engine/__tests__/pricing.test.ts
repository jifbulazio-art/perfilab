import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { resolvePrice } from '../../catalog/pricing';

const cat = createDefaultCatalog();
const q = (itemId: string, qty: number, paymentMethod = 'transferencia') => resolvePrice(cat, { itemId, qty, supplierId: 'cncshop', paymentMethod, currency: 'ARS' })!;

it('4040: precio por metro publicado (transferencia y lista)', () => {
  expect(q('4040-aluar-cncshop', 1).unitPrice).toBeCloseTo(56383.45, 2);
  expect(q('4040-aluar-cncshop', 1, 'lista').unitPrice).toBeCloseTo(59351, 2);
});
it('escuadras internas: combina pack ×10 + sueltas', () => {
  const r = q('escuadra-interna-4040', 14);
  expect(r.buyQty).toBe(14);
  expect(r.total).toBeCloseTo(44486.6 + 4 * 4900.1, 1);
  expect(r.breakdown).toContain('pack × 10');
});
it('tuercas martillo (sólo packs): redondea al pack más conveniente', () => {
  const r = q('tuerca-martillo-m8', 13);
  expect(r.buyQty).toBe(20);
  expect(r.total).toBeCloseTo(12278.75, 2);
});
it('perfil anodizado usa su precio; si no existe vuelve al natural', () => {
  const an = resolvePrice(cat, { itemId: '4080-generico', qty: 1, supplierId: 'cncshop', paymentMethod: 'transferencia', currency: 'ARS', finish: 'anodizado' })!;
  expect(an.unitPrice).toBeCloseTo(117515.95, 2);
  const neg = resolvePrice(cat, { itemId: '4040-aluar-cncshop', qty: 1, supplierId: 'cncshop', paymentMethod: 'transferencia', currency: 'ARS', finish: 'anodizado-negro' })!;
  expect(neg.finishFallback).toBe(true);
});
