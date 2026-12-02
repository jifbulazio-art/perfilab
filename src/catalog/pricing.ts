import type { Catalog, Currency, PriceEntry } from '../domain/types';

export interface PriceQuery {
  itemId: string;
  qty: number; // cantidad (en la unidad del precio)
  supplierId?: string | null; // proveedor preferido; si no tiene precio se usa el más barato
  strictSupplier?: boolean; // si true, sólo ese proveedor
  paymentMethod?: string | null;
  currency: Currency;
  /** acabado pedido (perfiles). Si hay precios para ese acabado se usan; si no, los sin acabado. */
  finish?: string | null;
}

export interface ResolvedPrice {
  entry: PriceEntry;
  unitPrice: number; // en la moneda solicitada
  converted: boolean;
  /** cantidad que hay que comprar (redondeada al pack) */
  buyQty: number;
  /** costo total de la compra (buyQty × unitPrice) */
  total: number;
  /** el acabado pedido no tiene precio propio: se usa otro */
  finishFallback: boolean;
  /** detalle de compra si combina packs y unidades sueltas */
  breakdown: string | null;
}

/** Combinación más barata de packs/sueltas (mismo proveedor) para cubrir qty unidades enteras. */
function cheapestMix(options: { e: PriceEntry; v: number }[], qty: number): { total: number; buy: number; parts: Map<PriceEntry, number> } | null {
  const need = Math.ceil(qty - 1e-9);
  if (need <= 0 || need > 5000) return null;
  const maxPack = Math.max(...options.map((o) => o.e.packSize ?? 1));
  const N = need + maxPack;
  const cost = new Array<number>(N + 1).fill(Infinity);
  const pick = new Array<number>(N + 1).fill(-1);
  cost[0] = 0;
  for (let n = 1; n <= N; n++) {
    options.forEach((o, k) => {
      const p = o.e.packSize ?? 1;
      if (p <= n && cost[n - p] + o.v * p < cost[n] - 1e-9) {
        cost[n] = cost[n - p] + o.v * p;
        pick[n] = k;
      }
    });
  }
  let bestN = -1;
  for (let n = need; n <= N; n++) if (cost[n] < Infinity && (bestN < 0 || cost[n] < cost[bestN] - 1e-9)) bestN = n;
  if (bestN < 0) return null;
  const parts = new Map<PriceEntry, number>();
  for (let n = bestN; n > 0; n -= options[pick[n]].e.packSize ?? 1) parts.set(options[pick[n]].e, (parts.get(options[pick[n]].e) ?? 0) + 1);
  return { total: cost[bestN], buy: bestN, parts };
}

/** Filtra por acabado: exacto si existe, si no los sin acabado / natural. */
function byFinish(entries: PriceEntry[], finish: string | null | undefined): { list: PriceEntry[]; fallback: boolean } {
  if (!entries.some((e) => e.finish)) return { list: entries, fallback: false };
  const want = finish || 'natural';
  const exact = entries.filter((e) => e.finish === want);
  if (exact.length) return { list: exact, fallback: false };
  const base = entries.filter((e) => !e.finish || e.finish === 'natural');
  return { list: base.length ? base : entries, fallback: true };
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
  const f = byFinish(entries, q.finish);
  entries = f.list;
  // Se elige la opción de menor costo TOTAL para la cantidad pedida,
  // considerando escalones por cantidad mínima y redondeo a packs.
  let best: ResolvedPrice | null = null;
  const qty = Math.max(q.qty, 0);
  const bySup = new Map<string, { e: PriceEntry; v: number }[]>();
  for (const e of entries) {
    if (e.minQty > Math.max(qty, 1)) continue;
    const v = convert(e.price, e.currency, q.currency, cat.usdRate);
    if (v === null) continue;
    bySup.set(e.supplierId, [...(bySup.get(e.supplierId) ?? []), { e, v }]);
    const buyQty = e.packSize ? Math.ceil(qty / e.packSize - 1e-9) * e.packSize : qty;
    const total = v * buyQty;
    if (!best || total < best.total - 1e-6 || (Math.abs(total - best.total) < 1e-6 && e.date > best.entry.date)) {
      best = { entry: e, unitPrice: v, converted: e.currency !== q.currency, buyQty, total, finishFallback: f.fallback, breakdown: null };
    }
  }
  // combinar packs y sueltas del mismo proveedor (sólo cantidades enteras)
  for (const opts of bySup.values()) {
    if (opts.length < 2 || !opts.some((o) => o.e.packSize) || opts.some((o) => o.e.unit === 'm')) continue;
    const mix = cheapestMix(opts, qty);
    if (!mix || !best || mix.total >= best.total - 1e-6) continue;
    const main = [...mix.parts.keys()].sort((a, b) => (b.packSize ?? 1) - (a.packSize ?? 1))[0];
    const desc = [...mix.parts.entries()].map(([e, n]) => (e.packSize ? `${n} pack × ${e.packSize}` : `${n} suelta${n > 1 ? 's' : ''}`)).join(' + ');
    best = { entry: main, unitPrice: mix.total / mix.buy, converted: main.currency !== q.currency, buyQty: mix.buy, total: mix.total, finishFallback: f.fallback, breakdown: desc };
  }
  return best;
}

/** Precio de barra completa de una longitud dada (entrada 'barra' o, si no existe, precio por metro × longitud). */
export function resolveBarPrice(cat: Catalog, profileId: string, barLength: number, q: Omit<PriceQuery, 'itemId' | 'qty'>): { value: number; entry: PriceEntry; fromPerMeter: boolean } | null {
  let bars = byFinish(cat.prices.filter((p) => p.itemId === profileId && p.unit === 'barra'), q.finish).list.filter((p) => p.barLength === barLength);
  if (q.paymentMethod) {
    const pm = bars.filter((b) => b.paymentMethod === q.paymentMethod);
    if (pm.length) bars = pm;
  }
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
