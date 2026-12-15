import { useState } from 'react';
import type { Model } from '../../engine/model';
import { useStore } from '../../state/store';
import { useProject } from '../../state/useModel';
import type { PriceEntry } from '../../domain/types';
import { toast } from '../widgets';

/** ítems del presupuesto sin precio: se cargan acá mismo (quedan en el catálogo, para todos los diseños) */
export default function MissingPrices({ model }: { model: Model }) {
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  const setCatalog = useStore((s) => s.setCatalog);
  const update = useStore((s) => s.updateProject);
  const [vals, setVals] = useState<Record<string, string>>({});
  const missing = model.budget.lines.filter((l) => l.subtotal === null);
  if (!missing.length) return null;
  const cur = project.purchase.currency;
  const sup = project.purchase.preferredSupplierId ?? catalog.suppliers[0]?.id ?? 'propio';
  const save = (itemId: string, unit: string) => {
    const v = Number((vals[itemId] ?? '').replace(',', '.'));
    if (!(v > 0)) return toast('Escribí un precio mayor que cero.');
    if (itemId === 'servicio-perforacion') update({ purchase: { ...project.purchase, costPerHoleOverride: v } });
    else if (itemId === 'servicio-roscado') update({ purchase: { ...project.purchase, costPerThreadOverride: v } });
    else if (itemId === 'servicio-corte') update({ purchase: { ...project.purchase, costPerCutOverride: v } });
    else {
      const u: PriceEntry['unit'] = unit === 'm²' ? 'm2' : unit === 'm' ? 'm' : unit === 'barra' ? 'barra' : 'unidad';
      const entry: PriceEntry = { id: `pr-${Date.now().toString(36)}`, itemId, supplierId: sup, price: v, currency: cur, unit: u, barLength: null, packSize: null, finish: null, date: new Date().toISOString(), paymentMethod: '', minQty: 1, status: 'confirmado', url: '', notes: 'Cargado desde Presupuesto' };
      setCatalog({ ...catalog, prices: [...catalog.prices, entry] });
    }
    setVals((x) => ({ ...x, [itemId]: '' }));
  };
  return (
    <div className="card" style={{ marginBottom: 10 }}>
      <h4>Cargá los precios que faltan ({missing.length})</h4>
      <div className="small muted" style={{ marginBottom: 6 }}>
        Precio por unidad de venta, en {cur}{catalog.suppliers.find((s) => s.id === sup) ? `, del proveedor ${catalog.suppliers.find((s) => s.id === sup)!.name}` : ''}. Queda guardado en el catálogo y sirve para todos los diseños (también se edita en Catálogo → Precios).
      </div>
      <table className="t">
        <tbody>
          {missing.map((l) => (
            <tr key={l.ref + l.itemId}>
              <td>{l.description}</td>
              <td className="n small muted">
                {Math.round(l.qty * 100) / 100} {l.unit}
              </td>
              <td style={{ width: 170 }}>
                <div className="row" style={{ gap: 4 }}>
                  <input
                    className="inp num"
                    inputMode="decimal"
                    placeholder={`$ por ${l.unit === 'u' ? 'unidad' : l.unit}`}
                    value={vals[l.itemId] ?? ''}
                    onChange={(e) => setVals((x) => ({ ...x, [l.itemId]: e.target.value }))}
                    onKeyDown={(e) => e.key === 'Enter' && save(l.itemId, l.unit)}
                  />
                  <button className="btn sm" onClick={() => save(l.itemId, l.unit)}>
                    OK
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
