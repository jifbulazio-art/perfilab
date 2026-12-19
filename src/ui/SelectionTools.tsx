import { EndCapsMulti } from './EndCapsPanel';
import { LedBulk } from './LedPanel';
import { groupOf, rotationOf, useStore } from '../state/store';
import type { Model } from '../engine/model';
import { piecesCenter } from '../viewer/rotation';
import { Section, toast } from './widgets';
import { connectedMembers } from '../engine/leds';
import { updateLeds } from './ledActions';

/** piezas elegidas ahora (una o varias) */
export function pickedKeys(): string[] {
  const st = useStore.getState();
  const sel = st.selection;
  if (!sel || (sel.kind !== 'member' && sel.kind !== 'panel')) return [];
  return st.multi.includes(sel.key) && st.multi.length > 1 ? [...st.multi] : [sel.key];
}

export function groupSelection() {
  const keys = pickedKeys();
  if (keys.length < 2) return toast('Seleccioná dos o más piezas (recuadro o Ctrl+clic) para agruparlas.');
  useStore.getState().groupKeys(keys);
  toast(`Grupo de ${keys.length} piezas: un clic en cualquiera elige todo · Ctrl+Shift+G para desagrupar`);
}

export function ungroupSelection() {
  const st = useStore.getState();
  const keys = pickedKeys();
  const p = st.current();
  if (!keys.some((k) => groupOf(p, k))) return toast('Lo seleccionado no está agrupado.');
  st.ungroupKeys(keys);
  toast('Desagrupado: ahora cada pieza se elige sola.');
}

/** Agrupar / desagrupar y girar (sólo vista) lo seleccionado */
export default function SelectionTools({ model, compact }: { model: Model; compact?: boolean }) {
  const sel = useStore((s) => s.selection);
  useStore((s) => s.isolated);
  const multi = useStore((s) => s.multi);
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const catalog = useStore((s) => s.catalog);
  if (!sel || (sel.kind !== 'member' && sel.kind !== 'panel')) return null;
  const keys = multi.includes(sel.key) && multi.length > 1 ? multi : [sel.key];
  const groups = new Set(keys.map((k) => groupOf(project, k)).filter(Boolean));
  const oneGroup = groups.size === 1 && keys.every((k) => groupOf(project, k));
  const rot = keys.map((k) => rotationOf(project, k)).find(Boolean);
  const rotated = keys.some((k) => rotationOf(project, k)?.angle);
  const st = useStore.getState();
  const turn = (deg: number) => st.rotateKeys(keys, deg, piecesCenter(keys, model.assembly, catalog));
  const selLeds = keys.length > 1 ? (project.leds ?? []).filter((l) => keys.includes(l.member)).map((l) => l.id) : [];
  return (
    <>
    {selLeds.length > 0 && <LedBulk ids={selLeds} title={`Luz de las tiras elegidas (${selLeds.length})`} help="Todas las tiras de las piezas seleccionadas a la vez." defaultOpen />}
    <Section title={keys.length > 1 ? `Selección (${keys.length} piezas)` : 'Agrupar y girar'} defaultOpen={!compact || rotated || groups.size > 0}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {keys.length > 1 && !oneGroup && (
          <button className="btn sm" title="Un clic en cualquiera de estas piezas elige todas (Ctrl+G)" onClick={groupSelection}>
            ⧉ Agrupar
          </button>
        )}
        {groups.size > 0 && (
          <button className="btn sm" title="Ctrl+Shift+G" onClick={ungroupSelection}>
            ⧈ Desagrupar
          </button>
        )}
        {useStore.getState().isolated ? (
          <button className="btn sm on" title="Volver a ver todo (I)" onClick={() => st.unisolate()}>
            ◎ Mostrar todo
          </button>
        ) : (
          <button className="btn sm" title="Deja a la vista sólo esto (las otras piezas se ocultan y sus luces se apagan). I para volver." onClick={() => st.isolate(keys)}>
            ◎ Aislar (I)
          </button>
        )}
        {oneGroup && <span className="muted" style={{ fontSize: 12, alignSelf: 'center' }}>Agrupadas · Ctrl+clic (u otro clic) en una pieza la elige sola</span>}
      </div>
      {keys.length > 1 && <EndCapsMulti keys={keys} model={model} />}
      {(() => {
        const leds = project.leds ?? [];
        const mine = leds.filter((l) => keys.includes(l.member));
        const profOf = (id: string) => catalog.profiles.find((x) => x.id === id);
        const lampKeys = new Set(keys.flatMap((k) => connectedMembers(model.assembly.members, model.assembly.panels, profOf, k, project.groups ?? [])));
        const lamp = leds.filter((l) => lampKeys.has(l.member));
        if (!lamp.length) return null;
        const btn = (list: typeof leds, what: string) => {
          const anyOn = list.some((l) => l.on !== false);
          return (
            <button className="btn sm" onClick={() => (updateLeds(list.map((l) => l.id), () => ({ on: !anyOn })), toast(`${list.length} tiras ${anyOn ? 'apagadas' : 'prendidas'}`))}>
              💡 {anyOn ? 'Apagar' : 'Prender'} {what} ({list.length})
            </button>
          );
        };
        return (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {mine.length > 0 && btn(mine, 'las tiras elegidas')}
            {lamp.length > mine.length && btn(lamp, 'toda la lámpara')}
          </div>
        );
      })()}
      <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
        Girar (sólo vista){rot?.angle ? `: ${Math.round(rot.angle * 10) / 10}°` : ''}
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {[-90, -45, -15, 15, 45, 90].map((d) => (
          <button key={d} className="btn sm" onClick={() => turn(d)} title={`Girar ${Math.abs(d)}° ${d > 0 ? 'antihorario' : 'horario'} visto desde arriba`}>
            {d > 0 ? '↺' : '↻'} {Math.abs(d)}°
          </button>
        ))}
      </div>
      {rotated && (
        <>
          <button className="btn sm" style={{ marginTop: 8 }} onClick={() => st.resetRotation(keys)}>
            ⟲ Restablecer orientación
          </button>
          <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>
            Girada (sólo vista): podés mover y estirar con las flechas siguiendo su orientación actual. Al restablecer vuelve a su eje original y conserva los cambios. Las medidas y los planos usan siempre la orientación original.
          </div>
        </>
      )}
    </Section>
    </>
  );
}
