import { Fragment, useMemo, useState } from 'react';
import type { Model } from '../../engine/model';
import { fmtMoney } from '../../catalog/pricing';
import { catalogSeries, quoteInSeries } from '../../engine/seriesSwap';
import { useStore } from '../../state/store';
import { useProject } from '../../state/useModel';

/** "¿Y si fuera otro perfil?": el mismo armado presupuestado en cada serie (20, 30, 40). */
export default function SeriesCompare({ model }: { model: Model }) {
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  const inventory = useStore((s) => s.inventory);
  const [open, setOpen] = useState<string | null>(null);
  const b = model.budget;
  const cur = b.currency;
  const own = useMemo(() => {
    const ids = new Set(model.assembly.members.map((m) => m.profileId));
    return new Set(catalog.profiles.filter((p) => ids.has(p.id)).map((p) => p.series));
  }, [model, catalog]);
  const quotes = useMemo(
    () => catalogSeries(catalog).map((s) => ({ s, q: own.size === 1 && own.has(s) ? null : quoteInSeries(project, model.assembly, catalog, inventory, s) })),
    [project, model, catalog, inventory, own],
  );
  if (!model.assembly.members.length) return null;
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <h4>¿Y si fuera otro perfil?</h4>
      <div className="small muted" style={{ marginBottom: 6 }}>
        El mismo armado (mismas piezas, largos y uniones) con perfiles y herrajes de otra medida. Es un aproximado: no recalcula la estructura ni los milímetros que cambian en cada unión.
      </div>
      <table className="t">
        <thead>
          <tr>
            <th>Perfil</th>
            <th className="n">Total</th>
            <th className="n">Diferencia</th>
            <th />
            <th />
          </tr>
        </thead>
        <tbody>
          {quotes.map(({ s, q }) => {
            const mine = !q;
            const total = q ? q.budget.total : b.total;
            const diff = total - b.total;
            const missing = q ? q.budget.missingPrices : b.missingPrices;
            const est = q ? q.budget.lines.filter((l) => l.status === 'estimado' && l.category !== 'Cortes y mecanizados').length : 0;
            return (
              <Fragment key={s}>
                <tr style={mine ? { fontWeight: 600 } : undefined}>
                  <td>
                    Serie {s} ({s}×{s}){mine ? ' — tu diseño' : ''}
                  </td>
                  <td className="n">{fmtMoney(total, cur)}</td>
                  <td className="n" style={{ color: mine || Math.abs(diff) < 1 ? undefined : diff > 0 ? '#ff8a8a' : '#7fd88f' }}>
                    {mine ? '' : `${diff > 0 ? '+' : '−'}${fmtMoney(Math.abs(diff), cur)}${b.total > 0 ? ` (${diff > 0 ? '+' : '−'}${Math.abs((diff / b.total) * 100).toFixed(0)} %)` : ''}`}
                  </td>
                  <td className="small">
                    {missing > 0 && <span className="st sin-precio">{missing} sin precio</span>} {est > 0 && <span className="st estimado">{est} estimados</span>}
                  </td>
                  <td>{q && <button className="btn sm" onClick={() => setOpen(open === s ? null : s)}>{open === s ? 'ocultar' : 'qué cambia'}</button>}</td>
                </tr>
                {q && open === s && (
                  <tr>
                    <td colSpan={5} className="small">
                      {q.profiles.filter((x) => x.from.id !== x.to.id).map((x) => (
                        <div key={x.from.id}>
                          {x.from.name} → <b>{x.to.name}</b>
                        </div>
                      ))}
                      {q.items.map((x) => (
                        <div key={x.from}>
                          {catalog.components.find((c) => c.id === x.from)?.name ?? x.from} → <b>{catalog.components.find((c) => c.id === x.to)?.name ?? x.to}</b>
                        </div>
                      ))}
                      {q.kept.length > 0 && <div className="muted">Sin equivalente en {s}, quedan igual: {q.kept.map((id) => catalog.components.find((c) => c.id === id)?.name ?? id).join(', ')}</div>}
                      {b.byCategory.map((c) => {
                        const o = q.budget.byCategory.find((x) => x.category === c.category);
                        if (!o || Math.abs(o.total - c.total) < 1) return null;
                        return (
                          <div key={c.category} className="muted">
                            {c.category}: {fmtMoney(c.total, cur)} → {fmtMoney(o.total, cur)}
                          </div>
                        );
                      })}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
