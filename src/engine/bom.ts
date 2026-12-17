import { effLed } from './leds';
import { panelFace, panelThickness } from '../domain/geometry';
import type { Assembly, Catalog, ComponentItem, DataStatus, Project, RemnantPiece } from '../domain/types';
import { fmtMoney, resolveBarPrice, resolvePrice } from '../catalog/pricing';
import type { CutList } from './cutlist';
import { optimizeCuts, type OptPiece, type OptPlan } from './optimizer';

// ============================================================================
// Listado de materiales (BOM) y presupuesto. Ningún precio se inventa: los
// ítems sin precio en el catálogo se muestran como "sin precio" y se cuentan.
// ============================================================================

export type BomCategory = 'Perfiles' | 'Uniones' | 'Tornillería' | 'Accesorios' | 'Iluminación' | 'Superficie' | 'Cortes y mecanizados';
export const BOM_CATEGORIES: BomCategory[] = ['Perfiles', 'Uniones', 'Tornillería', 'Accesorios', 'Iluminación', 'Superficie', 'Cortes y mecanizados'];

export interface BomLine {
  ref: string;
  itemId: string;
  category: BomCategory;
  description: string;
  measures: string;
  qty: number;
  unit: string;
  material: string;
  supplier: string | null;
  unitPrice: number | null;
  subtotal: number | null;
  status: DataStatus | 'sin-precio';
  url: string;
  priceDate: string | null;
  note: string;
}

export interface ProfilePurchase {
  mode: 'cortes' | 'barras';
  cutCost: number | null; // piezas cortadas a medida
  cutServiceCost: number | null;
  barCost: number | null; // barras completas
  plan: OptPlan | null;
  alternatives: OptPlan[];
  missing: string[];
  minLengthViolations: { mark: string; length: number; min: number }[];
}

export interface Budget {
  lines: BomLine[];
  byCategory: { category: BomCategory; total: number; missing: number; lines: number }[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  missingPrices: number;
  estimatedLines: number;
  publishedLines: number;
  confirmedLines: number;
  purchase: ProfilePurchase;
  currency: Project['purchase']['currency'];
}

const CAT_OF: Record<ComponentItem['category'], BomCategory> = {
  escuadra: 'Uniones',
  conector: 'Uniones',
  tornillo: 'Tornillería',
  tuerca: 'Tornillería',
  nivelador: 'Accesorios',
  tapa: 'Accesorios',
  cubreranura: 'Accesorios',
  'fijacion-tablero': 'Accesorios',
  'apoyo-vidrio': 'Accesorios',
  burlete: 'Accesorios',
  'riel-cajon': 'Accesorios',
  otro: 'Accesorios',
};

/** Expande kits y agrupa herrajes por ítem. */
export function aggregateHardware(asm: Assembly, cat: Catalog): Map<string, { qty: number; reasons: Set<string> }> {
  const out = new Map<string, { qty: number; reasons: Set<string> }>();
  const push = (id: string, qty: number, reason: string, depth = 0) => {
    const e = out.get(id) ?? { qty: 0, reasons: new Set<string>() };
    e.qty += qty;
    e.reasons.add(reason);
    out.set(id, e);
    const item = cat.components.find((c) => c.id === id);
    if (item && depth < 3) for (const k of item.kit) push(k.itemId, k.qty * qty, `kit de ${item.name}`, depth + 1);
  };
  for (const h of asm.hardware) push(h.itemId, h.qty, h.reason.replace(/ P\d+.*$/, '').replace(/ U\d+.*$/, ''));
  return out;
}

export function buildBudget(project: Project, asm: Assembly, cl: CutList, cat: Catalog, inventory: RemnantPiece[]): Budget {
  const pur = project.purchase;
  const cur = pur.currency;
  const lines: BomLine[] = [];
  const sup = (id: string | null | undefined) => cat.suppliers.find((s) => s.id === id) ?? null;
  const prefSup = sup(pur.preferredSupplierId);
  const q = { supplierId: pur.preferredSupplierId, currency: cur };
  const finish = String(project.params.finish ?? 'natural');
  const qp = { ...q, finish };

  // ---------------------------------------------------------------- perfiles
  const missing: string[] = [];
  let cutCost: number | null = 0;
  const pieceLines: BomLine[] = [];
  for (const it of cl.items) {
    const meters = (it.length * it.qty) / 1000;
    const pr = resolvePrice(cat, { ...qp, itemId: it.profileId, qty: meters });
    if (!pr && !missing.includes(it.profileName)) missing.push(it.profileName);
    const unitPrice = pr ? (pr.unitPrice * it.length) / 1000 : null;
    if (unitPrice === null) cutCost = null;
    else if (cutCost !== null) cutCost += unitPrice * it.qty;
    pieceLines.push({
      ref: `${it.mark}`,
      itemId: it.profileId,
      category: 'Perfiles',
      description: `Perfil ${it.nominal} cortado — ${it.memberIds.join(', ')}`,
      measures: `${it.length.toLocaleString('es-AR')} mm`,
      qty: it.qty,
      unit: 'u',
      material: it.profileName,
      supplier: pr ? sup(pr.entry.supplierId)?.name ?? null : null,
      unitPrice,
      subtotal: unitPrice === null ? null : unitPrice * it.qty,
      status: pr ? pr.entry.status : 'sin-precio',
      url: pr?.entry.url ?? '',
      priceDate: pr?.entry.date ?? null,
      note: pr ? `${pr.unitPrice.toLocaleString('es-AR', { maximumFractionDigits: 2 })} / m${pr.entry.finish ? ` (${pr.entry.finish})` : ''}${pr.finishFallback ? (finish === 'pintado' ? ' · perfil natural; pintura no incluida' : ' · sin precio para el acabado elegido: se usa el natural') : ''}` : 'Cargar precio por metro en el catálogo',
    });
  }

  // servicio de corte del proveedor
  const cutSupplier = prefSup ?? sup(cat.prices.find((p) => cl.items.some((i) => i.profileId === p.itemId))?.supplierId);
  // costo por pieza: reglas por serie del proveedor (p. ej. 2020/2040 cobran los tramos < 1 m) o costo fijo
  const pieceCut = (nominal: string, length: number): number | null => {
    if (pur.costPerCutOverride != null) return pur.costPerCutOverride;
    const rule = cutSupplier?.cutService.rules?.find((r) => r.nominals.includes(nominal));
    if (rule) return rule.underLength == null || length < rule.underLength - 1e-6 ? rule.cost : 0;
    return cutSupplier?.cutService.costPerCut ?? null;
  };
  let cutServiceCost: number | null = 0;
  let charged = 0;
  const cutDetail = new Map<string, { n: number; cost: number }>();
  for (const it of cl.items) {
    const c = pieceCut(it.nominal, it.length);
    if (c === null) {
      cutServiceCost = null;
      break;
    }
    cutServiceCost += c * it.qty;
    if (c > 0) {
      charged += it.qty;
      const d = cutDetail.get(it.nominal) ?? { n: 0, cost: 0 };
      d.n += it.qty;
      d.cost += c * it.qty;
      cutDetail.set(it.nominal, d);
    }
  }
  const costPerCut = cutServiceCost === null ? null : charged ? cutServiceCost / charged : 0;
  const cutRules = pur.costPerCutOverride == null ? cutSupplier?.cutService.rules : undefined;
  const cutNote = cutServiceCost === null
    ? 'Costo por corte no informado (puede estar incluido en el precio por metro)'
    : cutRules?.length
      ? [
          ...cutRules.map((r) => `${r.nominals.join('/')}: ${r.cost ? `${fmtMoney(r.cost, 'ARS')} por tramo${r.underLength ? ` menor a ${r.underLength.toLocaleString('es-AR')} mm` : ''}` : 'sin cargo'}`),
          charged ? `se cobran ${[...cutDetail.entries()].map(([k, d]) => `${d.n} de ${k}`).join(', ')}` : 'ninguna pieza con cargo',
        ].join(' · ')
      : '';
  const minLen = cutSupplier?.cutService.minLength ?? null;
  const minLengthViolations = minLen ? cl.items.filter((i) => i.length < minLen).map((i) => ({ mark: i.mark, length: i.length, min: minLen })) : [];

  // optimización de barras (por perfil)
  let barCost: number | null = 0;
  let plan: OptPlan | null = null;
  const alternatives: OptPlan[] = [];
  const barLines: BomLine[] = [];
  for (const bp of cl.byProfile) {
    const pieces: OptPiece[] = cl.items.filter((i) => i.profileId === bp.profileId).flatMap((i) => i.memberIds.map((id) => ({ mark: i.mark, length: i.length + pur.tolerance, memberId: id })));
    const prof = cat.profiles.find((p) => p.id === bp.profileId)!;
    const stock = pur.stockLengths.length ? pur.stockLengths : prof.stockLengths;
    const remn = pur.useInventory ? inventory.filter((r) => r.profileId === bp.profileId) : [];
    const priceFn = (L: number) => resolveBarPrice(cat, bp.profileId, L, qp)?.value ?? null;
    const res = optimizeCuts(pieces, { stockLengths: stock, kerf: pur.kerf, endTrim: pur.endTrim, minReusable: pur.minReusable }, priceFn, remn);
    plan = plan ? mergePlans(plan, res.best) : res.best;
    alternatives.push(...res.alternatives.map((a) => ({ ...a, strategy: `${prof.nominal}: ${a.strategy}` })));
    if (res.best.cost === null) barCost = null;
    else if (barCost !== null) barCost += res.best.cost;
    const counts = new Map<number, number>();
    for (const b of res.best.bars.filter((x) => x.source === 'nueva')) counts.set(b.stockLength, (counts.get(b.stockLength) ?? 0) + 1);
    for (const [L, n] of counts) {
      const bpz = resolveBarPrice(cat, bp.profileId, L, qp);
      barLines.push({
        ref: `B${L}`,
        itemId: bp.profileId,
        category: 'Perfiles',
        description: `Barra ${prof.nominal} ${L} mm`,
        measures: `${L.toLocaleString('es-AR')} mm`,
        qty: n,
        unit: 'barra',
        material: prof.name,
        supplier: bpz ? sup(bpz.entry.supplierId)?.name ?? null : null,
        unitPrice: bpz?.value ?? null,
        subtotal: bpz ? bpz.value * n : null,
        status: bpz ? bpz.entry.status : 'sin-precio',
        url: bpz?.entry.url ?? '',
        priceDate: bpz?.entry.date ?? null,
        note: bpz?.fromPerMeter ? 'Proporcional al precio por metro' : bpz ? 'Tramo publicado' : '',
      });
    }
  }
  lines.push(...(pur.profileMode === 'cortes' ? pieceLines : barLines));

  // ---------------------------------------------------------------- herrajes
  const hw = aggregateHardware(asm, cat);
  const hwLines: BomLine[] = [];
  for (const [id, e] of hw) {
    const item = cat.components.find((c) => c.id === id);
    if (!item) continue;
    const qty = item.unit === 'm' ? Math.round(e.qty * 100) / 100 : e.qty;
    const pr = resolvePrice(cat, { ...q, itemId: id, qty });
    hwLines.push({
      ref: '',
      itemId: id,
      category: CAT_OF[item.category],
      description: item.name,
      measures: [item.thread, item.length ? `L=${item.length}` : null, item.standard].filter(Boolean).join(' · '),
      qty,
      unit: item.unit === 'm' ? 'm' : 'u',
      material: item.material,
      supplier: pr ? sup(pr.entry.supplierId)?.name ?? null : null,
      unitPrice: pr?.unitPrice ?? null,
      subtotal: pr ? pr.total : null,
      status: pr ? pr.entry.status : 'sin-precio',
      url: pr?.entry.url ?? '',
      priceDate: pr?.entry.date ?? null,
      note: [
        pr?.breakdown ? `Compra: ${pr.breakdown}${pr.buyQty > qty ? ` (sobran ${Math.round((pr.buyQty - qty) * 100) / 100})` : ''}` : pr?.entry.packSize ? `Compra: ${pr.buyQty / pr.entry.packSize} pack × ${pr.entry.packSize}${pr.buyQty > qty ? ` (sobran ${Math.round((pr.buyQty - qty) * 100) / 100})` : ''}` : null,
        !pr ? (item.notes || 'Sin precio cargado') : null,
        [...e.reasons].slice(0, 2).join('; '),
      ].filter(Boolean).join(' · '),
    });
  }
  hwLines.sort((a, b) => BOM_CATEGORIES.indexOf(a.category) - BOM_CATEGORIES.indexOf(b.category) || a.description.localeCompare(b.description));
  lines.push(...hwLines);

  // ------------------------------------------------------------ iluminación
  // tiras LED y difusores, en metros (con su precio si está en el catálogo como 'tira-led' / 'difusor-led')
  const leds = (project.leds ?? []).filter((l) => asm.members.some((m) => m.key === l.member)).map((l) => effLed(l, asm.members.find((m) => m.key === l.member)!.length));
  if (leds.length) {
    const groups = new Map<string, { m: number; n: number; desc: string }>();
    const diffs = new Map<string, { m: number; n: number }>();
    for (const l of leds) {
      const mem = asm.members.find((m) => m.key === l.member)!;
      const len = Math.max(0, Math.min(mem.length, Math.max(l.from, l.to)) - Math.max(0, Math.min(l.from, l.to)));
      const kind = l.color.kind === 'rgb' ? 'RGB' : `${l.color.kelvin} K`;
      const key = `${kind} · ${l.width} mm`;
      const g = groups.get(key) ?? { m: 0, n: 0, desc: `Tira LED ${kind}, ${l.width} mm de ancho` };
      g.m += len / 1000;
      g.n++;
      groups.set(key, g);
      if (l.diffuser) {
        const dl = Math.max(0, Math.min(mem.length, l.diffTo ?? l.to) - Math.max(0, l.diffFrom ?? l.from));
        const dk = l.diffuserType ?? 'opal';
        const d = diffs.get(dk) ?? { m: 0, n: 0 };
        d.m += dl / 1000;
        d.n++;
        diffs.set(dk, d);
      }
    }
    let k = 1;
    const push = (itemId: string, description: string, qtyM: number, n: number, note: string) => {
      const qty = Math.round(qtyM * 100) / 100;
      const pr = resolvePrice(cat, { ...q, itemId, qty });
      lines.push({ ref: `L${k++}`, itemId, category: 'Iluminación', description, measures: `${n} tramo${n > 1 ? 's' : ''}`, qty, unit: 'm', material: '', supplier: pr ? sup(pr.entry.supplierId)?.name ?? null : null, unitPrice: pr?.unitPrice ?? null, subtotal: pr ? pr.total : null, status: pr ? pr.entry.status : 'sin-precio', url: pr?.entry.url ?? '', priceDate: pr?.entry.date ?? null, note });
    };
    for (const g of groups.values()) push('tira-led', g.desc, g.m, g.n, 'Pegada al fondo de la canaleta. Sumar fuente y cableado.');
    for (const [t, d] of diffs) push('difusor-led', `Difusor ${t} para canaleta`, d.m, d.n, 'Por dentro de la canaleta, cerca de la boca.');
  }

  // --------------------------------------------------------------- superficie
  for (const pn of asm.panels) {
    const mat = cat.surfaces.find((s) => s.id === pn.materialId);
    const cut: [number, number] = pn.inset ? pn.inset.cutSize : pn.cut ?? panelFace(pn);
    const area = (cut[0] * cut[1]) / 1e6;
    const pr = resolvePrice(cat, { ...q, itemId: pn.materialId, qty: area });
    const r1 = (v: number) => Math.round(v * 10) / 10;
    const lk = pn.look;
    const finishTxt = [
      lk.face.type === 'chapa' ? `enchapado ${lk.face.species}` : lk.face.type === 'melamina' ? 'melamina' : lk.face.type === 'fenolico' ? 'film fenólico' : null,
      lk.edge.type === 'tapacanto-madera' ? `tapacanto ${lk.edge.species}` : lk.edge.type === 'tapacanto-melamina' ? 'tapacanto melamínico' : 'cantos a la vista',
      lk.coat ? `laca/barniz ${lk.coat}` : null,
    ].filter(Boolean).join(', ').replace(/-negro/g, ' teñido negro');
    const insetTxt = pn.inset ? `Calado perimetral: lengüeta ${r1(pn.inset.tongueThickness)} × ${r1(pn.inset.tongueDepth)} mm (rebaje ${r1(pn.inset.rebateTop)} arriba / ${r1(pn.inset.rebateBottom)} abajo), continua en todo el perímetro.` : '';
    lines.push({
      ref: pn.id,
      itemId: pn.materialId,
      category: 'Superficie',
      description: pn.label,
      measures: `corte ${r1(cut[0])} × ${r1(cut[1])} × ${r1(panelThickness(pn))} mm`,
      qty: Math.round(area * 1000) / 1000,
      unit: 'm²',
      material: mat?.name ?? pn.materialId,
      supplier: pr ? sup(pr.entry.supplierId)?.name ?? null : null,
      unitPrice: pr?.unitPrice ?? null,
      subtotal: pr ? pr.unitPrice * area : null,
      status: pr ? pr.entry.status : 'sin-precio',
      url: pr?.entry.url ?? '',
      priceDate: pr?.entry.date ?? null,
      note: [...(pn.works ?? []), finishTxt, insetTxt, pn.normal ? `tabla parada; veta a lo largo del lado mayor (${r1(Math.max(...panelFace(pn)))} mm)` : `veta ${(pn.grain ?? (pn.size[0] >= pn.size[1] ? 'x' : 'y')) === 'x' ? 'a lo ancho (' + r1(pn.size[0]) + ' mm)' : 'a lo profundo (' + r1(pn.size[1]) + ' mm)'}`, pn.shapeNote ? `${pn.shapeNote} (medida = rectángulo que la contiene)` : pn.outline ? `forma libre de ${pn.outline.length} lados (medida = rectángulo que la contiene)` : '', pn.notches?.length ? `${pn.notches.length} recorte(s) para perfiles` : '', pr ? '' : 'Precio del tablero pendiente (se verá más adelante).'].filter(Boolean).join(' · '),
    });
  }

  // ------------------------------------------------------ cortes / mecanizados
  if (pur.profileMode === 'cortes') {
    lines.push({
      ref: 'S1',
      itemId: 'servicio-corte',
      category: 'Cortes y mecanizados',
      description: `Cortes a medida${cutSupplier ? ` (${cutSupplier.name})` : ''}`,
      measures: `tolerancia ${cutSupplier?.cutService.tolerance != null ? `±${cutSupplier.cutService.tolerance} mm` : 's/d'}`,
      qty: cutRules?.length ? charged : cl.pieces,
      unit: 'corte',
      material: '',
      supplier: cutSupplier?.name ?? null,
      unitPrice: costPerCut,
      subtotal: cutServiceCost,
      status: costPerCut === null ? 'sin-precio' : 'estimado',
      url: cutSupplier?.url ?? '',
      priceDate: null,
      note: cutNote,
    });
  }
  const costHole = pur.costPerHoleOverride ?? cutSupplier?.machiningCostPerHole ?? null;
  const costThread = pur.costPerThreadOverride ?? cutSupplier?.tappingCostPerThread ?? null;
  if (cl.holes) {
    lines.push({ ref: 'S2', itemId: 'servicio-perforacion', category: 'Cortes y mecanizados', description: 'Perforaciones (pasantes / acceso)', measures: '', qty: cl.holes, unit: 'perf.', material: '', supplier: null, unitPrice: costHole, subtotal: costHole === null ? null : costHole * cl.holes, status: costHole === null ? 'sin-precio' : 'estimado', url: '', priceDate: null, note: costHole === null ? 'Sin costo informado (¿mecanizado propio?)' : '' });
  }
  if (cl.threads) {
    lines.push({ ref: 'S3', itemId: 'servicio-roscado', category: 'Cortes y mecanizados', description: 'Roscados de extremo', measures: '', qty: cl.threads, unit: 'rosca', material: '', supplier: null, unitPrice: costThread, subtotal: costThread === null ? null : costThread * cl.threads, status: costThread === null ? 'sin-precio' : 'estimado', url: '', priceDate: null, note: costThread === null ? 'Sin costo informado (¿roscado propio?)' : '' });
  }

  // ------------------------------------------------------------- referencias
  let n = 0;
  for (const l of lines) if (!l.ref) l.ref = `H${String(++n).padStart(2, '0')}`;

  const byCategory = BOM_CATEGORIES.map((c) => {
    const ls = lines.filter((l) => l.category === c);
    return { category: c, total: ls.reduce((s, l) => s + (l.subtotal ?? 0), 0), missing: ls.filter((l) => l.subtotal === null).length, lines: ls.length };
  }).filter((c) => c.lines > 0);
  const subtotal = lines.reduce((s, l) => s + (l.subtotal ?? 0), 0);
  const discount = (subtotal * (pur.discountPct || 0)) / 100;
  const shipping = pur.shipping || 0;

  return {
    lines,
    byCategory,
    subtotal,
    discount,
    shipping,
    total: subtotal - discount + shipping,
    missingPrices: lines.filter((l) => l.subtotal === null).length,
    estimatedLines: lines.filter((l) => l.status === 'estimado').length,
    publishedLines: lines.filter((l) => l.status === 'publicado').length,
    confirmedLines: lines.filter((l) => l.status === 'confirmado').length,
    purchase: { mode: pur.profileMode, cutCost, cutServiceCost, barCost, plan, alternatives, missing, minLengthViolations },
    currency: cur,
  };
}

function mergePlans(a: OptPlan, b: OptPlan): OptPlan {
  return {
    strategy: `${a.strategy} | ${b.strategy}`,
    bars: [...a.bars, ...b.bars],
    unplaced: [...a.unplaced, ...b.unplaced],
    boughtLength: a.boughtLength + b.boughtLength,
    pieceLength: a.pieceLength + b.pieceLength,
    waste: a.waste + b.waste,
    reusableWaste: a.reusableWaste + b.reusableWaste,
    cost: a.cost === null || b.cost === null ? null : a.cost + b.cost,
  };
}

/** Texto plano para pedir cotización a un proveedor. */
export function quoteRequestText(projectName: string, b: Budget, cl: CutList): string {
  const out: string[] = [];
  out.push(`Solicitud de cotización — ${projectName}`);
  out.push('');
  out.push('PERFILES (corte a medida):');
  for (const it of cl.items) out.push(`  ${it.qty} × ${it.nominal} (${it.profileName}) — ${it.length.toLocaleString('es-AR')} mm   [marca ${it.mark}]`);
  out.push(`  Total: ${cl.totalMeters.toFixed(2)} m en ${cl.pieces} piezas.`);
  out.push('');
  out.push('ACCESORIOS Y TORNILLERÍA:');
  for (const l of b.lines.filter((x) => x.category !== 'Perfiles' && x.category !== 'Cortes y mecanizados' && x.category !== 'Superficie')) out.push(`  ${l.qty} ${l.unit} × ${l.description}${l.measures ? ` (${l.measures})` : ''}`);
  out.push('');
  out.push('Por favor indicar precio unitario, forma de pago, disponibilidad y costo de corte / envío.');
  return out.join('\n');
}
