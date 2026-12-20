import { describe, expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { resolvePrice } from '../../catalog/pricing';

describe('precio de tira LED', () => {
  it('$4.800 por metro (rollo de 5 m a $24.000)', () => {
    const cat = createDefaultCatalog();
    const r = resolvePrice(cat, { itemId: 'tira-led', qty: 2.5, currency: 'ARS' } as Parameters<typeof resolvePrice>[1]);
    expect(r?.unitPrice).toBe(4800);
    expect(r?.total).toBe(12000);
  });
});
