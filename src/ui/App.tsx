import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import ContextMenu from './ContextMenu';
import Shortcuts from './Shortcuts';
import { isDirty, useStore, type MainView } from '../state/store';
import { useModel, useProject } from '../state/useModel';
import LeftPanel from './LeftPanel';
import RightPanel from './RightPanel';
import BottomPanel from './BottomPanel';
import DrawingsView, { exportPdf, useSheets } from './DrawingsView';
import CatalogView from './CatalogView';
import ProjectsView, { exportProjectFile, importProjectFile } from './ProjectsView';
import ErrorBoundary from './ErrorBoundary';
import { groupSelection, ungroupSelection } from './SelectionTools';
import { duplicateSelection, selectedKeys } from './dupActions';
import { AskDialog, ChoiceDialog, PromptDialog, Splitter, Toast, ask, askChoice, askText, promptOpen, toast } from './widgets';
import { download, export3D } from '../export/exportRoot';
import { sheetsToDxf } from '../drawings/dxf';
import { bomCsv } from './tabs/BomTab';
import { cutListCsv } from './tabs/PartsTab';
import { getTypology } from '../typologies/registry';
import { Logo } from './Logo';
import { setAllBrackets, toggleBracketSide } from './bracketActions';
import { removeLeds } from './ledActions';
import { redo, undo } from '../state/history';
import { buildModel } from '../engine/model';
const modelRef = () => { const st = useStore.getState(); return buildModel(st.current(), st.catalog, st.inventory); };
import type { Model } from '../engine/model';

const Viewer = lazy(() => import('../viewer/Viewer'));

function ExportMenu({ model }: { model: Model }) {
  const [open, setOpen] = useState(false);
  const project = useProject();
  const sheets = useSheets(model);
  const view = useStore((s) => s.view);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, []);
  const run = (f: () => unknown) => () => {
    setOpen(false);
    Promise.resolve(f()).catch((e) => toast('Error: ' + (e as Error).message));
  };
  const name = project.name;
  return (
    <div className="menu" ref={ref}>
      <button className="btn" onClick={() => setOpen(!open)}>
        Exportar ▾
      </button>
      {open && (
        <div className="menu-pop" style={{ left: Math.max(6, (ref.current?.getBoundingClientRect().right ?? 260) - 260) }}>
          <div className="hdr">Documentación</div>
          <button onClick={run(() => exportPdf(model, sheets, name))}>Planos PDF (A3, todas las hojas)</button>
          <button onClick={run(() => download(`${name} - planos.dxf`, sheetsToDxf(sheets), 'application/dxf'))}>Planos DXF 1:1</button>
          <button onClick={run(() => download(`${name} - BOM.csv`, '﻿' + bomCsv(model), 'text/csv'))}>Listado de materiales CSV</button>
          <button onClick={run(() => download(`${name} - cortes.csv`, '﻿' + cutListCsv(model), 'text/csv'))}>Lista de cortes CSV</button>
          <div className="hdr">Modelo 3D {view !== 'diseno' && '(abrir vista Diseño)'}</div>
          <button disabled={view !== 'diseno'} onClick={run(async () => { const e = await export3D('glb', name); if (e) toast(e); })}>GLB (glTF binario)</button>
          <button disabled={view !== 'diseno'} onClick={run(async () => { const e = await export3D('stl', name); if (e) toast(e); })}>STL (malla, mm)</button>
          <button disabled={view !== 'diseno'} onClick={run(async () => { const e = await export3D('obj', name); if (e) toast(e); })}>OBJ (malla, mm)</button>
          <button disabled title="Requiere un núcleo CAD B-Rep (p. ej. OpenCascade compilado a WebAssembly)">
            STEP <span className="pending">pendiente</span>
          </button>
          <div className="hdr">Proyecto</div>
          <button onClick={run(() => exportProjectFile(project))}>Proyecto completo (.json)</button>
          <button onClick={run(importProjectFile)}>Importar proyecto…</button>
        </div>
      )}
    </div>
  );
}

function SaveMenu({ primary }: { primary: boolean }) {
  const [open, setOpen] = useState(false);
  const project = useProject();
  const dup = useStore((s) => s.duplicateProject);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, []);
  const dirty = isDirty(project);
  const go = (f: () => unknown) => () => (setOpen(false), f());
  const made = () => toast(`Creaste "${useStore.getState().current().name}" (ya está en Mis diseños)`);
  return (
    <div className="menu" ref={ref}>
      <button className={`btn ${primary ? 'primary' : ''}`} title="Más opciones de guardado" onClick={() => setOpen(!open)}>
        <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="menu-pop" style={{ left: Math.max(6, (ref.current?.getBoundingClientRect().right ?? 260) - 260) }}>
          <button
            onClick={go(async () => {
              const name = await askText('Nombre del diseño nuevo:', `${project.name} (2)`);
              if (!name?.trim()) return;
              if (useStore.getState().projects.some((p) => (p.id === project.id || !p.baseOf) && p.name.trim().toLowerCase() === name.trim().toLowerCase())) return toast('Ya hay un diseño con ese nombre: usá otro, o abrilo y apretá Guardar.');
              const st = useStore.getState();
              const mates = st.templates.filter((t) => t.group === project.variantGroup && t.name.trim().toLowerCase() !== project.name.trim().toLowerCase());
              const keep = mates.length
                ? (await askChoice(`"${name.trim()}" ¿va junto a las variantes de este mueble (${[project.name, ...mates.map((t) => t.name)].slice(0, 3).join(', ')}${mates.length > 2 ? '…' : ''}) en Mis diseños, o es un diseño aparte?`, [
                    { id: 'junto', label: 'Junto a sus variantes', primary: true },
                    { id: 'aparte', label: 'Diseño aparte' },
                  ])) === 'junto'
                : false;
              st.saveCurrentAs(name, keep);
              toast(`Guardado como "${name.trim()}"`);
            })}
          >
            Guardar como… <span className="sub">otro nombre</span>
          </button>
          {!project.baseOf && (
            <button
              title="Le cambia el nombre a este diseño (no hace una copia). Sigue junto a sus variantes."
              onClick={go(async () => {
                const name = await askText('Nombre nuevo para este diseño:', project.name);
                if (!name?.trim() || name.trim() === project.name) return;
                const st = useStore.getState();
                const n = (x: string) => x.trim().toLowerCase();
                if (st.projects.some((p) => p.id !== project.id && n(p.name) === n(name)) || st.templates.some((t) => n(t.name) === n(name))) return toast('Ya hay un diseño con ese nombre: usá otro.');
                st.renameCurrent(name);
                toast(`Ahora se llama "${name.trim()}"`);
              })}
            >
              Renombrar… <span className="sub">sigue con sus variantes</span>
            </button>
          )}
          <div className="hdr">A partir de este diseño</div>
          <button onClick={go(() => (dup(project.id, true), made()))} title="Una alternativa del mismo mueble para comparar (pestaña Comparar). Se llama “nombre — Variante B”.">
            Nueva variante <span className="sub">— Variante B</span>
          </button>
          <button onClick={go(() => (dup(project.id, false), made()))} title="Un diseño independiente para seguir por otro camino. Se llama “nombre (copia)”.">
            Hacer una copia <span className="sub">(copia)</span>
          </button>
          {dirty && project.saved && (
            <>
              <div className="hdr">Cambios</div>
              <button onClick={go(() => ask('¿Descartar los cambios sin guardar y volver a la última versión guardada?').then((ok) => ok && (useStore.getState().discardChanges(), toast('Cambios descartados'))))}>
                Descartar cambios <span className="sub">volver a lo guardado</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TopBar({ model }: { model: Model }) {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const project = useProject();
  const update = useStore((s) => s.updateProject);
  const views: [MainView, string][] = [
    ['diseno', 'Diseño 3D'],
    ['planos', 'Planos'],
    ['catalogo', 'Catálogo'],
    ['proyectos', 'Mis diseños'],
  ];
  const errors = model.warnings.filter((w) => w.severity === 'error').length;
  const dirty = isDirty(project);
  return (
    <header className="topbar">
      <div className="brand" title="PerfiLab · configurador de muebles en perfil de aluminio">
        <Logo size={22} />
        PerfiLab
      </div>
      <div className="sep" />
      <div className="tabs">
        {views.map(([id, label]) => (
          <button key={id} className={`tab ${view === id ? 'on' : ''}`} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="sep" />
      <input className="pname" style={{ width: `${Math.min(46, Math.max(14, project.name.length + 3))}ch` }} value={project.name} onChange={(e) => update({ name: e.target.value })} title="Nombre del diseño (clic para cambiarlo)" />
      <span className="chip hide-compact" title="Tipología">{getTypology(project.typologyId).name}</span>
      {project.variantName !== 'Base' && <span className="chip">{project.variantName}</span>}
      {errors > 0 && (
        <span className="chip" style={{ color: '#ff8a8a', borderColor: '#5a2a2a', cursor: 'pointer' }} onClick={() => (setView('diseno'), useStore.getState().setBottomTab('advertencias'))}>
          {errors} error(es)
        </span>
      )}
      <span className="grow" />
      <div className="grp-icons" style={{ display: 'flex', gap: 2 }}>
        <button className="btn icon-btn ghost" title="Deshacer (Ctrl+Z)" onClick={() => undo() || toast('Nada para deshacer')}>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5.5 3.5L2.5 6.5l3 3" /><path d="M2.5 6.5H10a3.5 3.5 0 0 1 0 7H7" /></svg>
        </button>
        <button className="btn icon-btn ghost" title="Rehacer (Ctrl+Y / Ctrl+Shift+Z)" onClick={() => redo() || toast('Nada para rehacer')}>
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M10.5 3.5l3 3-3 3" /><path d="M13.5 6.5H6a3.5 3.5 0 0 0 0 7h3" /></svg>
        </button>
      </div>
      <span
        className={`save-state${dirty ? ' dirty' : ''}`}
        title={dirty ? 'Hay cambios que todavía no guardaste. Se conservan como borrador en este navegador; Guardar los confirma, Descartar vuelve a la última versión guardada.' : 'Todo guardado'}
      >
        <i />
        {dirty ? 'sin guardar' : 'guardado'}
      </span>
      <div className="split">
        <button className={`btn ${dirty ? 'primary' : ''}`} title={project.baseOf ? 'El diseño base no se pisa: Guardar le pone nombre y crea tu diseño (Ctrl+S)' : 'Guardar los cambios en este diseño (Ctrl+S)'} onClick={() => saveOrName()}>
          Guardar
        </button>
        <SaveMenu primary={dirty} />
      </div>
      <ExportMenu model={model} />
    </header>
  );
}

function ViewportTools() {
  const f = useStore((s) => s.flags);
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  const hint = useStore((s) => s.addHint);
  const measures = useStore((s) => s.measures);
  const tablaMode = useStore((s) => s.tablaMode);
  const entreMount = useStore((s) => s.entreMount);
  const setEntreMount = useStore((s) => s.setEntreMount);
  const setTablaMode = useStore((s) => s.setTablaMode);
  const copyPick = useStore((s) => s.copyPick);
  const set = useStore((s) => s.setFlags);
  const cam = useStore((s) => s.setCameraPreset);
  const [more, setMore] = useState(false);
  const T = ({ k, label, title }: { k: keyof typeof f; label: string; title?: string }) => (
    <button className={`btn ${f[k] ? 'on' : ''}`} title={title} onClick={() => set({ [k]: !f[k] } as Partial<typeof f>)}>
      {label}
    </button>
  );
  return (
    <>
    <div className="vp-tools">
      <div className="grp">
        <span className="grp-l">Construir</span>
        <button className={`btn ${tool === 'agregar' ? 'on' : ''}`} title="Agregar un perfil desde cualquier cara de un perfil o de la tabla: hasta el perfil paralelo de enfrente o libre con el largo que quieras (Shift fuerza libre · Esc para salir) · Atajo: P" onClick={() => setTool(tool === 'agregar' ? 'seleccionar' : 'agregar')}>
          ＋ Perfil
        </button>
        <button className={`btn ${tool === 'tabla' ? 'on' : ''}`} title="Agregar una tabla (estante, base) apoyada sobre un rectángulo de perfiles (Esc para salir) · Atajo: T" onClick={() => setTool(tool === 'tabla' ? 'seleccionar' : 'tabla')}>
          ＋ Tabla
        </button>
        <button className={`btn ${tool === 'tornillo' ? 'on' : ''}`} title="Colocar un tornillo: se imanta a los orificios de la pieza de atrás (Esc para salir)" onClick={() => (useStore.getState().setMoving(null), setTool(tool === 'tornillo' ? 'seleccionar' : 'tornillo'))}>
          ＋ Tornillo
        </button>
        <button className={`btn ${tool === 'cajon' ? 'on' : ''}`} title="Agregar un cajón armado en un hueco: clic en el piso del hueco (frente, caja, fondo, rieles y tornillos se arman solos) · Esc para salir" onClick={() => setTool(tool === 'cajon' ? 'seleccionar' : 'cajon')}>
          ＋ Cajón
        </button>
        <button className={`btn ${tool === 'medir' ? 'on' : ''}`} title="Medir entre dos puntos: se imanta a esquinas, aristas y caras de las piezas (R)" onClick={() => setTool(tool === 'medir' ? 'seleccionar' : 'medir')}>
          Medir
        </button>
                <button className={`btn ${tool === 'escuadras' ? 'on' : ''}`} title="Ubicar o quitar escuadras a mano (Esc para salir)" onClick={() => setTool(tool === 'escuadras' ? 'seleccionar' : 'escuadras')}>
          Escuadras
        </button>
      </div>
      <div className="grp">
        <span className="grp-l">Vista</span>
        <button className="btn" title="Reiniciar vista: vuelve a ver todo el mueble (si la cámara se perdió). Atajo: 0 o Inicio" onClick={() => cam('iso')}>
          ⟲ Reiniciar
        </button>
        {[
          ['iso', 'Iso'],
          ['frente', 'Frente'],
          ['lateral', 'Lateral'],
          ['superior', 'Superior'],
          ['posterior', 'Posterior'],
        ].map(([k, l]) => (
          <button key={k} className="btn" title="Atajo: Alt o Shift + clic derecho y arrastrar hacia un lado (gira la vista 90° y la alinea)" onClick={() => cam(k)}>
            {l}
          </button>
        ))}
        <T k="ortho" label="Orto" title="Proyección ortográfica" />
      </div>
      <div className="grp">
        <span className="grp-l">Luz</span>
        <select className="inp" style={{ width: 'auto', height: 24, padding: '0 20px 0 6px' }} title="Cuánta luz hay en el entorno (para ver cómo iluminan las tiras LED)" value={AMB_PRESETS.find(([v]) => Math.abs(v - f.ambient) < 0.01)?.[0] ?? 'x'} onChange={(e) => e.target.value !== 'x' && set({ ambient: Number(e.target.value) })}>
          {!AMB_PRESETS.some(([v]) => Math.abs(v - f.ambient) < 0.01) && <option value="x">A mano ({Math.round(f.ambient * 100)}%)</option>}
          {AMB_PRESETS.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
        <input type="range" min={0} max={1} step={0.02} value={f.ambient} onChange={(e) => set({ ambient: Number(e.target.value) })} title={`Luz del entorno: ${Math.round(f.ambient * 100)}%`} style={{ width: 70 }} />
        <T k="ledsOn" label="💡 LED" title="Prender o apagar las tiras LED" />
      </div>
      <div className="grp">
        <span className="grp-l">Mostrar</span>
        <T k="textures" label="Texturas" title="Materiales con textura (aluminio, vetas, cantos) / colores lisos" />
        <T k="showTop" label="Tabla" />
        <T k="showHardware" label="Herrajes" title="Escuadras, patas niveladoras, tapas y topes" />
        <T k="showScrews" label="Tornillos" title="Mostrar u ocultar los tornillos" />
        <T k="xray" label="Transparente" title="Perfiles translúcidos para ver tornillos y herrajes por dentro" />
        <T k="showDims" label="Cotas" />
        <button className={`btn ${more ? 'on' : ''}`} title="Vista técnica, uniones, agujeros, marcas, explosión y corte" onClick={() => setMore(!more)}>
          Más {more ? '▴' : '▾'}
        </button>
      </div>
      {more && (
        <>
          <div className="grp">
            <span className="grp-l">Análisis</span>
            <T k="technical" label="Técnica" title="Vista técnica con aristas" />
            <T k="showJoints" label="Uniones" title="Mostrar y seleccionar uniones" />
            <T k="showHoles" label="Agujeros" title="Perforaciones, accesos y roscas" />
            <T k="colorByMark" label="Marcas" title="Colorear por marca de corte" />
          </div>
          <div className="grp" style={{ alignItems: 'center', padding: '0 6px' }}>
            <span className="small muted">Explosión</span>
            <input type="range" min={0} max={1} step={0.05} value={f.explode} onChange={(e) => set({ explode: Number(e.target.value) })} />
          </div>
          <div className="grp" style={{ alignItems: 'center', padding: '0 6px' }}>
            <T k="clip" label="Corte X" title="Plano de corte transversal" />
            {f.clip && <input type="range" min={0} max={1} step={0.005} value={f.clipPos} onChange={(e) => set({ clipPos: Number(e.target.value) })} />}
          </div>
        </>
      )}
    </div>
    {tool === 'medir' && !copyPick && (
      <div className="add-hint">
        <b>Medir</b> · {hint}{' '}
        {measures.length > 0 && (
          <button className="btn small" onClick={() => useStore.getState().setMeasures([])}>
            Borrar medidas ({measures.length})
          </button>
        )}{' '}
        <span className="muted">· Esc para salir</span>
      </div>
    )}
    {tool !== 'medir' && measures.length > 0 && (
      <div className="add-hint" style={{ top: 'auto', bottom: 44 }}>
        {measures.length} medida(s) a la vista{' '}
        <button className="btn small" onClick={() => useStore.getState().setMeasures([])}>
          Borrar
        </button>
      </div>
    )}
    {tool === 'escuadras' && (
      <div className="add-hint">
        <b>Escuadras</b> · En verde, los lugares donde entra una escuadra (sólo rincones interiores). Clic en una verde para ponerla, clic en una puesta para quitarla. <span className="muted">· Esc para salir</span>
        <div className="row" style={{ justifyContent: 'center', marginTop: 6, pointerEvents: 'auto' }}>
          <button className="btn sm" onClick={() => setAllBrackets(modelRef(), false)}>Quitar todas</button>
          <button className="btn sm" onClick={() => setAllBrackets(modelRef(), true)}>Poner en todos los lugares</button>
        </div>
      </div>
    )}
    {tool === 'tornillo' && (
      <div className="add-hint">
        <b>Tornillo</b> · {hint} <span className="muted">· Esc para salir</span>
      </div>
    )}
    {tool === 'agregar' && !copyPick && (
      <div className="add-hint">
        <b>Agregar perfil</b> <span className="muted">(perfil, largo y dirección: panel derecho)</span> · {hint} <span className="muted">· Esc para salir</span>
      </div>
    )}
    {tool === 'tabla' && !copyPick && (
      <div className="add-hint">
        <b>Agregar tabla</b>{' '}
        <span className="seg" style={{ display: 'inline-flex', gap: 2, margin: '0 6px', verticalAlign: 'middle' }}>
          <button className={`btn small ${tablaMode === 'auto' ? 'on' : ''}`} title="Clic en un perfil: la tabla ocupa ese vano. Shift+clic: elegís vos los perfiles límite y Enter." onClick={() => setTablaMode('auto')}>
            Por perfiles
          </button>
          <button className={`btn small ${tablaMode === 'puntos' ? 'on' : ''}`} title="Marcás las esquinas una por una (forma libre, cortes oblicuos). Se imanta a esquinas y bordes." onClick={() => setTablaMode('puntos')}>
            Por puntos
          </button>
          <button className={`btn small ${tablaMode === 'entre' ? 'on' : ''}`} title="Clic en dos perfiles paralelos enfrentados (por ejemplo dos verticales): la tabla va entre ellos, parada o acostada según el plano que forman." onClick={() => setTablaMode('entre')}>
            Entre 2 perfiles
          </button>
        </span>
        {tablaMode === 'entre' && (
          <span className="seg" style={{ display: 'inline-flex', gap: 2, margin: '0 6px 0 0', verticalAlign: 'middle' }}>
            <button className={`btn small ${entreMount === 'calada' ? 'on' : ''}`} title="La tabla entra en las ranuras de los dos perfiles (con lengüeta si es más gruesa que la ranura)" onClick={() => setEntreMount('calada')}>
              Calada
            </button>
            <button className={`btn small ${entreMount === 'apoyada' ? 'on' : ''}`} title="La tabla va contra una cara de los dos perfiles, de borde exterior a borde exterior" onClick={() => setEntreMount('apoyada')}>
              Apoyada en la cara
            </button>
          </span>
        )}
        · {hint} <span className="muted">· Esc para salir</span>
      </div>
    )}
    {tool === 'seleccionar' && !copyPick && hint && (
      <div className="add-hint">{hint}</div>
    )}
    {copyPick && (
      <div className="add-hint">
        {copyPick.what === 'tabla' ? (
          <>
            <b>Copiar tabla</b>{Array.isArray(copyPick.target) && copyPick.target.length > 1 ? ` a ${copyPick.target.length} tablas` : ''} · hacé clic en la tabla de la que querés copiar espesor, material y terminación
          </>
        ) : copyPick.what === 'hasta' ? (
          <>
            <b>Estirar hasta</b> · hacé clic en la pieza contra la que tiene que llegar
          </>
        ) : (
          <>
            <b>Copiar {copyPick.what === 'largo' ? 'largo' : 'diseño'}</b> {Array.isArray(copyPick.target) && copyPick.target.length > 1 ? ` a ${copyPick.target.length} piezas` : ''} · hacé clic en la pieza de la que querés copiar
          </>
        )}{' '}
        <span className="muted">· Esc cancela</span>
      </div>
    )}
    </>
  );
}

const AMB_PRESETS: [number, string][] = [
  [1, 'Día'],
  [0.6, 'Interior'],
  [0.3, 'Atardecer'],
  [0.12, 'Noche'],
  [0, 'Oscuridad total'],
];

/** Guardar: en un diseño propio confirma los cambios; en una tipología base pide un nombre y crea el diseño. */
async function saveOrName() {
  if (promptOpen()) return;
  const st = useStore.getState();
  const p = st.current();
  if (!p.baseOf) {
    st.saveCurrent();
    toast(`"${p.name}" guardado`);
    return;
  }
  // el propio diseño base (y las otras bases) no cuentan: no son "Mis diseños" y vuelven a quedar limpias
  const norm = (x: string) => x.trim().toLowerCase();
  const taken = (n: string) => st.projects.some((x) => x.id !== p.id && !x.baseOf && norm(x.name) === norm(n));
  const free = (n: string) => {
    let k = 2;
    let c = n.trim();
    while (taken(c)) c = `${n.trim()} (${k++})`;
    return c;
  };
  let msg = 'Nombre de tu diseño nuevo (la tipología base queda limpia):';
  let suggestion = free(p.name.replace(/ \(base\)$/, ' nuevo'));
  for (;;) {
    const name = await askText(msg, suggestion);
    if (!name?.trim()) return;
    if (!taken(name)) {
      useStore.getState().saveCurrentAs(name);
      toast(`Guardado como "${name.trim()}"`);
      return;
    }
    msg = `Ya tenés un diseño llamado "${name.trim()}". Elegí otro nombre (o abrí ese y apretá Guardar):`;
    suggestion = free(name);
  }
}

export default function App() {
  const [help, setHelp] = useState(false);
  const view = useStore((s) => s.view);
  const model = useModel();
  const project = useProject();
  const sel = useStore((s) => s.selection);
  const removeMember = useStore((s) => s.removeMember);
  const select = useStore((s) => s.select);
  const typ = getTypology(project.typologyId);
  const layout = useStore((s) => s.layout);
  const setLayout = useStore((s) => s.setLayout);
  const bottomOpen = useStore((s) => s.bottomOpen);
  const toggleBottom = useStore((s) => s.toggleBottom);
  const dragBase = useRef(layout);
  // celular / tablet vertical: los paneles pasan a ser cajones sobre la vista 3D
  // se decide por el ancho real en CSS px, el tipo de pantalla (táctil) y si los paneles dejan lugar para la vista 3D
  const isCompact = () => {
    const w = window.innerWidth;
    const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    const { left, right } = useStore.getState().layout;
    return w < 900 || (touch && (w < 1000 || window.innerHeight < 500)) || w - left - right < 380;
  };
  const [compact, setCompact] = useState(isCompact);
  const [drawer, setDrawer] = useState<null | 'left' | 'right'>(null);
  useEffect(() => {
    const h = () => setCompact(isCompact());
    window.addEventListener('resize', h);
    window.addEventListener('orientationchange', h);
    return () => (window.removeEventListener('resize', h), window.removeEventListener('orientationchange', h));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('compact', compact);
  }, [compact]);
  useEffect(() => {
    if (compact && bottomOpen) toggleBottom(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);
  // cerrar o recargar la pestaña con cambios sin guardar → el navegador pregunta
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!useStore.getState().projects.some((p) => isDirty(p))) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, []);
  const lastSize = useRef({ left: 300, right: 300 });
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const collapse = (side: 'left' | 'right') => {
    if (layout[side] > 0) {
      lastSize.current[side] = layout[side];
      setLayout({ [side]: 0 });
    } else setLayout({ [side]: lastSize.current[side] || 300 });
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        saveOrName();
        return;
      }
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) redo() || toast('Nada para rehacer');
        else undo() || toast('Nada para deshacer');
        return;
      }
      const typing = e.target instanceof HTMLElement && (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable);
      if (typing && (e.ctrlKey || e.metaKey) && /^[cvdCVD]$/.test(e.key)) return;
      if (typing && !e.ctrlKey && !e.metaKey && /^[gvGV]$/.test(e.key)) return;
      if ((e.ctrlKey || e.metaKey) && !typing && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        if (e.shiftKey) ungroupSelection();
        else groupSelection();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        duplicateSelection();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C') && !window.getSelection()?.toString()) {
        const keys = selectedKeys();
        if (keys.length) {
          useStore.getState().setClipboard(keys);
          const nt = keys.filter((k) => k.startsWith('tabla')).length;
          toast(`${keys.length - nt ? `${keys.length - nt} perfil(es)` : ''}${keys.length - nt && nt ? ' y ' : ''}${nt ? `${nt} tabla(s)` : ''} copiado(s) · Ctrl+V para pegar`);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
        const keys = useStore.getState().clipboard;
        if (keys.length) {
          e.preventDefault();
          duplicateSelection(undefined, keys);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        redo() || toast('Nada para rehacer');
        return;
      }
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'i' || e.key === 'I')) {
        const st = useStore.getState();
        if (st.isolated) return st.unisolate();
        if (sel && (sel.kind === 'member' || sel.kind === 'panel')) return st.isolate(st.multi.includes(sel.key) && st.multi.length > 1 ? st.multi : [sel.key]);
        return;
      }
      if ((e.key === 'f' || e.key === 'F') && sel) {
        const asm = model.assembly;
        if (sel.kind === 'member') {
          const m = asm.members.find((x) => x.key === sel.key);
          if (m) {
            const c: [number, number, number] = [...m.start];
            c[m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2] += m.length / 2;
            useStore.getState().focusOn(c, Math.max(40, m.length / 3));
          }
        } else if (sel.kind === 'joint') {
          const j = asm.joints.find((x) => x.key === sel.key);
          if (j) useStore.getState().focusOn(j.point, 40);
        } else if (sel.kind === 'accessory') {
          import('../engine/accessories').then(({ buildAccessories }) => {
            const p = buildAccessories(asm, useStore.getState().catalog).find((x) => x.id === sel.key);
            if (p) import('../viewer/Viewer').then(({ primCenter }) => useStore.getState().focusOn(primCenter(p), 25));
          });
        }
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'o' || e.key === 'O')) {
        const st = useStore.getState();
        if (e.shiftKey) {
          if (st.flags.hidden.length) {
            st.setFlags({ hidden: [] });
            toast('Se muestran todas las piezas');
          }
        } else if (sel && (sel.kind === 'member' || sel.kind === 'panel')) {
          const many = st.multi.length > 1 && st.multi.includes(sel.key) ? st.multi : [sel.key];
          st.setFlags({ hidden: [...st.flags.hidden, ...many] });
          select(null);
          toast('Pieza oculta · Shift+O muestra todo');
        }
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && useStore.getState().tool === 'agregar' && (e.key === 'g' || e.key === 'G' || e.key === 'v' || e.key === 'V')) {
        const st = useStore.getState();
        if (e.key === 'v' || e.key === 'V') return st.setAddFlip(!st.addFlip);
        const order = ['auto', 'x', 'y', 'z'] as const;
        return st.setAddDir(order[(order.indexOf(st.addDir) + 1) % order.length]);
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
        setHelp(true);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && (e.key === 'p' || e.key === 'P' || e.key === 't' || e.key === 'T')) {
        const st = useStore.getState();
        const t = e.key === 'p' || e.key === 'P' ? 'agregar' : 'tabla';
        st.setTool(st.tool === t ? 'seleccionar' : t);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === '0' || e.key === 'Home') && !useStore.getState().moveMode && !useStore.getState().lengthPrompt) {
        useStore.getState().setCameraPreset('iso');
        toast('Vista reiniciada');
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[1-5]$/.test(e.key) && !useStore.getState().moveMode && !useStore.getState().lengthPrompt) {
        useStore.getState().setCameraPreset(['iso', 'frente', 'lateral', 'superior', 'posterior'][Number(e.key) - 1]);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'x' || e.key === 'X')) {
        const st = useStore.getState();
        st.setFlags({ xray: !st.flags.xray });
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'r' || e.key === 'R')) {
        const st = useStore.getState();
        st.setTool(st.tool === 'medir' ? 'seleccionar' : 'medir');
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'm' || e.key === 'M')) {
        const st = useStore.getState();
        if (st.moveMode) return st.setMoveMode(false);
        // varias piezas: se mueven juntas todas las que se pueden mover (perfiles y tablas agregados)
        if (st.multi.length > 1 && sel && st.multi.includes(sel.key)) {
          const movable = st.multi.filter((k) => k.startsWith('extra-') || k.startsWith('tabla-extra-'));
          if (movable.length) {
            const ids = movable.filter((k) => k.startsWith('extra-')).map((k) => k.slice(6));
            st.detachExtraMembers(ids);
            if (!movable.includes(sel.key)) useStore.setState({ selection: { kind: movable[0].startsWith('tabla') ? 'panel' : 'member', key: movable[0] } });
            st.setTool('seleccionar');
            st.setMoveMode(true);
            const fixed = st.multi.length - movable.length;
            toast(`Arrastrá las flechas: se mueven las ${movable.length} piezas juntas${fixed ? ` (${fixed} del diseño base quedan: se mueven con las medidas de la izquierda)` : ''} · M o Esc para terminar`);
            return;
          }
        }
        if (sel?.kind === 'member' && sel.key.startsWith('extra-')) {
          const def = st.current().extraMembers?.find((x) => `extra-${x.id}` === sel.key);
          // cierra el extremo de otro: para moverlo se suelta y queda independiente
          if (def?.kind === 'extremo') st.detachExtraMember(def.id);
          st.setTool('seleccionar');
          st.setMoveMode(true);
          toast('Arrastrá las flechas para mover · M o Esc para terminar');
        } else if (sel?.kind === 'panel' && sel.key.startsWith('tabla-extra-')) {
          st.setTool('seleccionar');
          st.setMoveMode(true);
          toast('Arrastrá las flechas para mover la tabla · M o Esc para terminar');
        } else if (sel?.kind === 'panel' && sel.key.startsWith('cajon-')) toast('El cajón se ubica con las medidas del hueco (panel derecho).');
        else if (sel?.kind === 'panel') toast('Es la tabla del diseño base: se mueve con las medidas de la izquierda. Las tablas agregadas sí se mueven con M.');
        else if (sel?.kind === 'member') toast('Es una pieza del diseño base: se mueve con las medidas de la izquierda. Con "Comenzar a editar pieza por pieza" (panel izquierdo) todas pasan a moverse solas.');
        else toast('Seleccioná un perfil o una tabla para moverlo.');
        return;
      }
      if (e.key === 'Escape' && useStore.getState().moveMode) {
        useStore.getState().setMoveMode(false);
        return;
      }
      const led = useStore.getState().ledEdit;
      if (led && (e.key === 'Delete' || e.key === 'Backspace')) {
        removeLeds([led]);
        toast('Tira LED eliminada · Ctrl+Z para deshacer');
        return;
      }
      if (e.key === 'Escape' && led) {
        useStore.getState().setLedEdit(null);
        return;
      }
      if (e.key === 'Escape') {
        if (useStore.getState().copyPick) useStore.getState().setCopyPick(null);
        else if (useStore.getState().tool !== 'seleccionar') {
          useStore.getState().setTool('seleccionar');
          useStore.getState().setMoving(null);
        }
        else select(null);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel?.kind === 'accessory') {
        import('../engine/accessories').then(({ buildAccessories }) => {
          const p = buildAccessories(model.assembly, useStore.getState().catalog).find((x) => x.id === sel.key);
          const ref = p?.info?.ref;
          if (ref?.type === 'free-screw') useStore.getState().removeFreeScrew(ref.id);
          else if (ref?.type === 'bracket' && p?.kind === 'bracket' && p.pick.used) {
            toggleBracketSide(model, ref.jointKey, ref.side, true);
            select(null);
          }
          else if (ref?.type === 'screw' && ref.jointKey && ref.uv) {
            const cur = model.assembly.screws.filter((x) => x.jointKey === ref.jointKey).map((x) => x.uv);
            const next = cur.filter((q) => Math.abs(q[0] - ref.uv![0]) > 0.5 || Math.abs(q[1] - ref.uv![1]) > 0.5);
            useStore.getState().setJointOverride(ref.jointKey, next.length ? { screwPoints: next } : { method: 'solo-escuadras', screwPoints: undefined });
            select(null);
          }
        });
        return;
      }
      const multi = useStore.getState().multi;
      if ((e.key === 'Delete' || e.key === 'Backspace') && (sel?.kind === 'member' || sel?.kind === 'panel') && multi.length > 1 && multi.includes(sel.key)) {
        import('./RightPanel').then(({ removeMany }) => removeMany(multi));
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel?.kind === 'member') {
        removeMember(sel.key);
        select(null);
        toast('Pieza eliminada · Ctrl+Z para deshacer');
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel?.kind === 'panel' && sel.key.startsWith('tabla-extra-')) {
        removeMember(sel.key.split('~')[0]);
        select(null);
        toast('Tabla eliminada · Ctrl+Z para deshacer');
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel?.kind === 'panel' && sel.key.startsWith('cajon-')) {
        useStore.getState().removeDrawer(sel.key.split('-')[1]);
        toast('Cajón eliminado · Ctrl+Z para deshacer');
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [sel, select, removeMember, model]);

  return (
    <div className="app">
      {help && <Shortcuts onClose={() => setHelp(false)} />}
      <TopBar model={model} />
      <div className={`work ${compact ? 'compact' : ''}`} style={view === 'diseno' && !compact ? { gridTemplateColumns: `${layout.left}px 5px minmax(0,1fr) 5px ${layout.right}px` } : undefined}>
        {view === 'diseno' && (
          <>
            {compact ? (
              <div className={`drawer left ${drawer === 'left' ? 'open' : ''}`}>{drawer === 'left' && <LeftPanel model={model} />}</div>
            ) : (
              <>
                {layout.left > 0 ? <LeftPanel model={model} /> : <div />}
                <Splitter dir="v" onStart={() => (dragBase.current = layout)} onDrag={(d) => setLayout({ left: clamp(dragBase.current.left + d, 0, 600) })} onDouble={() => collapse('left')} />
              </>
            )}
            <div className="center" style={{ gridTemplateRows: bottomOpen ? `minmax(120px,1fr) 5px ${compact ? `min(${layout.bottom}px, 45vh)` : `${layout.bottom}px`}` : 'minmax(120px,1fr) 0 32px' }}>
              <div className="viewport">
                {typ.generate ? (
                  <Suspense fallback={<div className="empty">Cargando visor 3D…</div>}>
                    <ErrorBoundary area="la vista 3D">
                      <Viewer model={model} />
                    </ErrorBoundary>
                  </Suspense>
                ) : (
                  <div className="empty">La tipología "{typ.name}" está pendiente de implementación.</div>
                )}
                <ViewportTools />
                <IsolateBanner />
                <ContextMenu model={model} />
                {compact && (
                  <div className="drawer-btns">
                    <button className={`btn ${drawer === 'left' ? 'on' : ''}`} onClick={() => setDrawer(drawer === 'left' ? null : 'left')}>
                      {drawer === 'left' ? '✕' : '☰'} Configurar
                    </button>
                    <button className={`btn ${drawer === 'right' ? 'on' : ''}`} onClick={() => setDrawer(drawer === 'right' ? null : 'right')}>
                      {sel ? 'Pieza / selección' : 'Piezas'} {drawer === 'right' ? '✕' : '☰'}
                    </button>
                  </div>
                )}
                <div className="vp-status">
                  <span className="chip mono">
                    {Math.round(model.assembly.bbox.max[0] - model.assembly.bbox.min[0])} × {Math.round(model.assembly.bbox.max[1] - model.assembly.bbox.min[1])} × {Math.round(model.assembly.bbox.max[2] - model.assembly.bbox.min[2])} mm
                  </span>
                  <span className="chip hide-compact">Config. {String(project.params.assembly ?? '')}</span>
                  <span className="chip">{model.assembly.members.length} piezas · {model.assembly.joints.length} uniones</span>
                  <button className="chip hide-compact chip-btn" onClick={() => setHelp(true)} title="Todos los atajos de teclado">
                    ⌨ Atajos (?) · Shift+clic: varias · Ctrl+clic: una del grupo · Alt: herrajes de adentro
                  </button>
                </div>
              </div>
              {bottomOpen ? (
                <Splitter dir="h" onStart={() => (dragBase.current = layout)} onDrag={(d) => setLayout({ bottom: clamp(dragBase.current.bottom - d, 80, window.innerHeight - 200) })} onDouble={() => toggleBottom(false)} />
              ) : (
                <div />
              )}
              <BottomPanel model={model} />
            </div>
            {compact ? (
              <>
                <div className={`drawer right ${drawer === 'right' ? 'open' : ''}`}>{drawer === 'right' && <RightPanel model={model} />}</div>
                {drawer && <div className="drawer-back" onClick={() => setDrawer(null)} />}
              </>
            ) : (
              <>
                <Splitter dir="v" onStart={() => (dragBase.current = layout)} onDrag={(d) => setLayout({ right: clamp(dragBase.current.right - d, 0, 700) })} onDouble={() => collapse('right')} />
                {layout.right > 0 ? <RightPanel model={model} /> : <div />}
              </>
            )}
          </>
        )}
        {view === 'planos' && (
          <div className="full">
            <DrawingsView model={model} />
          </div>
        )}
        {view === 'catalogo' && (
          <div className="full">
            <CatalogView />
          </div>
        )}
        {view === 'proyectos' && (
          <div className="full">
            <ProjectsView />
          </div>
        )}
      </div>
      <Toast />
      <AskDialog />
      <ChoiceDialog />
      <PromptDialog />
    </div>
  );
}

/** Aviso arriba del 3D mientras hay piezas aisladas, con el botón para volver a ver todo. */
function IsolateBanner() {
  const isolated = useStore((s) => s.isolated);
  const hidden = useStore((s) => s.flags.hidden.length);
  if (!isolated) return null;
  return (
    <div style={{ position: 'absolute', top: 92, left: '50%', transform: 'translateX(-50%)', zIndex: 5, display: 'flex', gap: 8, alignItems: 'center', background: 'rgba(30,34,42,.92)', border: '1px solid #ffb02e', borderRadius: 8, padding: '5px 10px', fontSize: 13 }}>
      <span>◎ Vista aislada · {hidden} piezas ocultas (sus luces apagadas)</span>
      <button className="btn sm primary" onClick={() => useStore.getState().unisolate()} title="Volver a ver todo (I)">
        Mostrar todo (I)
      </button>
    </div>
  );
}
