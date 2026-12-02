import type { Model } from '../../engine/model';
import { useStore } from '../../state/store';
import { useProject } from '../../state/useModel';
import type { PurchaseSettings } from '../../domain/types';
import { fmtMoney } from '../../catalog/pricing';
import { Field, NumInput, Switch, toast } from '../widgets';
import { useState } from 'react';

const COLORS = ['#4f9dff', '#ff9f43', '#2ecc71', '#e056fd', '#f9ca24', '#00cec9', '#ff6b6b', '#a29bfe', '#badc58', '#fd79a8'];
const STD = [1000, 1500, 2000, 3000, 4000, 6000];

export default function BarsTab({ model }: { model: Model }) {
  const project = useProject();
  const update = useStore((s) => s.updateProject);
  const addRemnants = useStore((s) => s.addRemnants);
  const removeRemnant = useStore((s) => s.removeRemnant);
  const inventory = useStore((s) => s.inventory);
  const catalog = useStore((s) => s.catalog);
  const pur = project.purchase;
  const setPur = (p: Partial<PurchaseSettings>) => update({ purchase: { ...pur, ...p } });
  const [custom, setCustom] = useState<number | null>(null);
  const plan = model.budget.purchase.plan;
  const alts = model.budget.purchase.alternatives;
  const cur = pur.currency;
  const lengths = [...new Set([...STD, ...pur.stockLengths])].sort((a, b) => a - b);

  const saveRemnants = () => {
    if (!plan) return;
    const profileOf = (memberId: string) => model.assembly.members.find((m) => m.id === memberId)?.profileId ?? '';
    const r = plan.bars
      .filter((b) => b.reusable && b.source === 'nueva')
      .map((b, i) => ({ id: `rem-${Date.now()}-${i}`, profileId: profileOf(b.pieces[0].memberId), length: Math.floor(b.waste), source: project.name, createdAt: new Date().toISOString() }));
    addRemnants(r);
    toast(`${r.length} sobrante(s) guardado(s) en inventario`);
  };

  return (
    <div className="cols" style={{ gridTemplateColumns: '260px 1fr 300px' }}>
      <div className="card">
        <h4>Longitudes comerciales</h4>
        {lengths.map((L) => (
          <div key={L} className="row" style={{ justifyContent: 'space-between' }}>
            <span className="mono">{L.toLocaleString('es-AR')} mm</span>
            <Switch on={pur.stockLengths.includes(L)} onChange={(on) => setPur({ stockLengths: on ? [...pur.stockLengths, L].sort((a, b) => a - b) : pur.stockLengths.filter((x) => x !== L) })} />
          </div>
        ))}
        <div className="row" style={{ marginTop: 6 }}>
          <NumInput value={custom} allowNull onChange={setCustom} unit="mm" width={110} />
          <button className="btn sm" disabled={!custom || custom < 100} onClick={() => custom && setPur({ stockLengths: [...new Set([...pur.stockLengths, custom])].sort((a, b) => a - b) })}>
            Agregar
          </button>
        </div>
        <h4 style={{ marginTop: 12 }}>Parámetros de corte</h4>
        <Field label="Espesor de sierra (kerf)">
          <NumInput value={pur.kerf} onChange={(v) => setPur({ kerf: v ?? 0 })} unit="mm" min={0} step={0.5} />
        </Field>
        <Field label="Despunte por barra">
          <NumInput value={pur.endTrim} onChange={(v) => setPur({ endTrim: v ?? 0 })} unit="mm" min={0} />
        </Field>
        <Field label="Sobremedida por pieza">
          <NumInput value={pur.tolerance} onChange={(v) => setPur({ tolerance: v ?? 0 })} unit="mm" min={0} step={0.5} />
        </Field>
        <Field label="Sobrante reutilizable ≥">
          <NumInput value={pur.minReusable} onChange={(v) => setPur({ minReusable: v ?? 0 })} unit="mm" min={0} />
        </Field>
        <Field label="Usar sobrantes del inventario">
          <Switch on={pur.useInventory} onChange={(v) => setPur({ useInventory: v })} />
        </Field>
      </div>

      <div>
        <div className="row" style={{ marginBottom: 6 }}>
          <strong>Distribución de cortes</strong>
          <span className="muted small">{plan?.strategy}</span>
          <span className="grow" />
          <span className="legend">
            <span>
              <i style={{ background: '#555' }} />
              despunte
            </span>
            <span>
              <i style={{ background: '#1d3d2a' }} />
              sobrante reutilizable
            </span>
            <span>
              <i style={{ background: '#331f1f' }} />
              desperdicio
            </span>
          </span>
        </div>
        {plan?.bars.map((b, i) => (
          <div key={i} className="bar-row">
            <span className="mono small">
              {b.source === 'sobrante' ? '♻ ' : ''}
              {b.stockLength.toLocaleString('es-AR')} mm
            </span>
            <div className="bar">
              <div className="trim" style={{ width: `${(pur.endTrim / b.stockLength) * 100}%` }} />
              {b.pieces.map((p, k) => (
                <div key={k} className="pc" title={`${p.memberId} · marca ${p.mark} · ${p.length} mm`} style={{ width: `${((p.length + pur.kerf) / b.stockLength) * 100}%`, background: COLORS[(p.mark.charCodeAt(0) - 65) % COLORS.length] }}>
                  {p.mark} {Math.round(p.length)}
                </div>
              ))}
              {b.reusable && <div className="reuse" style={{ width: `${(b.waste / b.stockLength) * 100}%` }} />}
            </div>
            <span className="mono small muted">
              sobra {Math.round(b.waste)} mm{b.cost != null && b.source === 'nueva' ? ` · ${fmtMoney(b.cost, cur)}` : ''}
            </span>
          </div>
        ))}
        {plan && plan.unplaced.length > 0 && <div className="note warn">Piezas que no entran en ninguna barra: {plan.unplaced.map((u) => `${u.memberId} (${u.length} mm)`).join(', ')}</div>}
        {plan && (
          <div className="row small" style={{ marginTop: 8, gap: 16 }}>
            <span>
              Comprado: <b className="mono">{(plan.boughtLength / 1000).toFixed(2)} m</b>
            </span>
            <span>
              Piezas: <b className="mono">{(plan.pieceLength / 1000).toFixed(2)} m</b>
            </span>
            <span>
              Desperdicio: <b className="mono">{(plan.waste / 1000).toFixed(2)} m ({plan.boughtLength ? ((plan.waste / plan.boughtLength) * 100).toFixed(1) : 0} %)</b>
            </span>
            <span>
              Reutilizable: <b className="mono">{(plan.reusableWaste / 1000).toFixed(2)} m</b>
            </span>
            <button className="btn sm" onClick={saveRemnants} disabled={!plan.bars.some((b) => b.reusable && b.source === 'nueva')}>
              Guardar sobrantes en inventario
            </button>
          </div>
        )}
        <div className="small muted" style={{ marginTop: 6 }}>
          Heurística First-Fit Decreasing con longitudes mixtas; elige la alternativa de menor costo (o menor longitud comprada si no hay precio). No garantiza el óptimo matemático.
        </div>
      </div>

      <div>
        <div className="card">
          <h4>Alternativas evaluadas</h4>
          <table className="t">
            <thead>
              <tr>
                <th>Estrategia</th>
                <th className="n">Barras</th>
                <th className="n">Desp.</th>
                <th className="n">Costo</th>
              </tr>
            </thead>
            <tbody>
              {alts.map((a, i) => (
                <tr key={i}>
                  <td className="small">{a.strategy}</td>
                  <td className="n">{a.bars.filter((b) => b.source === 'nueva').length}</td>
                  <td className="n">{(a.waste / 1000).toFixed(2)} m</td>
                  <td className="n">{a.unplaced.length ? 'no entra' : fmtMoney(a.cost, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card" style={{ marginTop: 10 }}>
          <h4>Inventario de sobrantes ({inventory.length})</h4>
          {inventory.length === 0 && <div className="small muted">Sin sobrantes guardados.</div>}
          {inventory.map((r) => (
            <div key={r.id} className="row small" style={{ justifyContent: 'space-between' }}>
              <span>
                <span className="mono">{r.length} mm</span> {catalog.profiles.find((p) => p.id === r.profileId)?.nominal} <span className="muted">· {r.source}</span>
              </span>
              <button className="btn sm danger" onClick={() => removeRemnant(r.id)}>
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
