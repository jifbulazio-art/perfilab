import { useMemo, useState } from 'react';
import type { Model } from '../engine/model';
import { FACE_WORDS, connectedMembers, ledHex } from '../engine/leds';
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
      const keys = connectedMembers(model.assembly.members, [], profOf, k, project.groups ?? []);
      keys.forEach((x) => seen.add(x));
      const ms = model.assembly.members.filter((m) => keys.includes(m.key));
      out.push({ keys, ledIds: leds.filter((l) => keys.includes(l.member)).map((l) => l.id), x: Math.min(...ms.map((m) => m.start[0])), y: Math.min(...ms.map((m) => m.start[1])) });
    }
    // de izquierda a derecha (y de adelante hacia atrás): Lámpara 1, 2, ...
    out.sort((a, b) => a.x - b.x || a.y - b.y);
    return out.map((l, i) => ({ name: `Lámpara ${i + 1}`, keys: l.keys, ledIds: l.ledIds }));
  }, [project.leds, project.groups, model.assembly, catalog]);
}

/** Filas de lámparas: prender / apagar, aislar, elegir, y desplegar para apagar tira por tira. */
export function LampRows({ model }: { model: Model }) {
  const project = useProject();
  const lamps = useLamps(model);
  const isolated = useStore((s) => s.isolated);
  const ledsOn = useStore((s) => s.flags.ledsOn);
  const [open, setOpen] = useState<Set<string>>(new Set());
  if (!lamps.length) return null;
  const leds = project.leds ?? [];
  const label = (k: string) => model.assembly.members.find((m) => m.key === k);
  const pick = (keys: string[]) => useStore.setState({ multi: keys.length > 1 ? keys : [], selection: { kind: 'member', key: keys[0] }, ledEdit: null });
  const dot = (c: string, on: boolean) => <span key={c} style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 5, background: on ? c : '#4a4d52', marginRight: 3 }} />;
  return (
    <div style={{ marginBottom: 8 }}>
      {!ledsOn && <div className="small" style={{ color: '#ffb02e', marginBottom: 4 }}>Las luces están apagadas con 💡 LED arriba.</div>}
      {lamps.map((l) => {
        const mine = leds.filter((x) => l.ledIds.includes(x.id));
        const on = mine.some((x) => x.on !== false);
        const colors = [...new Set(mine.map((x) => ledHex(x.color)))].slice(0, 4);
        const isOpen = open.has(l.name);
        const toggle = () => setOpen((o) => { const n = new Set(o); if (n.has(l.name)) n.delete(l.name); else n.add(l.name); return n; });
        return (
          <div key={l.name} className="lamp-row" style={{ borderBottom: '1px solid rgba(255,255,255,.06)', padding: '3px 0' }}>
            <div className="row small" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                <button className="btn sm ghost" style={{ padding: '0 4px', minWidth: 18 }} title={isOpen ? 'Cerrar' : 'Ver sus tiras una por una'} onClick={toggle}>{isOpen ? '▾' : '▸'}</button>
                <a href="#" onClick={(e) => (e.preventDefault(), pick(l.keys))} title="Elegir las piezas de esta lámpara" style={{ color: 'inherit', textDecoration: 'none', whiteSpace: 'nowrap' }}>
                  {colors.map((c) => dot(c, on))}
                  <b style={{ fontWeight: 600 }}>{l.name}</b> <span className="muted">· {mine.length} {mine.length === 1 ? 'tira' : 'tiras'}</span>
                </a>
              </span>
              <span className="row" style={{ gap: 6, alignItems: 'center' }}>
                <button className="btn sm" title="Ver sólo esta lámpara (las otras se ocultan y se apagan). I para volver." onClick={() => useStore.getState().isolate(l.keys)}>◎</button>
                <Switch on={on} onChange={(v) => updateLeds(l.ledIds, () => ({ on: v }))} />
              </span>
            </div>
            {isOpen && mine.map((x) => {
              const m = label(x.member);
              return (
                <div key={x.id} className="row small" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '2px 0 2px 26px' }}>
                  <a href="#" onClick={(e) => (e.preventDefault(), useStore.setState({ multi: [], selection: { kind: 'member', key: x.member }, ledEdit: x.id }))} style={{ color: 'inherit', textDecoration: 'none' }} title="Ir a esta tira">
                    {dot(ledHex(x.color), x.on !== false)}
                    {m ? <><span className="pid">{m.id}</span> {m.label}</> : x.member} <span className="muted">· {FACE_WORDS[x.face]}</span>
                  </a>
                  <Switch on={x.on !== false} onChange={(v) => updateLeds([x.id], () => ({ on: v }))} />
                </div>
              );
            })}
          </div>
        );
      })}
      {isolated && (
        <button className="btn sm" style={{ marginTop: 4 }} onClick={() => useStore.getState().unisolate()}>
          Mostrar todo
        </button>
      )}
      <div className="small muted" style={{ marginTop: 4 }}>Cada lámpara son los perfiles con luz que se tocan entre sí. ▸ despliega sus tiras; ◎ deja sólo esa a la vista; clic en el nombre la elige.</div>
    </div>
  );
}

/** Lámparas como sección propia (cuando hay algo elegido, cerrada). */
export default function LampsList({ model, defaultOpen = true }: { model: Model; defaultOpen?: boolean }) {
  const lamps = useLamps(model);
  if (!lamps.length) return null;
  return (
    <Section title={`Lámparas (${lamps.length})`} defaultOpen={defaultOpen}>
      <LampRows model={model} />
    </Section>
  );
}
