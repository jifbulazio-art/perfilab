import type { Assembly, Catalog, Project, RemnantPiece, Warning } from '../domain/types';
import { buildAssembly } from './assembly';
import { buildCutList, type CutList } from './cutlist';
import { buildBudget, type Budget } from './bom';
import { analyzeStructure, type StructResult } from './structural';
import { getTypology } from '../typologies/registry';

export interface Model {
  assembly: Assembly;
  cutList: CutList;
  budget: Budget;
  structure: StructResult;
  warnings: Warning[];
}

/** Pipeline completo: todas las vistas (3D, planos, BOM, presupuesto,
 *  estructura) se derivan de este único resultado. */
export function buildModel(project: Project, catalog: Catalog, inventory: RemnantPiece[] = []): Model {
  const assembly = buildAssembly(project, catalog);
  const cutList = buildCutList(assembly, catalog);
  const budget = buildBudget(project, assembly, cutList, catalog, inventory);
  const structure = analyzeStructure(assembly, catalog, project.loads, project.params);
  const warnings: Warning[] = [...assembly.warnings];
  for (const v of budget.purchase.minLengthViolations) {
    warnings.push({ severity: 'advertencia', code: 'corte-minimo', message: `Marca ${v.mark}: ${v.length} mm es menor que el corte mínimo del proveedor (${v.min} mm).`, refs: [] });
  }
  for (const u of budget.purchase.plan?.unplaced ?? []) {
    warnings.push({ severity: 'error', code: 'pieza-larga', message: `${u.memberId} (${u.length} mm) no entra en ninguna barra comercial configurada.`, refs: [u.memberId] });
  }
  const shipSup = catalog.suppliers.find((s) => s.id === project.purchase.preferredSupplierId);
  if (shipSup?.maxShipLength) {
    const long = cutList.items.filter((i) => i.length > shipSup.maxShipLength!);
    if (long.length)
      warnings.push({ severity: 'info', code: 'envio-largo', message: `${shipSup.name}: piezas de más de ${shipSup.maxShipLength} mm (${long.map((i) => `marca ${i.mark} = ${i.length} mm`).join(', ')}) no entran en el envío estándar. Retiro en local u otro transporte.`, refs: [] });
  }
  if (budget.missingPrices) warnings.push({ severity: 'info', code: 'precios-faltantes', message: `${budget.missingPrices} ítems sin precio cargado: el total es parcial.`, refs: [] });
  return { assembly, cutList, budget, structure, warnings };
}

export function newProjectFromTypology(typologyId: string, name?: string): Project {
  const t = getTypology(typologyId);
  const now = new Date().toISOString();
  const id = `prj-${Math.random().toString(36).slice(2, 10)}`;
  return {
    id,
    name: name ?? `${t.name} ${new Date().toLocaleDateString('es-AR')}`,
    typologyId: t.id,
    // estructura en blanco: las patas arrancan crudas (sin pie); el pie se elige después en general o pata por pata
    params: t.blank ? { ...t.defaults(), footType: 'ninguno' } : t.defaults(),
    jointOverrides: {},
    removed: [],
    purchase: {
      preferredSupplierId: 'cncshop',
      paymentMethod: null,
      profileMode: 'cortes',
      stockLengths: [1000, 1500, 2000, 3000, 6000],
      kerf: 3,
      endTrim: 5,
      tolerance: 0,
      minReusable: 160,
      useInventory: false,
      shipping: 0,
      discountPct: 0,
      currency: 'ARS',
      costPerCutOverride: null,
      costPerHoleOverride: null,
      costPerThreadOverride: null,
    },
    loads: { distributedKg: 40, pointKg: 30, pointPosX: 0.5, persons: 0, personKg: 80, deflectionLimit: 300, ...(t.defaultLoads?.() ?? {}) },
    variantGroup: id,
    variantName: 'Base',
    ...(t.blank ? { frozen: true, extraMembers: [], extraPanels: [] } : {}),
    createdAt: now,
    updatedAt: now,
  };
}
