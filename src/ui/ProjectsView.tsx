import { dropZone, groupKey, groupedTemplates, planDrop, type DropWhere } from '../state/designGroups';
import { confirmLeave } from './leaveGuard';
import { useState } from 'react';
import { useStore } from '../state/store';
import { TYPOLOGIES, getTypology } from '../typologies/registry';
import type { Project } from '../domain/types';
import { download } from '../export/exportRoot';
import { ask, pickFile, toast } from './widgets';

export function exportProjectFile(p: Project) {
  const { catalog } = useStore.getState();
  download(`${p.name}.perfilab.json`, JSON.stringify({ format: 'perfilab-proyecto', version: 1, project: p, catalog }, null, 2), 'application/json');
}

export async function importProjectFile() {
  const t = await pickFile('.json');
  if (!t) return;
  try {
    const data = JSON.parse(t);
    const p: Project = data.project ?? data;
    if (!p.typologyId || !p.params) throw new Error('no es un proyecto válido');
    useStore.getState().importProject(p);
    if (data.catalog && (await ask('El archivo incluye un catálogo. ¿Reemplazar el catálogo actual por el del archivo?'))) useStore.getState().setCatalog(data.catalog);
    toast('Proyecto importado');
  } catch (e) {
    toast('No se pudo importar: ' + (e as Error).message);
  }
}

const norm = (x: string) => x.trim().toLowerCase();
const fmtDate = (d?: string) => (d ? new Date(d).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '');
const dims = (p: Record<string, unknown>) => (p.width ? `${String(p.width)} × ${String(p.depth)} × ${String(p.height)}` : '');

export default function ProjectsView() {
  const projects = useStore((s) => s.projects);
  const currentId = useStore((s) => s.currentId);
  const open = useStore((s) => s.openProject);
  const dup = useStore((s) => s.duplicateProject);
  const del = useStore((s) => s.deleteProject);
  const newProject = useStore((s) => s.newProject);
  const templates = useStore((s) => s.templates);
  const newFromTemplate = useStore((s) => s.newFromTemplate);
  const deleteDesign = useStore((s) => s.deleteDesign);
  const purgeDrafts = useStore((s) => s.purgeDrafts);
  const [q, setQ] = useState('');
  const current = projects.find((p) => p.id === currentId);
  const names = new Set(templates.map((t) => norm(t.name)));
  const drafts = projects.filter((p) => !names.has(norm(p.name)));
  // las variantes del mismo mueble, juntas (el grupo se ubica por el que tocaste último)
  const all = groupedTemplates(templates, 'reciente');
  const hit = new Set(all.filter(({ t }) => norm(t.name).includes(norm(q))).map(({ t }) => groupKey(t)));
  const collapsed = useStore((s) => s.collapsedGroups);
  const toggleCollapsed = useStore((s) => s.toggleGroupCollapsed);
  // plegados: sólo el original (al buscar se muestran todos)
  const shown = all.filter(({ t, child }) => hit.has(groupKey(t)) && (q.trim() || !child || !collapsed.includes(groupKey(t))));
  // arrastrar para reordenar
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; where: DropWhere } | null>(null);
  const drop = (targetId: string, where: DropWhere) => {
    if (!drag) return;
    const plan = planDrop(templates, drag, targetId, where, 'reciente');
    const name = (id: string) => templates.find((t) => t.id === id)?.name ?? '';
    if (plan) {
      useStore.getState().applyDrop(plan);
      if (plan.join?.with) toast(`"${name(drag)}" ahora es variante de "${name(targetId)}"`);
      else if (plan.join) toast(`"${name(drag)}" salió de su grupo: ahora es un diseño suelto`);
    }
    setDrag(null);
    setOver(null);
  };
  const setGroup = useStore((s) => s.setTemplateGroup);
  const heads = groupedTemplates(templates).filter((x) => !x.child).map((x) => x.t);
  const openTpl = (id: string) => confirmLeave().then((ok) => ok && newFromTemplate(id));
  const withTpl = (id: string, asVariant: boolean) =>
    confirmLeave().then((ok) => {
      if (!ok) return;
      newFromTemplate(id);
      const s = useStore.getState();
      dup(s.currentId, asVariant);
      s.setView('diseno');
      toast(`Creaste "${useStore.getState().current().name}"`);
    });

  return (
    <div className="page projects">
      <div className="row">
        <h2 style={{ margin: 0 }}>Mis diseños</h2>
        <span className="chip">{templates.length}</span>
        <span className="grow" />
        <input className="inp" style={{ width: 220 }} placeholder="Buscar por nombre…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={importProjectFile}>
          Importar (.json)
        </button>
      </div>
      <div className="small muted" style={{ marginTop: 6 }}>
        Arrastrá las tarjetas: soltando en el borde izquierdo o derecho de otra la ubicás ahí (una variante sale de su grupo y queda suelta); soltando en el medio se une a ese grupo como variante.{' '}
        Son los mismos que aparecen en el selector "Mis diseños" del panel izquierdo. Se guardan en este navegador; para pasarlos a otra computadora, exportalos.
      </div>

      {shown.length === 0 && <div className="note" style={{ marginTop: 12 }}>{templates.length ? 'Ningún diseño coincide con la búsqueda.' : 'Todavía no guardaste ningún diseño. Armá uno y tocá Guardar.'}</div>}
      <div className="design-grid">
        {shown.map(({ t, child, size }) => {
          const p = projects.find((x) => norm(x.name) === norm(t.name));
          const isCur = current && norm(current.name) === norm(t.name);
          const mates = templates.filter((x) => x.id !== t.id && groupKey(x) === groupKey(t));
          return (
            <div
              key={t.id}
              className={`dcard${isCur ? ' cur' : ''}${size > 1 ? ' grouped' : ''}${child ? ' child' : ''}${drag === t.id ? ' dragging' : ''}${over?.id === t.id ? ` drop-${over.where}` : ''}`}
              draggable={!q.trim()}
              title={child ? 'Arrastrala para cambiarla de lugar dentro de su grupo' : size > 1 ? 'Arrastralo para mover todo el grupo' : 'Arrastralo para cambiarlo de lugar'}
              onDragStart={(e) => {
                setDrag(t.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', t.id);
              }}
              onDragEnd={() => (setDrag(null), setOver(null))}
              onDragOver={(e) => {
                if (!drag || drag === t.id) return;
                e.preventDefault();
                const where = dropZone(e, false);
                if (over?.id !== t.id || over.where !== where) setOver({ id: t.id, where });
              }}
              onDragLeave={() => setOver((o) => (o?.id === t.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                drop(t.id, dropZone(e, false));
              }}
            >
              <div className="thumb" onClick={() => openTpl(t.id)} title="Abrir">
                {t.thumb ? <img src={t.thumb} alt="" /> : <span className="nothumb">sin vista previa<br /><small>se genera al guardar</small></span>}
                {isCur && <span className="badge">abierto</span>}
              </div>
              <div className="dbody">
                <div className="dname" title={t.name}>
                  {!child && size > 1 && (
                    <button
                      className="btn sm fold"
                      title={collapsed.includes(groupKey(t)) ? `Mostrar las ${size - 1} variante(s)` : 'Ocultar las variantes'}
                      onClick={() => toggleCollapsed(groupKey(t))}
                    >
                      {collapsed.includes(groupKey(t)) ? `▸ ${size}` : `▾ ${size}`}
                    </button>
                  )}
                  {child && <span className="muted">↳ </span>}
                  {t.name}
                </div>
                <div className="small muted">{getTypology(t.typologyId).name}{size > 1 ? ` · ${size} variantes juntas` : ''}</div>
                <div className="small muted mono">{dims(t.params)}{t.updatedAt || t.createdAt ? ` · ${fmtDate(t.updatedAt ?? t.createdAt)}` : ''}</div>
                <div className="dact">
                  <button className="btn sm primary" onClick={() => openTpl(t.id)}>Abrir</button>
                  <button className="btn sm" title="Crea “nombre — Variante B”, guardada aparte" onClick={() => withTpl(t.id, true)}>Variante</button>
                  <button className="btn sm" title="Crea “nombre (copia)”, independiente" onClick={() => withTpl(t.id, false)}>Copia</button>
                  <button className="btn sm" disabled={!p} title="Descargar como archivo" onClick={() => p && exportProjectFile(p)}>⤓</button>
                  <span className="grow" />
                  <select
                    className="inp sm"
                    style={{ width: 28, padding: 0 }}
                    title={mates.length ? `Va junto a: ${mates.map((x) => x.name).join(', ')}. Cambiar…` : 'Juntar con otro diseño (como variante)…'}
                    value=""
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) return;
                      setGroup(t.id, v === 'suelto' ? null : v);
                      toast(v === 'suelto' ? `"${t.name}" queda suelto` : `"${t.name}" va junto a "${templates.find((x) => x.id === v)?.name}"`);
                    }}
                  >
                    <option value="">⇄</option>
                    {mates.length > 0 && <option value="suelto">Separar del grupo</option>}
                    <optgroup label="Juntar con…">
                      {heads.filter((h) => groupKey(h) !== groupKey(t)).map((h) => (
                        <option key={h.id} value={h.id}>{h.name}</option>
                      ))}
                    </optgroup>
                  </select>
                  <button className="btn sm danger" title="Borrar" onClick={() => ask(`¿Borrar "${t.name}"? No se puede deshacer.`).then((ok) => ok && (deleteDesign(t.id), toast(`"${t.name}" borrado`)))}>✕</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {drafts.length > 0 && (
        <>
          <div className="row" style={{ marginTop: 26 }}>
            <h3 style={{ margin: 0 }}>Borradores sin guardar</h3>
            <span className="chip">{drafts.length}</span>
            <span className="grow" />
            {drafts.some((p) => p.id !== currentId) && (
              <button
                className="btn danger"
                onClick={() =>
                  ask(`¿Borrar ${drafts.filter((p) => p.id !== currentId).length} borrador(es) que no están en Mis diseños? El que tenés abierto se conserva.`).then((ok) => {
                    if (!ok) return;
                    toast(`${purgeDrafts()} borrador(es) eliminados`);
                  })
                }
              >
                Borrar todos los borradores
              </button>
            )}
          </div>
          <div className="small muted" style={{ margin: '4px 0 8px' }}>
            Pruebas y diseños base que abriste pero nunca guardaste con nombre. No aparecen en "Mis diseños". Si alguno te sirve, abrilo y tocá Guardar.
          </div>
          <div className="draft-list">
            {drafts.map((p) => (
              <div key={p.id} className={`draft${p.id === currentId ? ' cur' : ''}`}>
                <span className="dname">{p.name}</span>
                <span className="small muted">{getTypology(p.typologyId).name}</span>
                <span className="small muted mono">{fmtDate(p.updatedAt)}</span>
                {p.id === currentId ? <span className="badge">abierto</span> : <span />}
                <button className="btn sm" onClick={() => confirmLeave(p.id).then((ok) => ok && open(p.id))}>Abrir</button>
                <button className="btn sm danger" disabled={p.id === currentId && projects.length < 2} onClick={() => ask(`¿Borrar el borrador "${p.name}"?`).then((ok) => ok && del(p.id))}>✕</button>
              </div>
            ))}
          </div>
        </>
      )}

      <h3 style={{ marginTop: 26 }}>Empezar uno nuevo</h3>
      <div className="grid-cards">
        {TYPOLOGIES.map((t) => (
          <div key={t.id} className="pcard" style={t.status === 'pendiente' ? { opacity: 0.5, cursor: 'not-allowed' } : undefined} onClick={() => t.status === 'disponible' && confirmLeave().then((ok) => ok && newProject(t.id))}>
            <div className="t">
              {t.name} {t.status === 'pendiente' && <span className="pending">pendiente</span>}
            </div>
            <div className="small muted">{t.description}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
