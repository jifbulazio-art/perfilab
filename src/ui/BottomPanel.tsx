import type { Model } from '../engine/model';
import { useStore, type BottomTab } from '../state/store';
import PartsTab from './tabs/PartsTab';
import BomTab from './tabs/BomTab';
import BudgetTab from './tabs/BudgetTab';
import BarsTab from './tabs/BarsTab';
import StructureTab from './tabs/StructureTab';
import CompareTab from './tabs/CompareTab';
import { fmtMoney } from '../catalog/pricing';
import { locateWarnings, spotFocus } from '../engine/warnLocate';

function WarningsTab({ model }: { model: Model }) {
  const order = { error: 0, advertencia: 1, info: 2 };
  const ws = [...model.warnings].sort((a, b) => order[a.severity] - order[b.severity]);
  const mark = useStore((s) => s.warnMark);
  const setMark = useStore((s) => s.setWarnMark);
  const markAll = useStore((s) => s.markAll);
  const setMarkAll = useStore((s) => s.setMarkAll);
  const idOf = (w: (typeof ws)[number]) => `${w.code}|${w.message}`;
  const pick = (w: (typeof ws)[number]) => {
    const id = idOf(w);
    if (mark?.id === id) return setMark(null);
    setMark({ id, refs: w.refs });
    const f = spotFocus(model, locateWarnings(model, [w]));
    if (f) useStore.getState().focusOn(f.center, f.radius);
  };
  const locatable = (w: (typeof ws)[number]) => w.refs.length > 0 && (locateWarnings(model, [w]).points.length > 0 || locateWarnings(model, [w]).members.length > 0);
  return (
    <div>
      {ws.length > 0 && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
          <button className={`btn small ${markAll ? 'on' : ''}`} onClick={() => setMarkAll(!markAll)} title="Muestra en el modelo dónde está cada error (rojo) y advertencia (naranja)">
            {markAll ? 'Ocultar marcas' : 'Marcar todos en el modelo'}
          </button>
          {mark && (
            <button className="btn small" onClick={() => setMark(null)}>
              Quitar marca
            </button>
          )}
          <span className="small muted">Clic en un error para verlo en el modelo.</span>
        </div>
      )}
      {ws.length === 0 && <div className="muted">Sin advertencias.</div>}
      {ws.map((w, i) => {
        const can = locatable(w);
        return (
          <div key={i} className={`warn-item ${w.severity} ${can ? 'clickable' : ''} ${mark?.id === idOf(w) ? 'active' : ''}`} onClick={can ? () => pick(w) : undefined} title={can ? 'Ver en el modelo' : undefined}>
            <span className="sev">{w.severity}</span>
            <span style={{ flex: 1 }}>{w.message}</span>
            {can && <span className="small muted">⌖ ver</span>}
          </div>
        );
      })}
      {model.assembly.notes.length > 0 && (
        <>
          <h4 className="muted" style={{ margin: '12px 0 6px' }}>
            Notas
          </h4>
          {model.assembly.notes.map((n, i) => (
            <div key={i} className="small muted">
              · {n}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export default function BottomPanel({ model }: { model: Model }) {
  const tab = useStore((s) => s.bottomTab);
  const setTab = useStore((s) => s.setBottomTab);
  const open = useStore((s) => s.bottomOpen);
  const toggle = useStore((s) => s.toggleBottom);
  const errors = model.warnings.filter((w) => w.severity === 'error').length;
  const warns = model.warnings.filter((w) => w.severity === 'advertencia').length;
  const tabs: [BottomTab, string][] = [
    ['piezas', 'Piezas y cortes'],
    ['bom', 'Materiales (BOM)'],
    ['presupuesto', 'Presupuesto'],
    ['barras', 'Optimización de barras'],
    ['estructura', 'Estructura'],
    ['comparar', 'Comparar'],
    ['advertencias', 'Advertencias'],
  ];
  return (
    <div className={`bottom ${open ? 'open' : 'closed'}`}>
      <div className="bottom-tabs">
        {tabs.map(([id, label]) => (
          <button key={id} className={`tab ${open && tab === id ? 'on' : ''}`} onClick={() => (open && tab === id ? toggle(false) : setTab(id))}>
            {label}
            {id === 'advertencias' && (
              <>
                {errors > 0 && <span className="badge err">{errors}</span>}
                {warns > 0 && <span className="badge warn">{warns}</span>}
              </>
            )}
          </button>
        ))}
        <span className="grow" />
        <span className="chip mono">
          {model.cutList.totalMeters.toFixed(2)} m · {fmtMoney(model.budget.total, model.budget.currency)}
          {model.budget.missingPrices > 0 ? ' (parcial)' : ''}
        </span>
        <button className="btn sm" onClick={() => toggle()}>
          {open ? '▾' : '▴'}
        </button>
      </div>
      {open && (
        <div className="bottom-body">
          {tab === 'piezas' && <PartsTab model={model} />}
          {tab === 'bom' && <BomTab model={model} />}
          {tab === 'presupuesto' && <BudgetTab model={model} />}
          {tab === 'barras' && <BarsTab model={model} />}
          {tab === 'estructura' && <StructureTab model={model} />}
          {tab === 'comparar' && <CompareTab model={model} />}
          {tab === 'advertencias' && <WarningsTab model={model} />}
        </div>
      )}
    </div>
  );
}
