import type { Member } from '../domain/types';
import type { Model } from '../engine/model';
import { useStore } from '../state/store';
import { useProject } from '../state/useModel';
import { Section, toast } from './widgets';

/** Pone o saca la tapa en extremos de piezas (claves "pieza:0|1"). */
export function setEndCaps(ends: { key: string; i: 0 | 1 }[], on: boolean) {
  const st = useStore.getState();
  const next = { ...(st.current().endCaps ?? {}) };
  for (const e of ends) next[`${e.key}:${e.i}`] = on;
  st.updateProject({ endCaps: next });
}

/** Extremos a la vista (sin nada contra ellos) de estas piezas. */
export function freeEnds(members: Member[]) {
  return members.flatMap((m) => ([0, 1] as const).filter((i) => m.ends[i].kind === 'libre').map((i) => ({ key: m.key, i, cap: m.ends[i].cap, m })));
}

/** Extremos de una pieza: a la vista (corte crudo) o con tapa. */
export default function EndCapsPanel({ m }: { m: Member }) {
  useProject();
  const ends = freeEnds([m]);
  if (!ends.length) return null;
  const n = ends.filter((e) => e.cap).length;
  return (
    <Section title={`Extremos (${n ? `${n} con tapa` : 'a la vista'})`} defaultOpen>
      {ends.map((e) => (
        <div key={e.i} className="row small" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '3px 0' }}>
          <span>Extremo {e.i === 0 ? 'A' : 'B'}</span>
          <div className="row" style={{ gap: 4 }}>
            <button className={`btn sm ${!e.cap ? 'on' : ''}`} onClick={() => setEndCaps([e], false)} title="Se ve el corte del perfil (con sus ranuras y orificios)">
              A la vista
            </button>
            <button className={`btn sm ${e.cap ? 'on' : ''}`} onClick={() => setEndCaps([e], true)} title="Tapa terminal del perfil (se suma a la lista de materiales)">
              Con tapa
            </button>
          </div>
        </div>
      ))}
      {ends.length > 1 && (
        <button className="btn sm" style={{ marginTop: 4 }} onClick={() => setEndCaps(ends, n < ends.length)}>
          {n < ends.length ? 'Tapa en los dos extremos' : 'Los dos a la vista'}
        </button>
      )}
      <div className="small muted" style={{ marginTop: 4 }}>
        Sólo los extremos que quedan libres. El color de las tapas se cambia haciendo clic en una tapa o en Terminación.
      </div>
    </Section>
  );
}

/** Para varias piezas elegidas a la vez. */
export function EndCapsMulti({ keys, model }: { keys: string[]; model: Model }) {
  useProject();
  const ends = freeEnds(model.assembly.members.filter((m) => keys.includes(m.key)));
  if (!ends.length) return null;
  const n = ends.filter((e) => e.cap).length;
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8, alignItems: 'center' }}>
      <span className="muted" style={{ fontSize: 12 }}>
        Extremos libres: {ends.length} ({n} con tapa)
      </span>
      {n < ends.length && (
        <button className="btn sm" onClick={() => (setEndCaps(ends, true), toast(`Tapa en ${ends.length} extremos`))}>
          Poner tapas
        </button>
      )}
      {n > 0 && (
        <button className="btn sm" onClick={() => (setEndCaps(ends, false), toast(`${ends.length} extremos a la vista`))}>
          Dejar a la vista
        </button>
      )}
    </div>
  );
}
