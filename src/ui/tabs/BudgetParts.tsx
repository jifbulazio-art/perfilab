import { useMemo, useState } from 'react';
import type { Model } from '../../engine/model';
import { buildModel } from '../../engine/model';
import { pieceOf, piecesBounds, subProject } from '../../engine/budgetSplit';
import { fmtMoney } from '../../catalog/pricing';
import { useStore } from '../../state/store';
import { useProject } from '../../state/useModel';
import type { BudgetPart } from '../../domain/types';
import { pickedKeys } from '../SelectionTools';
import { toast } from '../widgets';

/** todas las piezas del modelo, como claves de pieza */
const allPieces = (m: Model) => [...new Set([...m.assembly.members.map((x) => x.key), ...m.assembly.panels.map((x) => pieceOf(x.key))])];

/** modelo de un presupuesto separado (sólo sus piezas) */
export function usePartModels(model: Model) {
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  const inventory = useStore((s) => s.inventory);
  return useMemo(() => {
    const out = new Map<string, Model>();
    for (const b of project.budgets ?? []) {
      try {
        out.set(b.id, buildModel(subProject(project, b.keys, model.assembly), catalog, inventory));
      } catch (e) {
        console.error('PerfiLab: presupuesto separado', e);
      }
    }
    return out;
  }, [project, catalog, inventory, model]);
}

/** marca en el 3D las piezas de un presupuesto y encuadra la cámara */
export function showPart(model: Model, b: BudgetPart) {
  const st = useStore.getState();
  const ks = new Set(b.keys.map(pieceOf));
  const keys = [...model.assembly.members.map((x) => x.key), ...model.assembly.panels.map((x) => x.key)].filter((k) => ks.has(pieceOf(k)));
  if (!keys.length) return toast('Ese presupuesto no tiene piezas en el modelo.');
  const last = keys[keys.length - 1];
  useStore.setState({
    multi: keys.length > 1 ? keys : [],
    selection: {
      kind: last.startsWith('tabla') || last.startsWith('cajon-') ? 'panel' : 'member',
      key: last,
    },
    moveMode: false,
  });
  const bb = piecesBounds(model.assembly, st.catalog, keys);
  if (bb) st.focusOn(bb.center, Math.max(200, bb.radius));
}

export default function BudgetParts({ model, parts }: { model: Model; parts: Map<string, Model> }) {
  const project = useProject();
  const update = useStore((s) => s.updateProject);
  const view = useStore((s) => s.budgetView);
  const setView = useStore((s) => s.setBudgetView);
  const multi = useStore((s) => s.multi);
  const selection = useStore((s) => s.selection);
  const [editing, setEditing] = useState<string | null>(null);
  const budgets = project.budgets ?? [];
  const cur = model.budget.currency;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const picked = useMemo(() => pickedKeys().map(pieceOf), [multi, selection]);
  const nPicked = new Set(picked).size;
  const setBudgets = (bs: BudgetPart[]) => update({ budgets: bs });
  const all = allPieces(model);
  const assigned = new Set(budgets.flatMap((b) => b.keys.map(pieceOf)));
  const loose = budgets.length ? all.filter((k) => !assigned.has(k)) : [];

  const create = () => {
    if (!nPicked) return toast('Primero seleccioná las piezas del mueble (Shift+clic o recuadro).');
    const id = Math.random().toString(36).slice(2, 8);
    const keys = [...new Set(picked)];
    // una pieza va en un solo presupuesto: se saca de los otros
    setBudgets([
      ...budgets.map((b) => ({
        ...b,
        keys: b.keys.filter((k) => !keys.includes(pieceOf(k))),
      })),
      { id, name: `Mueble ${budgets.length + 1}`, keys },
    ]);
    setView(id);
    toast(`Presupuesto separado con ${keys.length} piezas.`);
  };
  const refresh = (b: BudgetPart) => {
    if (!nPicked) return toast('Seleccioná las piezas del mueble primero.');
    const keys = [...new Set(picked)];
    setBudgets(budgets.map((x) => (x.id === b.id ? { ...x, keys } : { ...x, keys: x.keys.filter((k) => !keys.includes(pieceOf(k))) })));
    toast(`"${b.name}" ahora tiene ${keys.length} piezas.`);
  };
  const remove = (b: BudgetPart) => {
    setBudgets(budgets.filter((x) => x.id !== b.id));
    if (view === b.id) setView(null);
  };
  const pick = (b: BudgetPart) => {
    setView(b.id);
    showPart(model, b);
  };

  return (
    <div className="card bparts">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
        <h4 style={{ margin: 0 }}>Presupuestos</h4>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {budgets.length > 1 && (
            <button className="btn sm danger" onClick={() => confirm('¿Borrar todos los presupuestos por mueble? (las piezas no se tocan; «Todo junto» sigue)') && (setBudgets([]), setView(null))}>
              Borrar todos
            </button>
          )}
          <button className="btn sm" onClick={create} title="Elegí en el 3D todas las piezas de un mueble (Shift+clic o recuadro) y apretá acá">
            + Presupuesto con lo seleccionado
            {nPicked ? ` (${nPicked} piezas)` : ''}
          </button>
        </div>
      </div>
      {
        <div className="bpart-list">
          <button className={`bpart ${view === null || !budgets.length ? 'on' : ''}`} onClick={() => setView(null)} title="Todo lo que hay en el archivo (siempre automático)">
            <span className="bpart-n">Todo junto</span>
            <span className="small muted">{all.length} piezas</span>
            <b className="mono">{fmtMoney(model.budget.total, cur)}</b>
          </button>
          {budgets.map((b) => {
            const m = parts.get(b.id);
            const n = new Set(b.keys.map(pieceOf)).size;
            return (
              <div key={b.id} className={`bpart ${view === b.id ? 'on' : ''}`} onClick={() => pick(b)} title="Clic: ver este presupuesto y marcar sus piezas en el 3D">
                {editing === b.id ? (
                  <input
                    className="inp bpart-n"
                    autoFocus
                    defaultValue={b.name}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v) setBudgets(budgets.map((x) => (x.id === b.id ? { ...x, name: v } : x)));
                      setEditing(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      if (e.key === 'Escape') setEditing(null);
                      e.stopPropagation();
                    }}
                  />
                ) : (
                  <span
                    className="bpart-n"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditing(b.id);
                    }}
                    title="Doble clic para cambiar el nombre"
                  >
                    {b.name}
                  </span>
                )}
                <span className="small muted">{n} piezas</span>
                <b className="mono">{m ? fmtMoney(m.budget.total, cur) : '—'}</b>
                <button
                  className="bpart-x"
                  title="Borrar este presupuesto (las piezas no se tocan)"
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(b);
                  }}
                >
                  ✕
                </button>
                {view === b.id && (
                  <span className="bpart-act" onClick={(e) => e.stopPropagation()}>
                    <button className="btn sm" onClick={() => showPart(model, b)} title="Marcar sus piezas en el 3D">
                      Ver en 3D
                    </button>
                    <button className="btn sm" onClick={() => setEditing(b.id)}>
                      Renombrar
                    </button>
                    <button className="btn sm" onClick={() => refresh(b)} title="Reemplaza sus piezas por las que están seleccionadas ahora">
                      Usar la selección{nPicked ? ` (${nPicked})` : ''}
                    </button>
                    <button className="btn sm danger" onClick={() => remove(b)}>
                      Borrar
                    </button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      }
      {!budgets.length && (
        <div className="small muted" style={{ marginTop: 6 }}>
          «Todo junto» es el presupuesto de todo lo que hay en el archivo. Si además querés el de un mueble solo, seleccioná todas sus piezas y apretá «+ Presupuesto con lo seleccionado»; clic en cada uno para ver cuál es en el 3D.
        </div>
      )}
      {loose.length > 0 && (
        <div className="small muted" style={{ marginTop: 6 }}>
          {loose.length} pieza{loose.length > 1 ? 's' : ''} no está
          {loose.length > 1 ? 'n' : ''} en ningún presupuesto por mueble (sí en «Todo junto»).{' '}
          <a href="#" onClick={(e) => (e.preventDefault(), showPart(model, { id: '', name: '', keys: loose }))}>
            Ver cuáles
          </a>
        </div>
      )}
    </div>
  );
}
