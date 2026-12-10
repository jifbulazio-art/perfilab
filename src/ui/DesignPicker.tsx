import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { groupKey, moveTemplate, orderedGroups } from '../state/designGroups';
import { TYPOLOGIES } from '../typologies/registry';
import { confirmLeave } from './leaveGuard';
import { toast } from './widgets';

const norm = (x: string) => x.trim().toLowerCase();

/**
 * Selector de diseño (panel izquierdo): Mis diseños con sus variantes plegables y
 * reordenables arrastrando (mismo orden que la página Mis diseños), y las tipologías base.
 */
export default function DesignPicker() {
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const templates = useStore((s) => s.templates);
  const collapsed = useStore((s) => s.collapsedGroups);
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const cur = templates.find((x) => norm(x.name) === norm(project.name));
  const label = project.baseOf ? `${TYPOLOGIES.find((t) => t.id === project.baseOf)?.name ?? project.baseOf} (base)` : cur ? cur.name : `${project.name} (sin guardar)`;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openTpl = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setOpen(false);
    confirmLeave().then((ok) => {
      if (!ok) return;
      useStore.getState().newFromTemplate(t.id);
      toast(`Abriste "${t.name}"`);
    });
  };
  const openBase = (v: string) => {
    setOpen(false);
    confirmLeave().then((ok) => {
      if (!ok) return;
      const c = useStore.getState().current();
      useStore.getState().openBase(v);
      toast(`${TYPOLOGIES.find((t) => t.id === v)?.name ?? v} base, limpio.${c.baseOf ? '' : ` "${c.name}" queda como estaba.`} Para conservar lo que hagas, Guardar le pone nombre.`);
    });
  };
  const drop = (targetId: string, after: boolean) => {
    if (!drag) return;
    const ids = moveTemplate(templates, drag, targetId, after, 'reciente');
    if (!ids) toast('Una variante se mueve dentro de su grupo. Para pasarla a otro grupo usá ⇄ en Mis diseños.');
    else useStore.getState().setTemplateOrder(ids);
    setDrag(null);
    setOver(null);
  };
  const below = (e: React.DragEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return e.clientY > r.top + r.height / 2;
  };

  return (
    <div className="dpick" ref={box} style={{ flex: 1, minWidth: 0 }}>
      <button className="inp dpick-btn" onClick={() => setOpen((o) => !o)} title="Elegir diseño">
        <span className="dpick-label">{label}</span>
        <span className="dpick-caret">▾</span>
      </button>
      {open && (
        <div className="dpick-pop">
          {templates.length > 0 && <div className="dpick-h">Mis diseños <span className="muted">· arrastrá para ordenar</span></div>}
          {orderedGroups(templates, 'reciente').map((g) => {
            const key = groupKey(g[0]);
            const folded = g.length > 1 && collapsed.includes(key);
            return (folded ? g.slice(0, 1) : g).map((t, i) => (
              <div
                key={t.id}
                className={`dpick-row${i ? ' child' : ''}${cur?.id === t.id ? ' cur' : ''}${drag === t.id ? ' dragging' : ''}${over?.id === t.id ? (over.after ? ' drop-after' : ' drop-before') : ''}`}
                draggable
                onDragStart={(e) => {
                  setDrag(t.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', t.id);
                }}
                onDragEnd={() => (setDrag(null), setOver(null))}
                onDragOver={(e) => {
                  if (!drag || drag === t.id) return;
                  e.preventDefault();
                  const after = below(e);
                  if (over?.id !== t.id || over.after !== after) setOver({ id: t.id, after });
                }}
                onDragLeave={() => setOver((o) => (o?.id === t.id ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  drop(t.id, below(e));
                }}
                onClick={() => openTpl(t.id)}
                title={i ? 'Variante: arrastrala para cambiarla de lugar dentro del grupo' : g.length > 1 ? 'Arrastralo para mover todo el grupo' : 'Arrastralo para cambiarlo de lugar'}
              >
                {i === 0 && g.length > 1 ? (
                  <button
                    className="dpick-fold"
                    title={folded ? `Mostrar las ${g.length - 1} variante(s)` : 'Ocultar las variantes'}
                    onClick={(e) => {
                      e.stopPropagation();
                      useStore.getState().toggleGroupCollapsed(key);
                    }}
                  >
                    {folded ? '▸' : '▾'}
                  </button>
                ) : (
                  <span className="dpick-fold sp">{i ? '↳' : ''}</span>
                )}
                <span className="dpick-name">{t.name}</span>
                {i === 0 && g.length > 1 && <span className="dpick-n">{g.length}</span>}
              </div>
            ));
          })}
          <div className="dpick-h">Tipologías base (siempre limpias)</div>
          {TYPOLOGIES.map((t) => (
            <div key={t.id} className={`dpick-row${t.status === 'pendiente' ? ' off' : ''}${project.baseOf === t.id ? ' cur' : ''}`} onClick={() => t.status !== 'pendiente' && openBase(t.id)}>
              <span className="dpick-fold sp" />
              <span className="dpick-name">
                {t.name}
                {t.status === 'pendiente' ? ' (pendiente)' : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
