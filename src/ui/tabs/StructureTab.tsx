import { Fragment } from 'react';
import type { Model } from '../../engine/model';
import { useStore } from '../../state/store';
import { useProject } from '../../state/useModel';
import type { LoadSettings } from '../../domain/types';
import { Field, NumInput, Status, fmtN } from '../widgets';

export default function StructureTab({ model }: { model: Model }) {
  const project = useProject();
  const update = useStore((s) => s.updateProject);
  const select = useStore((s) => s.select);
  const L = project.loads;
  const setL = (p: Partial<LoadSettings>) => update({ loads: { ...L, ...p } });
  const st = model.structure;
  return (
    <div>
      <div className="note warn">
        Estimaciones simplificadas — <b>no constituyen una certificación estructural</b>. Para muebles que soportan personas, los resultados requieren validación técnica. Sin propiedades del fabricante (inercia, área, límite elástico), la aplicación no calcula y lo indica.
      </div>
      <div className="cols" style={{ gridTemplateColumns: '250px 1fr 1fr' }}>
        <div className="card">
          <h4>Cargas</h4>
          <Field label="Objetos repartidos">
            <NumInput value={L.distributedKg} onChange={(v) => setL({ distributedKg: v ?? 0 })} unit="kg" min={0} />
          </Field>
          <Field label="Carga puntual">
            <NumInput value={L.pointKg} onChange={(v) => setL({ pointKg: v ?? 0 })} unit="kg" min={0} />
          </Field>
          <Field label="Posición carga puntual">
            <NumInput value={Math.round(L.pointPosX * 100)} onChange={(v) => setL({ pointPosX: (v ?? 50) / 100 })} unit="%" min={0} max={100} step={5} />
          </Field>
          <Field label="Personas">
            <NumInput value={L.persons} onChange={(v) => setL({ persons: v ?? 0 })} unit="u" min={0} max={10} />
          </Field>
          <Field label="Peso por persona">
            <NumInput value={L.personKg} onChange={(v) => setL({ personKg: v ?? 80 })} unit="kg" min={0} />
          </Field>
          <Field label="Flecha admisible L /">
            <NumInput value={L.deflectionLimit} onChange={(v) => setL({ deflectionLimit: v ?? 300 })} min={50} max={1000} step={50} />
          </Field>
          <h4 style={{ marginTop: 10 }}>Resumen de cargas</h4>
          {st.loads.map((l) => (
            <div key={l.label} className="small" style={{ marginBottom: 3 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span>{l.label}</span>
                <span className="mono">{l.kg == null ? 'sin dato' : `${fmtN(l.kg, 1)} kg`}</span>
              </div>
              <div className="muted" style={{ fontSize: 10.5 }}>
                {l.note}
              </div>
            </div>
          ))}
        </div>
        <div>
          {st.checks.map((c) => (
            <div key={c.id} className="card" style={{ marginBottom: 8 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <b>{c.title}</b>
                <Status s={c.status} />
              </div>
              <div className="small muted" style={{ marginBottom: 4 }}>
                {c.memberIds.map((id) => {
                  const m = model.assembly.members.find((x) => x.id === id);
                  return (
                    <a key={id} href="#" className="pid" style={{ marginRight: 5 }} onClick={(e) => (e.preventDefault(), m && select({ kind: 'member', key: m.key }))}>
                      {id}
                    </a>
                  );
                })}
                · {c.formula}
              </div>
              <dl className="kv">
                {c.values.map((v) => (
                  <Fragment key={v.label}>
                    <dt>{v.label}</dt>
                    <dd>{v.value}</dd>
                  </Fragment>
                ))}
              </dl>
              {c.missing.length > 0 && (
                <div className="small" style={{ color: '#f5a623', marginTop: 4 }}>
                  Faltan datos: {c.missing.join('; ')}. Cargalos en Catálogo → Perfiles.
                </div>
              )}
            </div>
          ))}
        </div>
        <div>
          <div className="card" style={{ marginBottom: 8 }}>
            <h4>Estabilidad lateral</h4>
            {st.lateral.map((l) => (
              <div key={l.title} style={{ marginBottom: 6 }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <b className="small">{l.title}</b>
                  <Status s={l.status} />
                </div>
                <div className="small muted">{l.text}</div>
              </div>
            ))}
          </div>
          <div className="card">
            <h4>Hipótesis</h4>
            <ul className="small muted" style={{ paddingLeft: 16, margin: 0, lineHeight: 1.5 }}>
              {st.hypotheses.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
