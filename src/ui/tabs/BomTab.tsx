import type { Model } from '../../engine/model';
import { quoteRequestText } from '../../engine/bom';
import { fmtMoney } from '../../catalog/pricing';
import { useProject } from '../../state/useModel';
import { download } from '../../export/exportRoot';
import { copyText, Status } from '../widgets';

export function bomCsv(model: Model): string {
  const rows = [['Ref', 'Categoría', 'Descripción', 'Medidas', 'Cantidad', 'Unidad', 'Material', 'Proveedor', 'Precio unitario', 'Subtotal', 'Estado', 'Fecha precio', 'Enlace', 'Nota']];
  for (const l of model.budget.lines) rows.push([l.ref, l.category, l.description, l.measures, String(l.qty).replace('.', ','), l.unit, l.material, l.supplier ?? '', l.unitPrice?.toFixed(2).replace('.', ',') ?? '', l.subtotal?.toFixed(2).replace('.', ',') ?? '', l.status, l.priceDate ?? '', l.url, l.note]);
  return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
}

export default function BomTab({ model }: { model: Model }) {
  const project = useProject();
  const b = model.budget;
  const cur = b.currency;
  return (
    <div>
      <div className="row" style={{ marginBottom: 6 }}>
        <strong>Listado de materiales (BOM)</strong>
        <span className="muted small">
          Perfiles como {project.purchase.profileMode === 'cortes' ? 'piezas cortadas a medida' : 'barras completas'} (cambiar en Presupuesto) · kits de escuadras expandidos
        </span>
        <span className="grow" />
        <button className="btn sm" onClick={() => copyText(quoteRequestText(project.name, b, model.cutList), 'Solicitud de cotización copiada')}>
          Copiar solicitud de cotización
        </button>
        <button className="btn sm" onClick={() => download(`${project.name} - BOM.csv`, '﻿' + bomCsv(model), 'text/csv')}>
          Exportar CSV
        </button>
      </div>
      <table className="t">
        <thead>
          <tr>
            <th>Ref</th>
            <th>Categoría</th>
            <th>Descripción</th>
            <th>Medidas</th>
            <th className="n">Cant.</th>
            <th>Material</th>
            <th>Proveedor</th>
            <th className="n">P. unitario</th>
            <th className="n">Subtotal</th>
            <th>Estado</th>
            <th>Nota</th>
          </tr>
        </thead>
        <tbody>
          {b.lines.map((l, i) => (
            <tr key={i}>
              <td className="pid">{l.ref}</td>
              <td className="muted">{l.category}</td>
              <td>
                {l.url ? (
                  <a href={l.url} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
                    {l.description} ↗
                  </a>
                ) : (
                  l.description
                )}
              </td>
              <td className="small muted">{l.measures}</td>
              <td className="n">
                {l.qty.toLocaleString('es-AR')} {l.unit}
              </td>
              <td className="small">{l.material}</td>
              <td className="small">{l.supplier ?? '—'}</td>
              <td className="n">{fmtMoney(l.unitPrice, cur)}</td>
              <td className="n">{fmtMoney(l.subtotal, cur)}</td>
              <td>
                <Status s={l.status} />
              </td>
              <td className="small muted">{l.note}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={8}>Subtotal materiales (sólo ítems con precio)</td>
            <td className="n">{fmtMoney(b.subtotal, cur)}</td>
            <td colSpan={2}>{b.missingPrices > 0 && <span className="st sin-precio">{b.missingPrices} sin precio</span>}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
