import { useMemo, useState } from 'react';
import type { Model } from '../engine/model';
import { connectedMembers, ledHex } from '../engine/leds';
import { useStore } from '../state/store';
import { useProject } from '../state/useModel';
import { updateLeds } from './ledActions';
import { Section, Switch } from './widgets';

export interface Lamp {
  name: string;
  keys: string[];
  ledIds: string[];
}

/** Lámparas del diseño: cada conjunto de piezas que se tocan y tiene tiras LED. */
export function useLamps(model: Model): Lamp[] {
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  return useMemo(() => {
    const leds = project.leds ?? [];
    const lit = [...new Set(leds.map((l) => l.member))].filter((k) => model.assembly.members.some((m) => m.key === k));
    const profOf = (id: string) => catalog.profiles.find((x) => x.id === id);
    const seen = new Set<string>();
    const out: { keys: string[]; ledIds: string[]; x: number; y: number }[] = [];
    for (const k of lit) {
      if (seen.has(k)) continue;
      const keys = connectedMembers(model.assembly.members, model.assembly.panels, profOf, k, project.groups ?? []);
      keys.forEach((x) => seen.add(x));
      const ms = model.assembly.members.filter((m) => keys.includes(m.key));
      out.push({ keys, ledIds: leds.filter((l) => keys.includes(l.member)).map((l) => l.id), x: Math.min(...ms.map((m) => m.start[0])), y: Math.min(...ms.map((m) => m.start[1])) });
    }
    // de izquierda a derecha (y de adelante hacia atrás): Lámpara 1, 2, ...
    out.sort((a, b) => a.x - b.x || a.y - b.y);
    return out.map((l, i) => ({ name: `Lámpara ${i + 1}`, keys: l.keys, ledIds: l.ledIds }));
  }, [project.leds, project.groups, model.assembly, catalog]);
}

/** Lista de lámparas al costado: prender / apagar, aislar y elegir cada una sin entrar a sus piezas. */
export default function LampsList({ model, defaultOpen = true }: { model: Model; defaultOpen?: boolean }) {
  const project = useProject();
  const lamps = useLamps(model);
  const isolated = useStore((s) => s.isolated);
  const ledsOn = useStore((s) => s.flags.ledsOn);
  const [hover, setHover] = useState<number | null>(null);
  if (!lamps.length) return null;
  const leds = project.leds ?? [];
  const pick = (l: Lamp) => useStore.setState({ multi: l.keys, selection: { kind: 'member', key: l.keys[0] }, ledEdit: null });
  return (
    <Section title={`Lámparas (${lamps.length})`} defaultOpen={defaultOpen}>
      {!ledsOn && <div className="small" style={{ color: '#ffb02e', marginBottom: 4 }}>Las luces están apagadas con 💡 LED arriba.</div>}
      {lamps.map((l, i) => {
        const mine = leds.filter((x) => l.ledIds.includes(x.id));
        const on = mine.some((x) => x.on !== false);
        const colors = [...new Set(mine.map((x) => ledHex(x.color)))].slice(0, 4);
        return (
          <div key={l.name} className="row small" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '3px 0', background: hover === i ? 'rgba(255,176,46,.08)' : undefined }} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <a href="#" onClick={(e) => (e.preventDefault(), pick(l))} title="Elegir las piezas de esta lámpara">
              {colors.map((c) => (
                <span key={c} style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 5, background: on ? c : '#4a4d52', marginRight: 3 }} />
              ))}
              {l.name} <span className="muted">· {mine.length} tiras, {l.keys.length} piezas</span>
            </a>
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <button className="btn sm" title="Ver sólo esta lámpara (las otras se ocultan y se apagan). I para volver." onClick={() => useStore.getState().isolate(l.keys)}>
                ◎ Aislar
              </button>
              <Switch on={on} onChange={(v) => updateLeds(l.ledIds, () => ({ on: v }))} />
            </div>
          </div>
        );
      })}
      {isolated && (
        <button className="btn sm" style={{ marginTop: 4 }} onClick={() => useStore.getState().unisolate()}>
          Mostrar todo
        </button>
      )}
      <div className="small muted" style={{ marginTop: 4 }}>Una lámpara son las piezas con luz que se tocan entre sí. Clic en el nombre para elegirla.</div>
    </Section>
  );
}
