import { Fragment } from 'react';
import { useStore } from '../state/store';
import { useProject } from '../state/useModel';
import { getTypology, TYPOLOGIES } from '../typologies/registry';
import { getPath, type ParamField } from '../typologies/types';
import { ColorField, Field, NumInput, Section, Switch, ask, toast } from './widgets';
import type { Model } from '../engine/model';
import { confirmLeave } from './leaveGuard';

let askOpen = false;

function ParamInput({ f, params }: { f: ParamField; params: Record<string, unknown> }) {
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
          <select className="inp" value={String(v)} onChange={(e) => set(typeof f.options?.[0]?.value === 'number' ? Number(e.target.value) : e.target.value)}>
            {f.options?.map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      );
    case 'profile': {
      const legs = catalog.profiles.find((p) => p.id === getPath(params, 'profiles.legs'));
      return (
        <Field label={f.label} wide>
          <select className="inp" value={String(v)} onChange={(e) => set(e.target.value)}>
            {catalog.profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nominal} · {p.name}
                {legs && f.path !== 'profiles.legs' && p.series !== legs.series ? '  ⚠ otra serie' : ''}
              </option>
            ))}
          </select>
        </Field>
      );
    }
    case 'surface':
      return (
        <Field label={f.label} wide>
          <select
            className="inp"
            value={String(v)}
            onChange={(e) => {
              set(e.target.value);
              const s = catalog.surfaces.find((x) => x.id === e.target.value);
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
          >
            {catalog.surfaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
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

export default function LeftPanel({ model }: { model: Model }) {
  const project = useProject();
  const templates = useStore((s) => s.templates);
  const newFromTemplate = useStore((s) => s.newFromTemplate);
  const restore = useStore((s) => s.restoreMembers);
  const typ = getTypology(project.typologyId);
  const cl = model.cutList;
  return (
    <aside className="side">
      <Section title="Diseño base">
        <div className="small muted" style={{ marginBottom: 6 }}>
          Acá van las medidas y la estructura base. Lo que agregás a mano (perfiles, tablas, tornillos) y cada pieza se editan seleccionándolos, en el panel derecho.
        </div>
        <select
          className="inp"
          value={project.baseOf ? project.baseOf : (() => {
            const t = templates.find((x) => x.name.trim().toLowerCase() === project.name.trim().toLowerCase());
            return t ? `tpl:${t.id}` : 'actual';
          })()}
          onChange={(e) => {
            const v = e.target.value;
            if (v === 'actual') return;
            if (v.startsWith('tpl:')) {
              const t = templates.find((x) => x.id === v.slice(4));
              if (t)
                confirmLeave().then((ok) => {
                  if (!ok) return;
                  newFromTemplate(t.id);
                  toast(`Abriste "${t.name}"`);
                });
              return;
            }
            confirmLeave().then((ok) => {
              if (!ok) return;
              const cur = useStore.getState().current();
              useStore.getState().openBase(v);
              toast(`${TYPOLOGIES.find((t) => t.id === v)?.name ?? v} base, limpio.${cur.baseOf ? '' : ` "${cur.name}" queda como estaba.`} Para conservar lo que hagas, Guardar le pone nombre.`);
            });
          }}
        >
          {!project.baseOf && !templates.some((x) => x.name.trim().toLowerCase() === project.name.trim().toLowerCase()) && (
            <option value="actual">{project.name} (sin guardar)</option>
          )}
          {templates.length > 0 && (
            <optgroup label="Mis diseños">
              {templates.map((t) => (
                <option key={t.id} value={`tpl:${t.id}`}>
                  {t.name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Tipologías base (siempre limpias)">
          {TYPOLOGIES.map((t) => (
            <option key={t.id} value={t.id} disabled={t.status === 'pendiente'}>
              {t.name}
              {t.status === 'pendiente' ? ' (pendiente)' : ''}
            </option>
          ))}
          </optgroup>
        </select>
        <div className="small muted" style={{ marginTop: 6 }}>
          {typ.description}
        </div>
        {project.removed.length > 0 && (
          <div className="row" style={{ marginTop: 8, justifyContent: 'space-between', padding: '6px 8px', background: '#2a2416', border: '1px solid #5a4a20', borderRadius: 4 }}>
            <span className="small" style={{ color: '#ffb02e' }}>{project.removed.length} pieza(s) base eliminada(s)</span>
            <button className="btn sm" onClick={restore} title="Vuelve a poner todas las patas, largueros y travesaños base borrados. Para recuperar una sola, usá la lista del panel derecho (sin nada seleccionado).">
              Recuperar todas
            </button>
          </div>
        )}
      </Section>
      {typ.schema.map((g) => (
        <Section key={g.id} title={g.title} defaultOpen={g.id !== 'joints' && g.id !== 'aesthetic'}>
          {g.fields
            .filter((f) => !f.visible || f.visible(project.params))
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
