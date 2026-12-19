import DesignPicker from './DesignPicker';
import { Fragment } from 'react';
import { useStore } from '../state/store';
import { useProject, useStableModel } from '../state/useModel';
import { getTypology } from '../typologies/registry';
import { getPath, setPath, type ParamField, type ParamGroup } from '../typologies/types';
import { ColorField, Field, NumInput, PreviewSelect, Section, Switch, ask, toast } from './widgets';
import type { Model } from '../engine/model';

let askOpen = false;

/** pieza por pieza / en blanco: con qué perfil salen las piezas nuevas */
function NewProfileDefault() {
  const project = useStore((s) => s.current());
  const catalog = useStore((s) => s.catalog);
  const setParam = useStore((s) => s.setParam);
  const v = (project.params.newProfileId as string | undefined) ?? '';
  return (
    <div className="field wide">
      <label title="Las patas y perfiles que agregues salen con este perfil (también se elige en ＋ Perfil, panel derecho)">Perfil para piezas nuevas</label>
      <select className="inp" value={v} onChange={(e) => setParam('newProfileId', e.target.value || undefined)}>
        <option value="">Igual al perfil del que sale</option>
        {catalog.profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nominal} · {p.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** un solo perfil para todo el bastidor (patas, largueros, travesaños y refuerzos) y para lo que se agregue */
function AllProfiles() {
  const project = useStore((s) => s.current());
  const catalog = useStore((s) => s.catalog);
  const setParam = useStore((s) => s.setParam);
  const pr = (project.params.profiles ?? {}) as Record<string, string | undefined>;
  const legs = pr.legs ?? '';
  const ids = ['legs', 'rails', 'cross', 'lower'].map((k) => pr[k] || legs);
  const same = ids.every((x) => x === ids[0]) ? ids[0] : '';
  return (
    <div className="field wide">
      <label title="Cambia de una vez el perfil de patas, largueros, travesaños y refuerzos (y el de los perfiles que agregues). Después podés cambiar cada grupo por separado abajo.">Perfil de todo el bastidor</label>
      <select
        className="inp"
        value={same}
        onChange={(e) => {
          const id = e.target.value;
          if (!id) return;
          setParam('profiles', { ...pr, legs: id, rails: id, cross: id, lower: id });
          setParam('newProfileId', id);
        }}
      >
        {!same && <option value="">Varios</option>}
        {catalog.profiles.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nominal} · {p.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ParamInput({ f, params }: { f: ParamField; params: Record<string, unknown> }) {
  const setParam = useStore((s) => s.setParam);
  const catalog = useStore((s) => s.catalog);
  const v = getPath(params, f.path);
  const set = (x: unknown) => {
    const proj = useStore.getState().current();
    const n = Object.keys(proj.memberColors ?? {}).length;
    if ((f.path === 'profileColor' || f.path === 'finish') && n > 0 && !askOpen) {
      askOpen = true;
      ask(`${n} pieza(s) tienen un color propio. ¿Aplicar el color general también a esas piezas? (Cancelar = mantener sus colores)`).then((ok) => {
        askOpen = false;
        if (ok) useStore.getState().updateProject({ memberColors: {} });
      });
    }
    setParam(f.path, x);
  };
  /** vista previa de un valor de este campo (sin aplicarlo) */
  const preview = (x: unknown, extra?: Record<string, unknown>) =>
    useStore.getState().setPreview(
      x === null
        ? null
        : (p) => {
            let params = setPath(p.params, f.path, x);
            for (const [k, val] of Object.entries(extra ?? {})) params = setPath(params, k, val);
            return { ...p, params };
          },
    );
  if (f.pending) {
    return (
      <Field label={<>{f.label}<span className="pending" title={f.pending}>pendiente</span></>} help={f.pending}>
        <Switch on={false} onChange={() => {}} disabled />
      </Field>
    );
  }
  switch (f.type) {
    case 'number':
      return (
        <Field label={f.label} help={f.help}>
          <NumInput value={Number(v ?? 0)} onChange={(x) => set(x ?? 0)} unit={f.unit} min={f.min} max={f.max} step={f.step} />
        </Field>
      );
    case 'bool': {
      const project = useStore.getState().current();
      const prefixes = getTypology(project.typologyId).toggleMembers?.[f.path];
      const gone = prefixes ? project.removed.filter((k) => prefixes.some((pre) => k.startsWith(pre))) : [];
      return (
        <Field
          label={
            <>
              {f.label}
              {gone.length > 0 && (
                <a href="#" className="small" style={{ marginLeft: 6, color: '#ffb02e' }} title="Volver a colocar las piezas borradas a mano" onClick={(e) => (e.preventDefault(), useStore.getState().updateProject({ removed: project.removed.filter((k) => !gone.includes(k)) }))}>
                  restaurar ({gone.length})
                </a>
              )}
            </>
          }
          help={f.help}
        >
          <Switch on={!!v} onChange={set} />
        </Field>
      );
    }
    case 'select':
      return (
        <Field label={f.label} help={f.help} wide>
          <PreviewSelect
            value={String(v)}
            options={(f.options ?? []).map((o) => ({ value: String(o.value), label: o.label, disabled: o.disabled }))}
            onPreview={(x) => preview(x === null ? null : typeof f.options?.[0]?.value === 'number' ? Number(x) : x)}
            onChange={(x) => set(typeof f.options?.[0]?.value === 'number' ? Number(x) : x)}
          />
        </Field>
      );
    case 'profile': {
      const legs = catalog.profiles.find((p) => p.id === getPath(params, 'profiles.legs'));
      return (
        <Field label={f.label} wide>
          <PreviewSelect
            value={String(v)}
            options={catalog.profiles.map((p) => ({ value: p.id, label: `${p.nominal} · ${p.name}${legs && f.path !== 'profiles.legs' && p.series !== legs.series ? '  ⚠ otra serie' : ''}` }))}
            onPreview={preview}
            onChange={set}
          />
        </Field>
      );
    }
    case 'surface':
      return (
        <Field label={f.label} wide>
          <PreviewSelect
            value={String(v)}
            options={catalog.surfaces.map((s) => ({ value: s.id, label: s.name }))}
            onPreview={(x) => {
              const s = x === null ? undefined : catalog.surfaces.find((q) => q.id === x);
              preview(x, s ? { topColor: s.color } : undefined);
            }}
            onChange={(x) => {
              set(x);
              const s = catalog.surfaces.find((q) => q.id === x);
              if (s) setParam('topColor', s.color);
              // espesor coherente con el material (p. ej. 25 mm de MDF → 8 mm de vidrio)
              const T = Number(params.topThickness ?? 0);
              if (s && s.thicknesses.length && !s.thicknesses.includes(T)) {
                const calada = params.topMount === 'calada';
                const pick = calada ? [...s.thicknesses].filter((x) => x <= 6).pop() ?? s.thicknesses[0] : s.thicknesses.includes(8) ? 8 : s.thicknesses[Math.floor(s.thicknesses.length / 2)];
                setParam('topThickness', pick);
                toast(`Espesor ajustado a ${pick} mm (espesores habituales de ${s.name}: ${s.thicknesses.join(', ')} mm)`);
              }
            }}
          />
        </Field>
      );
    case 'color':
      return (
        <Field label={f.label}>
          <ColorField value={String(v ?? '')} onChange={set} />
        </Field>
      );
  }
}

/** Diseño aceptado: sólo lo general (terminación, pie de las patas, uniones por defecto). */
const FROZEN_FIELDS = new Set(['footType', 'levelerHeight', 'footCapHeight']);
function frozenSchema(schema: ParamGroup[]): ParamGroup[] {
  const out: ParamGroup[] = [];
  const feet = schema.flatMap((g) => g.fields.filter((f) => FROZEN_FIELDS.has(f.path)));
  const aest = schema.find((g) => g.id === 'aesthetic');
  // los apoyos del vidrio pasan a ser de cada tabla (panel derecho)
  const PER_PANEL = new Set(['glassSupport', 'glassGap', 'glassMidSupports', 'glassGasket']);
  if (aest) out.push({ ...aest, fields: aest.fields.filter((f) => !PER_PANEL.has(f.path)) });
  if (feet.length) out.push({ id: 'pies', title: 'Pie de las patas', fields: feet });
  const j = schema.find((g) => g.id === 'joints');
  if (j) out.push({ ...j, title: 'Uniones (por defecto)' });
  return out;
}

export default function LeftPanel({ model: live }: { model: Model }) {
  const model = useStableModel(live);
  const project = useProject();
  const templates = useStore((s) => s.templates);
  const restore = useStore((s) => s.restoreMembers);
  const typ = getTypology(project.typologyId);
  const cl = model.cutList;
  return (
    <aside className="side">
      <Section title="Diseño base">
        <div className="small muted" style={{ marginBottom: 6 }}>
          Acá van las medidas y la estructura base. Lo que agregás a mano (perfiles, tablas, tornillos) y cada pieza se editan seleccionándolos, en el panel derecho.
        </div>
        <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
        <DesignPicker />
        {(() => {
          const t = templates.find((x) => x.name.trim().toLowerCase() === project.name.trim().toLowerCase());
          return (
            <button
              className="btn icon-btn danger"
              disabled={!t}
              title={t ? `Borrar "${t.name}" de Mis diseños` : 'Este diseño no está guardado en Mis diseños'}
              onClick={() =>
                t &&
                ask(`¿Borrar "${t.name}" de Mis diseños? No se puede deshacer.`).then((ok) => {
                  if (!ok) return;
                  useStore.getState().deleteDesign(t.id);
                  toast(`"${t.name}" borrado`);
                })
              }
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v5M9.2 6.5v5" /></svg>
            </button>
          );
        })()}
        </div>
        <div className="small muted" style={{ marginTop: 6 }}>
          {typ.description}
        </div>
        {project.frozen ? (
          <div className="small" style={{ marginTop: 8, padding: '6px 8px', background: '#16262a', border: '1px solid #1f5a52', borderRadius: 4, lineHeight: 1.5 }}>
            {typ.blank && (
              <div style={{ marginBottom: 6 }}>
                <b style={{ color: '#4cd9b0' }}>Estructura en blanco.</b> Con <b>＋ Perfil</b>: clic en el piso apoya un perfil crudo, parado o acostado (dirección en el panel derecho; se imanta a la línea de los otros); clic en la cara de un perfil saca otro desde ahí (hasta el de enfrente o libre). Después cada pieza se estira con su flecha o se mueve con M.
              </div>
            )}
            <b style={{ color: '#4cd9b0' }}>Edición pieza por pieza.</b> Cada perfil y cada tabla es independiente: seleccionalo y editalo en el panel derecho (largo, posición, perfil, pata, tabla calada o apoyada…). Las uniones se arman solas donde una pieza toca a otra. Acá queda sólo lo general.
            <div className="muted" style={{ marginTop: 4 }}>Ctrl+Z vuelve al diseño con medidas generales.</div>
          </div>
        ) : (
          <div style={{ marginTop: 8 }}>
            <button
              className="btn primary"
              style={{ width: '100%' }}
              title="Las piezas dejan de depender de las medidas generales: cada una se mueve, estira y configura por su cuenta"
              onClick={() => {
                useStore.getState().freeze();
                toast('Listo: ahora cada pieza se edita por su cuenta (Ctrl+Z deshace)');
              }}
            >
              Comenzar a editar pieza por pieza
            </button>
            <div className="small muted" style={{ marginTop: 4 }}>Primero armá la base con las medidas de abajo; al comenzar, todas las piezas pasan a ser sueltas y editables.</div>
          </div>
        )}
        {!project.frozen && project.removed.length > 0 && (
          <div className="row" style={{ marginTop: 8, justifyContent: 'space-between', padding: '6px 8px', background: '#2a2416', border: '1px solid #5a4a20', borderRadius: 4 }}>
            <span className="small" style={{ color: '#ffb02e' }}>{project.removed.length} pieza(s) base eliminada(s)</span>
            <button className="btn sm" onClick={restore} title="Vuelve a poner todas las patas, largueros y travesaños base borrados. Para recuperar una sola, usá la lista del panel derecho (sin nada seleccionado).">
              Recuperar todas
            </button>
          </div>
        )}
      </Section>
      {(project.frozen ? frozenSchema(typ.schema) : typ.schema).map((g) => (
        <Section key={`${g.id}${project.frozen ? '-f' : ''}`} title={g.title} defaultOpen={project.frozen ? g.id === 'aesthetic' || g.id === 'pies' : g.id !== 'joints' && g.id !== 'aesthetic'}>
          {g.id === 'struct' && !project.frozen && <AllProfiles />}
          {project.frozen && g.id === 'aesthetic' && <NewProfileDefault />}
          {g.fields
            .filter((f) => !f.pending && (!f.visible || f.visible(project.params)))
            .map((f) => (
              <ParamInput key={f.path} f={f} params={project.params} />
            ))}
        </Section>
      ))}
      <Section title="Resumen">
        <dl className="kv">
          <dt>Piezas de perfil</dt>
          <dd>{cl.pieces}</dd>
          <dt>Longitud total</dt>
          <dd>{cl.totalMeters.toFixed(2)} m</dd>
          {cl.byProfile.map((b) => (
            <Fragment key={b.profileId}>
              <dt className="small">
                · {b.name.split('·')[0]}
              </dt>
              <dd className="small">
                {b.meters.toFixed(2)} m
              </dd>
            </Fragment>
          ))}
          <dt>Uniones</dt>
          <dd>{model.assembly.joints.length}</dd>
          <dt>Perforaciones / roscas</dt>
          <dd>
            {cl.holes} / {cl.threads}
          </dd>
        </dl>
      </Section>
    </aside>
  );
}
