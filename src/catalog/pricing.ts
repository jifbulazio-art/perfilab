import type { Catalog, Currency, PriceEntry } from '../domain/types';

export interface PriceQuery {
  itemId: string;
  qty: number; // cantidad (en la unidad del precio)
  supplierId?: string | null; // proveedor preferido; si no tiene precio se usa el más barato
  strictSupplier?: boolean; // si true, sólo ese proveedor
  paymentMethod?: string | null;
  currency: Currency;
}

export interface ResolvedPrice {
  entry: PriceEntry;
  unitPrice: number; // en la moneda solicitada
  converted: boolean;
}

export function convert(value: number, from: Currency, to: Currency, usdRate: number | null): number | null {
  if (from === to) return value;
  if (!usdRate) return null;
  return from === 'USD' ? value * usdRate : value / usdRate;
}

/**
 * Resuelve el precio aplicable: filtra por proveedor y método de pago,
 * elige el escalón de cantidad más alto alcanzado (descuento por volumen) y
 * la entrada más reciente. Entre proveedores (sin preferencia) elige el menor.
 */
export function resolvePrice(cat: Catalog, q: PriceQuery): ResolvedPrice | null {
  let entries = cat.prices.filter((p) => p.itemId === q.itemId && p.unit !== 'barra');
  if (!entries.length) return null;
  if (q.supplierId) {
    const own = entries.filter((p) => p.supplierId === q.supplierId);
    if (own.length || q.strictSupplier) entries = own;
  }
  if (q.paymentMethod) {
    const pm = entries.filter((p) => p.paymentMethod === q.paymentMethod);
    if (pm.length) entries = pm;
  }
  const bySupplier = new Map<string, PriceEntry[]>();
  for (const e of entries) {
    if (e.minQty > Math.max(q.qty, 1)) continue;
    const arr = bySupplier.get(e.supplierId) ?? [];
    arr.push(e);
    bySupplier.set(e.supplierId, arr);
  }
  let best: ResolvedPrice | null = null;
  for (const arr of bySupplier.values()) {
    arr.sort((a, b) => b.minQty - a.minQty || b.date.localeCompare(a.date));
    const e = arr[0];
    const v = convert(e.price, e.currency, q.currency, cat.usdRate);
    if (v === null) continue;
    if (!best || v < best.unitPrice) best = { entry: e, unitPrice: v, converted: e.currency !== q.currency };
  }
  return best;
}

/** Precio de barra completa de una longitud dada (entrada 'barra' o, si no existe, precio por metro × longitud). */
export function resolveBarPrice(cat: Catalog, profileId: string, barLength: number, q: Omit<PriceQuery, 'itemId' | 'qty'>): { value: number; entry: PriceEntry; fromPerMeter: boolean } | null {
  let bars = cat.prices.filter((p) => p.itemId === profileId && p.unit === 'barra' && p.barLength === barLength);
  if (q.supplierId) {
    const own = bars.filter((b) => b.supplierId === q.supplierId);
    if (own.length || q.strictSupplier) bars = own;
  }
  let best: { value: number; entry: PriceEntry; fromPerMeter: boolean } | null = null;
  for (const b of bars) {
    const v = convert(b.price, b.currency, q.currency, cat.usdRate);
    if (v !== null && (!best || v < best.value)) best = { value: v, entry: b, fromPerMeter: false };
  }
  if (best) return best;
  const pm = resolvePrice(cat, { ...q, itemId: profileId, qty: barLength / 1000 });
  if (!pm) return null;
  return { value: (pm.unitPrice * barLength) / 1000, entry: pm.entry, fromPerMeter: true };
}

export function fmtMoney(v: number | null | undefined, c: Currency = 'ARS'): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return (c === 'ARS' ? '$ ' : 'US$ ') + v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
