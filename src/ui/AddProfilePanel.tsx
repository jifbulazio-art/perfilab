import { newProfileOf, useStore } from '../state/store';
import { useProject } from '../state/useModel';
import type { Model } from '../engine/model';
import { Field, NumInput, Section, toast } from './widgets';

/** ＋ Perfil: con qué perfil, de qué largo y en qué dirección se agrega (antes de colocarlo) */
export default function AddProfilePanel({ model }: { model: Model }) {
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  const chosen = useStore((s) => s.addProfileId);
  const setChosen = useStore((s) => s.setAddProfileId);
  const freeLength = useStore((s) => s.freeLength);
  const setFreeLength = useStore((s) => s.setFreeLength);
  const addDir = useStore((s) => s.addDir);
  const setAddDir = useStore((s) => s.setAddDir);
  const addFlip = useStore((s) => s.addFlip);
  const setAddFlip = useStore((s) => s.setAddFlip);
  const update = useStore((s) => s.updateProject);
  const def = (project.params.newProfileId as string | undefined) || '';
  const name = (id: string) => {
    const p = catalog.profiles.find((x) => x.id === id);
    return p ? `${p.nominal} · ${p.name}` : id;
  };
  // los perfiles del diseño primero (los más usados arriba)
  const used = new Map<string, number>();
  for (const m of model.assembly.members) used.set(m.profileId, (used.get(m.profileId) ?? 0) + 1);
  const profiles = [...catalog.profiles].sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0));
  const eff = newProfileOf(project, chosen);
  const cube = catalog.profiles.find((x) => x.id === (eff ?? model.assembly.members[0]?.profileId))?.width ?? 40;
  const setDefault = (id: string) => {
    update({ params: { ...project.params, newProfileId: id || undefined } });
    toast(id ? `Perfil predeterminado del diseño: ${name(id)}` : 'Sin perfil predeterminado: cada perfil nuevo copia al perfil del que sale.');
  };
  return (
    <Section title="Nuevo perfil">
      <Field label="Perfil" wide>
        <select className="inp" value={chosen ?? ''} onChange={(e) => setChosen(e.target.value || null)}>
          <option value="">{def ? `Predeterminado del diseño (${name(def)})` : 'Igual al perfil del que sale'}</option>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nominal} · {p.name}
              {used.get(p.id) ? ` (${used.get(p.id)} en el diseño)` : ''}
            </option>
          ))}
        </select>
      </Field>
      <div className="row small" style={{ gap: 6, flexWrap: 'wrap', margin: '2px 0 8px' }}>
        {eff && eff !== def && (
          <button className="btn sm" onClick={() => setDefault(eff)} title="Todos los perfiles nuevos de este diseño salen con este perfil (se guarda con el diseño)">
            ★ Usar {catalog.profiles.find((x) => x.id === eff)?.nominal ?? ''} como predeterminado del diseño
          </button>
        )}
        {def && (
          <button className="btn sm" onClick={() => (setDefault(''), setChosen(null))} title="Sin predeterminado: cada perfil nuevo copia al perfil del que sale">
            Quitar predeterminado
          </button>
        )}
      </div>
      <Field label="Largo" help="Vacío = automático: sale chiquito, como un cubo (40 mm en un 40×40, 20 mm en un 20×20). Los que bajan hasta el piso o van de un perfil al de enfrente toman el largo justo. Después de colocarlo escribís el largo exacto (Enter) o lo estirás con la flecha.">
        <NumInput value={freeLength} allowNull placeholder={`auto: ${cube}`} width={110} min={5} step={10} unit="mm" onChange={(v) => setFreeLength(v == null ? null : Math.max(5, v))} />
      </Field>
      <Field label="Dirección" wide help="Automático: sale de la cara o va al perfil de enfrente. Las otras lo ponen en esa dirección, acostado sobre la cara o parado. Tecla G cambia, V invierte.">
        <div className="row" style={{ gap: 3, flexWrap: 'wrap' }}>
          {(
            [
              ['auto', 'Automático'],
              ['x', '↔ Izq–Der'],
              ['y', '⤢ Adel–Atrás'],
              ['z', '↕ Vertical'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={`btn sm ${addDir === k ? 'on' : ''}`} onClick={() => setAddDir(k)}>
              {l}
            </button>
          ))}
          {addDir !== 'auto' && (
            <button className={`btn sm ${addFlip ? 'on' : ''}`} onClick={() => setAddFlip(!addFlip)}>
              ⇄ Invertir
            </button>
          )}
        </div>
      </Field>
      <div className="small muted">Clic en el piso: perfil crudo apoyado (sin pie; el nivelador o tapón lo elegís después en sus extremos). Parado con Automático/Vertical, acostado con Izq–Der o Adel–Atrás. Clic en la cara de un perfil: sale desde ahí (hasta el de enfrente, o libre con Shift). Clic sobre una tabla: poste parado encima. Esc para salir.</div>
    </Section>
  );
}
