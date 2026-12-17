import { useStore } from '../state/store';
import { useProject } from '../state/useModel';
import type { CornerMode, CornerNode } from '../domain/types';
import type { Model } from '../engine/model';
import { ColorField, Section, toast } from './widgets';

const NAMES: Record<CornerMode, string> = {
  normal: 'Normal (tornillos / escuadras)',
  bloque: 'Bloque externo (cubo)',
  triple: 'Escuadra triple (esquinero)',
};
const HELP: Record<CornerMode, string> = {
  normal: 'Cada par de perfiles con su tornillo axial o sus escuadras, como hasta ahora.',
  bloque: 'Cubo del tamaño del perfil en la esquina: cada perfil termina contra una cara y se atornilla al orificio central (se rosca la punta). No usa las ranuras: quedan libres para tiras LED. Los perfiles se acortan medio cubo en esa punta.',
  triple: 'Esquinero de 3 vías: el parado sube hasta arriba y los acostados llegan contra él. Una tapa cuadrada finita cubre la punta del parado y de ella salen brazos que entran en las ranuras de las caras de AFUERA: uno en cada acostado y dos pestañas en el parado, ajustados con prisioneros. No hace falta roscar las puntas.',
};

/** Elegir la unión de una esquina de 3 perfiles (y pasarla a todas las esquinas del diseño). */
function CornerChoice({ c, model }: { c: CornerNode; model: Model }) {
  const project = useProject();
  const mode: CornerMode = project.cornerModes?.[c.key] ?? 'normal';
  const ids = c.members.map((k) => model.assembly.members.find((m) => m.key === k)?.id ?? '?').join(' · ');
  const all = model.assembly.corners ?? [];
  const set = (m: CornerMode) => useStore.getState().setCornerMode([c.key], m);
  const opts: { m: CornerMode; ok: boolean; why?: string }[] = [
    { m: 'normal', ok: true },
    { m: 'bloque', ok: !!c.blockItem, why: c.nominal ? `no hay bloque ${c.nominal} en el catálogo` : 'los tres perfiles tienen que ser de la misma medida' },
    { m: 'triple', ok: !!c.tripleItem, why: c.nominal ? `no hay escuadra triple ${c.nominal} en el catálogo` : 'los tres perfiles tienen que ser de la misma medida' },
  ];
  return (
    <div style={{ marginBottom: 8 }}>
      <div className="small muted" style={{ marginBottom: 4 }}>
        Esquina {ids}
      </div>
      <div style={{ display: 'grid', gap: 4 }}>
        {opts.map((o) => (
          <button key={o.m} className={`btn sm ${mode === o.m ? 'on' : ''}`} style={{ textAlign: 'left' }} disabled={!o.ok} title={o.ok ? HELP[o.m] : `No disponible: ${o.why}`} onClick={() => set(o.m)}>
            {mode === o.m ? '● ' : '○ '}
            {NAMES[o.m]}
            {!o.ok && <span className="muted"> · no disponible</span>}
          </button>
        ))}
      </div>
      <div className="small muted" style={{ marginTop: 4 }}>
        {HELP[mode]}
      </div>
      {mode === 'bloque' && (
        <label className="row small" style={{ marginTop: 6, alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={project.params.cornerCaps !== false} onChange={(e) => useStore.getState().setParam('cornerCaps', e.target.checked)} />
          <span>Tapitas en los agujeros del cubo {project.params.cornerCaps === false ? '(sin tapitas: se ven el hueco y los tornillos)' : ''}</span>
        </label>
      )}
      {mode === 'bloque' && project.params.cornerCaps !== false && (
        <div className="row small" style={{ marginTop: 6, alignItems: 'center', gap: 6 }}>
          <span>Color de las tapitas del cubo</span>
          <ColorField value={String(project.params.cornerCapColor ?? project.params.capColor ?? '#1c1d20')} onChange={(col) => useStore.getState().setParam('cornerCapColor', col)} />
        </div>
      )}
      {all.length > 1 && mode !== 'normal' && all.some((x) => (project.cornerModes?.[x.key] ?? 'normal') !== mode) && (
        <button
          className="btn sm"
          style={{ marginTop: 4 }}
          onClick={() => {
            const ok = all.filter((x) => (mode === 'bloque' ? x.blockItem : x.tripleItem));
            useStore.getState().setCornerMode(ok.map((x) => x.key), mode);
            toast(`${NAMES[mode]} en ${ok.length} esquina${ok.length > 1 ? 's' : ''}${ok.length < all.length ? ` (${all.length - ok.length} sin pieza en el catálogo)` : ''}`);
          }}
        >
          Usar en todas las esquinas ({all.length})
        </button>
      )}
    </div>
  );
}

/** Sección del inspector: las esquinas de 3 perfiles en las que está esta pieza. */
export default function CornerPanel({ memberKey, model }: { memberKey: string; model: Model }) {
  const cs = (model.assembly.corners ?? []).filter((c) => c.members.includes(memberKey));
  if (!cs.length) return null;
  return (
    <Section title={`Esquina de 3 perfiles${cs.length > 1 ? ` (${cs.length})` : ''}`} defaultOpen>
      {cs.map((c) => (
        <CornerChoice key={c.key} c={c} model={model} />
      ))}
    </Section>
  );
}

export function CornerChoiceByKey({ cornerKey, model }: { cornerKey: string; model: Model }) {
  const c = (model.assembly.corners ?? []).find((x) => x.key === cornerKey);
  return c ? <CornerChoice c={c} model={model} /> : null;
}
