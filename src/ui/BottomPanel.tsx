import type { Model } from '../engine/model';
import { useStore, type BottomTab } from '../state/store';
import PartsTab from './tabs/PartsTab';
import BomTab from './tabs/BomTab';
import BudgetTab from './tabs/BudgetTab';
import BarsTab from './tabs/BarsTab';
import StructureTab from './tabs/StructureTab';
import CompareTab from './tabs/CompareTab';
import { fmtMoney } from '../catalog/pricing';

function WarningsTab({ model }: { model: Model }) {
  const order = { error: 0, advertencia: 1, info: 2 };
  const ws = [...model.warnings].sort((a, b) => order[a.severity] - order[b.severity]);
  return (
    <div>
      {ws.length === 0 && <div className="muted">Sin advertencias.</div>}
      {ws.map((w, i) => (
        <div key={i} className={`warn-item ${w.severity}`}>
          <span className="sev">{w.severity}</span>
          <span>{w.message}</span>
        </div>
      ))}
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
