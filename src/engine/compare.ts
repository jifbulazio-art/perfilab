import type { Catalog, Project, RemnantPiece } from '../domain/types';
import { resolvePrice } from '../catalog/pricing';
import { aggregateHardware } from './bom';
import { buildModel, type Model } from './model';
import { panelFace } from '../domain/geometry';
import { setPath } from '../typologies/types';
import { getTypology } from '../typologies/registry';

export interface SupplierRow {
  supplierId: string;
  name: string;
  total: number;
  priced: number;
  missing: number;
  missingNames: string[];
}

/** Costo de materiales por proveedor usando SÓLO precios de ese proveedor. */
export function supplierComparison(model: Model, cat: Catalog, project: Project): SupplierRow[] {
  const items: { id: string; qty: number; name: string }[] = [];
  for (const b of model.cutList.byProfile) items.push({ id: b.profileId, qty: b.meters, name: b.name });
  for (const [id, e] of aggregateHardware(model.assembly, cat)) items.push({ id, qty: e.qty, name: cat.components.find((c) => c.id === id)?.name ?? id });
  for (const pn of model.assembly.panels) items.push({ id: pn.materialId, qty: (panelFace(pn)[0] * panelFace(pn)[1]) / 1e6, name: pn.label });
  const suppliers = cat.suppliers.filter((s) => cat.prices.some((p) => p.supplierId === s.id));
  return suppliers
    .map((s) => {
      let total = 0;
      let priced = 0;
      const missingNames: string[] = [];
      for (const it of items) {
        const pr = resolvePrice(cat, { itemId: it.id, qty: it.qty, supplierId: s.id, strictSupplier: true, paymentMethod: project.purchase.paymentMethod, currency: project.purchase.currency, finish: String(project.params.finish ?? 'natural') });
        if (pr) {
          total += pr.total;
          priced++;
        } else missingNames.push(it.name);
      }
      return { supplierId: s.id, name: s.name, total, priced, missing: missingNames.length, missingNames };
    })
    .sort((a, b) => a.missing - b.missing || a.total - b.total);
}

export interface Sensitivity {
  label: string;
  available: boolean;
  deltaMeters: number;
  deltaCost: number;
  deltaPieces: number;
  newWarnings: number;
  note: string;
}

const cost = (m: Model) => m.budget.total;

/** Diferencias de longitud y costo al activar/desactivar refuerzos o cambiar perfil. */
export function sensitivity(base: Model, project: Project, cat: Catalog, inventory: RemnantPiece[]): Sensitivity[] {
  const typ = getTypology(project.typologyId);
  if (!typ.generate) return [];
  const out: Sensitivity[] = [];
  const errs = (m: Model) => m.warnings.filter((w) => w.severity === 'error').length;
  const variant = (label: string, mut: (p: Record<string, unknown>) => Record<string, unknown>, note = '') => {
    const p2: Project = { ...project, params: mut(project.params) };
    const m = buildModel(p2, cat, inventory);
    out.push({
      label,
      available: true,
      deltaMeters: m.cutList.totalMeters - base.cutList.totalMeters,
      deltaCost: cost(m) - cost(base),
      deltaPieces: m.cutList.pieces - base.cutList.pieces,
      newWarnings: errs(m) - errs(base),
      note,
    });
  };
  const pr = project.params as Record<string, Record<string, unknown>>;
  const lower = pr.lower ?? {};
  for (const [k, label] of [
    ['rear', 'larguero inferior trasero'],
    ['sides', 'travesaños inferiores laterales'],
    ['front', 'larguero inferior delantero'],
  ] as const) {
    const on = !!lower[k];
    variant(`${on ? 'Quitar' : 'Agregar'} ${label}`, (p) => setPath(p, `lower.${k}`, !on));
  }
  const ci = Number(project.params.crossIntermediate ?? 0);
  variant('+1 travesaño superior intermedio', (p) => setPath(p, 'crossIntermediate', ci + 1));
  if (ci > 0) variant('−1 travesaño superior intermedio', (p) => setPath(p, 'crossIntermediate', ci - 1));
  variant(`Cambiar a configuración ${project.params.assembly === 'B' ? 'A' : 'B'}`, (p) => setPath(p, 'assembly', project.params.assembly === 'B' ? 'A' : 'B'));
  const legsId = String((pr.profiles ?? {}).legs ?? '');
  for (const prof of cat.profiles) {
    if (prof.id === legsId) continue;
    variant(`Todo el bastidor en ${prof.nominal} (${prof.name.split('(')[0].trim()})`, (p) => setPath(setPath(setPath(setPath(p, 'profiles.legs', prof.id), 'profiles.rails', prof.id), 'profiles.cross', prof.id), 'profiles.lower', prof.id), 'Recalcula todas las longitudes entre perfiles.');
  }
  return out;
}
