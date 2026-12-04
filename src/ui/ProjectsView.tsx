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

export default function ProjectsView() {
  const projects = useStore((s) => s.projects);
  const currentId = useStore((s) => s.currentId);
  const open = useStore((s) => s.openProject);
  const dup = useStore((s) => s.duplicateProject);
  const del = useStore((s) => s.deleteProject);
  const newProject = useStore((s) => s.newProject);
  const templates = useStore((s) => s.templates);
  const saveTemplate = useStore((s) => s.saveTemplate);
  const newFromTemplate = useStore((s) => s.newFromTemplate);
  const deleteTemplate = useStore((s) => s.deleteTemplate);
  const [tplName, setTplName] = useState('');
  const groups = new Map<string, Project[]>();
  for (const p of projects) groups.set(p.variantGroup, [...(groups.get(p.variantGroup) ?? []), p]);

  return (
    <div className="page">
      <div className="row">
        <h2 style={{ margin: 0 }}>Proyectos</h2>
        <span className="grow" />
        <button className="btn" onClick={importProjectFile}>
          Importar proyecto (.json)
        </button>
      </div>
      <div className="note" style={{ marginTop: 10 }}>
        Los proyectos se guardan automáticamente en este navegador (almacenamiento local). Para respaldarlos o pasarlos a otra computadora, exportalos como archivo.
      </div>

      <h3>Nuevo proyecto</h3>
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

      <h3>Proyectos guardados</h3>
      {[...groups].map(([g, ps]) => (
        <div key={g} className="card" style={{ marginBottom: 8 }}>
          <table className="t">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Variante</th>
                <th>Tipología</th>
                <th>Medidas</th>
                <th>Modificado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {ps.map((p) => (
                <tr key={p.id} className={p.id === currentId ? 'sel' : ''}>
                  <td>
                    <a href="#" style={{ color: 'inherit' }} onClick={(e) => (e.preventDefault(), confirmLeave(p.id).then((ok) => ok && open(p.id)))}>
                      <b>{p.name}</b>
                    </a>
                  </td>
                  <td>{p.variantName}</td>
                  <td>{getTypology(p.typologyId).name}</td>
                  <td className="mono small">
                    {String(p.params.width ?? '')}×{String(p.params.depth ?? '')}×{String(p.params.height ?? '')}
                  </td>
                  <td className="small muted">{new Date(p.updatedAt).toLocaleString('es-AR')}</td>
                  <td>
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn sm" onClick={() => confirmLeave(p.id).then((ok) => ok && open(p.id))}>
                        Abrir
                      </button>
                      <button className="btn sm" onClick={() => dup(p.id, true)}>
                        Variante
                      </button>
                      <button className="btn sm" onClick={() => dup(p.id, false)}>
                        Duplicar
                      </button>
                      <button className="btn sm" onClick={() => exportProjectFile(p)}>
                        Exportar
                      </button>
                      <button className="btn sm danger" onClick={() => ask(`¿Eliminar "${p.name}" (${p.variantName})?`).then((ok) => ok && del(p.id))}>
                        ✕
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <h3>Plantillas</h3>
      <div className="row" style={{ marginBottom: 8 }}>
        <input className="inp" style={{ width: 280 }} placeholder="Nombre de la plantilla" value={tplName} onChange={(e) => setTplName(e.target.value)} />
        <button
          className="btn"
          disabled={!tplName.trim()}
          onClick={() => {
            saveTemplate(tplName.trim());
            setTplName('');
            toast('Plantilla guardada');
          }}
        >
          Guardar proyecto actual como plantilla
        </button>
      </div>
      {templates.length === 0 && <div className="small muted">Sin plantillas.</div>}
      <div className="grid-cards">
        {templates.map((t) => (
          <div key={t.id} className="pcard">
            <div className="t">{t.name}</div>
            <div className="small muted">
              {getTypology(t.typologyId).name} · {String(t.params.width)}×{String(t.params.depth)}×{String(t.params.height)}
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <button className="btn sm primary" onClick={() => confirmLeave().then((ok) => ok && newFromTemplate(t.id))}>
                Nuevo desde plantilla
              </button>
              <button className="btn sm danger" onClick={() => deleteTemplate(t.id)}>
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
