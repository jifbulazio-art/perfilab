import { useMemo } from 'react';
import type { Model } from '../../engine/model';
import { buildModel } from '../../engine/model';
import { sensitivity } from '../../engine/compare';
import { fmtMoney } from '../../catalog/pricing';
import { useStore } from '../../state/store';
import { useProject } from '../../state/useModel';

export default function CompareTab({ model }: { model: Model }) {
  const project = useProject();
  const projects = useStore((s) => s.projects);
  const catalog = useStore((s) => s.catalog);
  const inventory = useStore((s) => s.inventory);
  const open = useStore((s) => s.openProject);
  const dup = useStore((s) => s.duplicateProject);
  const update = useStore((s) => s.updateProject);
  const variants = projects.filter((p) => p.variantGroup === project.variantGroup);
  const rows = useMemo(() => variants.map((v) => ({ v, m: v.id === project.id ? model : buildModel(v, catalog, inventory) })), [variants, model, catalog, inventory, project.id]);
  const sens = useMemo(() => sensitivity(model, project, catalog, inventory), [model, project, catalog, inventory]);
  const cur = project.purchase.currency;
  const sign = (v: number, f: (x: number) => string) => (v > 0 ? '+' : v < 0 ? '−' : '±') + f(Math.abs(v));
  return (
    <div className="cols c2">
      <div>
        <div className="row" style={{ marginBottom: 6 }}>
          <strong>Variantes de este diseño</strong>
          <span className="grow" />
          <input className="inp" style={{ width: 160 }} value={project.variantName} onChange={(e) => update({ variantName: e.target.value })} title="Nombre de la variante actual" />
          <button className="btn sm primary" onClick={() => dup(project.id, true)}>
            + Nueva variante
          </button>
        </div>
        <table className="t">
          <thead>
            <tr>
              <th>Variante</th>
              <th>Config.</th>
              <th className="n">Piezas</th>
              <th className="n">Perfil</th>
              <th className="n">Total</th>
              <th className="n">Sin precio</th>
              <th className="n">Errores</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ v, m }) => (
              <tr key={v.id} className={v.id === project.id ? 'sel' : ''} onClick={() => open(v.id)} style={{ cursor: 'pointer' }}>
                <td>{v.variantName}</td>
                <td className="small">
                  {String(v.params.assembly ?? '')} · {String(v.params.width)}×{String(v.params.depth)}×{String(v.params.height)}
                </td>
                <td className="n">{m.cutList.pieces}</td>
                <td className="n">{m.cutList.totalMeters.toFixed(2)} m</td>
                <td className="n">{fmtMoney(m.budget.total, cur)}</td>
                <td className="n">{m.budget.missingPrices}</td>
                <td className="n">{m.warnings.filter((w) => w.severity === 'error').length}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="small muted" style={{ marginTop: 6 }}>
          Clic en una fila para abrir la variante. Las variantes comparten grupo y se pueden modificar de forma independiente.
        </div>
      </div>
      <div>
        <strong>Impacto de cambios sobre el diseño actual</strong>
        <table className="t" style={{ marginTop: 6 }}>
          <thead>
            <tr>
              <th>Cambio</th>
              <th className="n">Δ piezas</th>
              <th className="n">Δ perfil</th>
              <th className="n">Δ costo</th>
              <th className="n">Δ errores</th>
            </tr>
          </thead>
          <tbody>
            {sens.map((s) => (
              <tr key={s.label} title={s.note}>
                <td className="small">{s.label}</td>
                <td className="n">{sign(s.deltaPieces, String)}</td>
                <td className="n">{sign(s.deltaMeters, (x) => x.toFixed(2) + ' m')}</td>
                <td className="n">{sign(s.deltaCost, (x) => fmtMoney(x, cur))}</td>
                <td className="n" style={{ color: s.newWarnings > 0 ? '#ff8a8a' : s.newWarnings < 0 ? '#2ecc71' : undefined }}>
                  {sign(s.newWarnings, String)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="small muted" style={{ marginTop: 6 }}>
          Δ costo usa el total del presupuesto (sólo ítems con precio). El costo de perfiles sin precio cargado aparece como 0.
        </div>
      </div>
    </div>
  );
}
