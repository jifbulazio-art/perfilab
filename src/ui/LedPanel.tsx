import type { ReactNode } from 'react';
import { useStore } from '../state/store';
import { useProject } from '../state/useModel';
import type { FaceDir, LedStrip, Member, ProfileModel, Vec3 } from '../domain/types';
import { FACE_WORDS, connectedMembers, effLed, faceAxis, kelvinToHex, ledColorName, ledHex, memberFaces, slotsOnFace } from '../engine/leds';
import { addLed, copyLedsToMembers, copyToAllSlots, removeLeds, updateLeds } from './ledActions';
import { Field, NumInput, Section, Switch, toast } from './widgets';

const TEMPS: [number, string][] = [
  [2700, 'Cálida 2700'],
  [3000, 'Cálida 3000'],
  [4000, 'Neutra 4000'],
  [5000, 'Día 5000'],
  [6500, 'Fría 6500'],
];
const RGB_PRESETS = ['#ff2a2a', '#ff8a00', '#ffe600', '#2bff5a', '#00e5ff', '#2a6bff', '#a33bff', '#ff3bd1'];

/** Aspecto de la luz (color, brillo, difusor): para una tira o para muchas a la vez. */
export function LedLook({ l, up, mixed }: { l: LedStrip; up: (patch: Partial<LedStrip>) => void; mixed?: boolean }) {
  return (
    <>
      {mixed && <div className="small muted" style={{ marginBottom: 4 }}>Ahora tienen luces distintas: lo que elijas se aplica a todas (cada una conserva su largo y su canaleta).</div>}
          <Field label="Luz" wide>
            <div className="row" style={{ gap: 3, flexWrap: 'wrap' }}>
              {TEMPS.map(([k, n]) => (
                <button key={k} className={`btn sm ${l.color.kind === 'temp' && l.color.kelvin === k ? 'on' : ''}`} onClick={() => up({ color: { kind: 'temp', kelvin: k } })} title={`${k} K`}>
                  <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 5, background: kelvinToHex(k), marginRight: 4 }} />
                  {n}
                </button>
              ))}
            </div>
          </Field>
          {l.color.kind === 'temp' && (
            <Field label="Temperatura" help="Más bajo = más cálida (amarillenta); más alto = más fría (azulada).">
              <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                <input type="range" min={2200} max={7500} step={100} value={l.color.kelvin} onChange={(e) => up({ color: { kind: 'temp', kelvin: Number(e.target.value) } })} style={{ flex: 1 }} />
                <span className="mono small">{l.color.kelvin} K</span>
              </div>
            </Field>
          )}
          <Field label="RGB" wide help="Tira de color (RGB): elegí cualquiera.">
            <div className="row" style={{ gap: 3, flexWrap: 'wrap', alignItems: 'center' }}>
              {RGB_PRESETS.map((c) => (
                <button key={c} title={c} onClick={() => up({ color: { kind: 'rgb', hex: c } })} style={{ width: 18, height: 18, borderRadius: 9, border: l.color.kind === 'rgb' && l.color.hex === c ? '2px solid #fff' : '1px solid #555', background: c, cursor: 'pointer', padding: 0 }} />
              ))}
              <input type="color" value={l.color.kind === 'rgb' ? l.color.hex : ledHex(l.color)} onChange={(e) => up({ color: { kind: 'rgb', hex: e.target.value } })} style={{ width: 30, height: 20, padding: 0, border: 'none', background: 'none' }} title="Cualquier color" />
            </div>
          </Field>
          <Field label="Brillo">
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <input type="range" min={0.05} max={1} step={0.05} value={l.brightness} onChange={(e) => up({ brightness: Number(e.target.value) })} style={{ flex: 1 }} />
              <span className="mono small">{Math.round(l.brightness * 100)}%</span>
            </div>
          </Field>
          <Field label="Difusor" help="Tapa translúcida por dentro de la canaleta, cerca de la boca: la luz sale pareja, sin ver los puntitos de la tira.">
            <Switch on={l.diffuser} onChange={(on) => up({ diffuser: on })} />
          </Field>
          {l.diffuser && (
              <Field label="Tipo de difusor">
                <select className="inp" value={l.diffuserType ?? 'opal'} onChange={(e) => up({ diffuserType: e.target.value as LedStrip['diffuserType'] })}>
                  <option value="opal">Opal (lechoso, luz muy pareja)</option>
                  <option value="satinado">Satinado</option>
                  <option value="transparente">Transparente</option>
                </select>
              </Field>
          )}
    </>
  );
}

/** Cambiar de una vez la luz de muchas tiras (una lámpara, las elegidas o todas las del diseño). */
export function LedBulk({ ids, title, help, defaultOpen, children }: { ids: string[]; title: string; help?: string; defaultOpen?: boolean; children?: ReactNode }) {
  const project = useProject();
  const all = (project.leds ?? []).filter((x) => ids.includes(x.id));
  if (!all.length) return null;
  const l = all[0];
  const key = (x: LedStrip) => JSON.stringify([x.color, x.brightness, x.diffuser, x.diffuserType ?? 'opal'])
  const mixed = all.some((x) => key(x) !== key(l));
  const colors = [...new Set(all.map((x) => ledHex(x.color)))].slice(0, 6);
  const anyOn = all.some((x) => x.on !== false);
  return (
    <Section
      title={
        <>
          {title}{' '}
          {colors.map((c) => (
            <span key={c} style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 5, background: c, marginLeft: 2, verticalAlign: 'middle' }} />
          ))}
        </>
      }
      defaultOpen={defaultOpen}
    >
      {children}
      {help && <div className="small muted" style={{ marginBottom: 6 }}>{help}</div>}
      <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 6 }}>
        <span className="small">{children ? 'Todas encendidas' : 'Encendidas'}</span>
        <Switch on={anyOn} onChange={(on) => updateLeds(all.map((x) => x.id), () => ({ on }))} />
      </div>
      <LedLook l={l} mixed={mixed} up={(patch) => updateLeds(all.map((x) => x.id), () => patch)} />
    </Section>
  );
}

/** Esquema de la sección del perfil: las canaletas alrededor; clic agrega o elige la tira de esa canaleta. */
function SlotPicker({ m, p, leds, active }: { m: Member; p: ProfileModel; leds: LedStrip[]; active: string | null }) {
  const faces = memberFaces(m);
  // ubicación en el dibujo: las dos caras de un eje a los costados, las del otro arriba/abajo
  const [hAx, vAx] = (['x', 'y', 'z'] as const).filter((a) => a !== m.axis);
  const pos = (f: FaceDir): { left: string; top: string; w: number; h: number; vertical: boolean } => {
    const a = faceAxis(f);
    const plus = f[0] === '+';
    if (a === hAx) return { left: plus ? '86%' : '14%', top: '50%', w: 14, h: 54, vertical: true };
    void vAx;
    // el de arriba en pantalla es el "+" del eje vertical (arriba / atrás)
    return { left: '50%', top: plus ? '14%' : '86%', w: 54, h: 14, vertical: false };
  };
  const st = useStore.getState();
  return (
    <div style={{ position: 'relative', width: 150, height: 150, margin: '4px auto 30px' }}>
      <div style={{ position: 'absolute', left: '25%', top: '25%', width: '50%', height: '50%', background: '#3a3f47', border: '1px solid #5b6270', borderRadius: 4 }} />
      <div className="small muted" style={{ position: 'absolute', left: 0, right: 0, top: '44%', textAlign: 'center', fontSize: 10, pointerEvents: 'none' }}>
        {p.nominal}
      </div>
      {faces.map((f) => {
        const n = slotsOnFace(m, p, f);
        const ps = pos(f);
        return Array.from({ length: n }, (_, s) => {
          const here = leds.find((l) => l.face === f && Math.min(n - 1, l.slot ?? 0) === s);
          const frac = n === 1 ? 0 : (s / (n - 1) - 0.5) * 0.5;
          const left = ps.vertical ? ps.left : `calc(50% + ${frac * 100}%)`;
          const top = ps.vertical ? `calc(50% - ${frac * 100}%)` : ps.top;
          const isOn = !!here;
          return (
            <button
              key={`${f}${s}`}
              title={`Canaleta ${FACE_WORDS[f]}${n > 1 ? ` ${s + 1}` : ''}${isOn ? (here.id === active ? ' · clic de nuevo para QUITAR la tira' : ' · con tira LED: clic para editarla (clic derecho la quita)') : ' · clic para poner una tira LED'}`}
              onClick={() => {
                if (!here) return addLed(m, f, s, leds.find((l) => l.id === active) ?? leds[0]);
                if (here.id !== active) return st.setLedEdit(here.id);
                // segundo clic sobre la tira que ya se está editando: se quita (como un interruptor)
                removeLeds([here.id]);
                toast('Tira LED quitada · Ctrl+Z para deshacer');
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if (!here) return;
                removeLeds([here.id]);
                toast('Tira LED quitada · Ctrl+Z para deshacer');
              }}
              style={{
                position: 'absolute',
                left,
                top,
                transform: 'translate(-50%, -50%)',
                width: ps.vertical ? ps.w : ps.w / n,
                height: ps.vertical ? ps.h / n : ps.h,
                borderRadius: 3,
                cursor: 'pointer',
                border: here && here.id === active ? '2px solid #ffb02e' : '1px solid #6b7280',
                background: here ? (here.on === false ? '#4a4d52' : ledHex(here.color)) : '#1b1e24',
                boxShadow: here && here.on !== false ? `0 0 10px ${ledHex(here.color)}` : undefined,
                padding: 0,
              }}
            />
          );
        });
      })}
      {faces.map((f) => {
        const ps = pos(f);
        const a = faceAxis(f);
        return (
          <div key={`t${f}`} className="small muted" style={{ position: 'absolute', fontSize: 10, left: a === hAx ? (f[0] === '+' ? '100%' : '0%') : '50%', top: a === hAx ? '50%' : f[0] === '+' ? '0%' : '100%', transform: `translate(${a === hAx ? (f[0] === '+' ? '-30%' : '-70%') : '-50%'}, ${a === hAx ? '-50%' : f[0] === '+' ? '-110%' : '10%'})`, pointerEvents: 'none', whiteSpace: 'nowrap' }}>
            {FACE_WORDS[f]}
            {void ps}
          </div>
        );
      })}
      <div className="small muted" style={{ position: 'absolute', left: 0, right: 0, bottom: -26, textAlign: 'center', fontSize: 10 }}>
        clic: poner / editar · otro clic o clic derecho: quitar
      </div>
    </div>
  );
}

export default function LedPanel({ m, p, members, panels = [], profOf }: { m: Member; p: ProfileModel; members: Member[]; panels?: { key: string; min: Vec3; size: Vec3 }[]; profOf: (id: string) => ProfileModel | undefined }) {
  const project = useProject();
  const active = useStore((s) => s.ledEdit);
  const flags = useStore((s) => s.flags);
  const setFlags = useStore((s) => s.setFlags);
  const leds = (project.leds ?? []).filter((l) => l.member === m.key).map((l) => effLed(l, m.length));
  const l = leds.find((x) => x.id === active) ?? null;
  const multi = useStore((s) => s.multi);
  const ends = m.axis === 'z' ? ['abajo', 'arriba'] : m.axis === 'x' ? ['izquierda', 'derecha'] : ['adelante', 'atrás'];
  const up = (patch: Partial<LedStrip>) => l && updateLeds([l.id], () => patch);
  const upAll = (patch: Partial<LedStrip>) => updateLeds(leds.map((x) => x.id), () => patch);
  const lampKeys = connectedMembers(members, panels, profOf, m.key, project.groups ?? []);
  const lampIds = (project.leds ?? []).filter((x) => lampKeys.includes(x.member)).map((x) => x.id);
  return (
    <>
    <Section title={`Tiras LED${leds.length ? ` (${leds.length})` : ''}`} defaultOpen={leds.length > 0}>
      <div className="small muted" style={{ marginBottom: 4 }}>
        Clic en una canaleta del dibujo para ponerle una tira (pegada al fondo). Se extruye tirando de las bolitas naranjas en el 3D o escribiendo desde/hasta.
      </div>
      <SlotPicker m={m} p={p} leds={leds} active={l?.id ?? null} />
      {!l && leds.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
          {leds.map((x) => (
            <button key={x.id} className="btn sm" onClick={() => useStore.getState().setLedEdit(x.id)}>
              <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 5, background: x.on === false ? '#4a4d52' : ledHex(x.color), marginRight: 5 }} />
              {FACE_WORDS[x.face]}
              {slotsOnFace(m, p, x.face) > 1 ? ` ${(x.slot ?? 0) + 1}` : ''} · {Math.round(x.to - x.from)} mm{x.on === false ? ' · apagada' : ''}
            </button>
          ))}
        </div>
      )}
      {l && (
        <>
          <div className="small" style={{ margin: '2px 0 6px' }}>
            Editando: canaleta <b>{FACE_WORDS[l.face]}{slotsOnFace(m, p, l.face) > 1 ? ` ${(l.slot ?? 0) + 1}` : ''}</b> · {ledColorName(l.color)}{' '}
            <a href="#" className="small" style={{ marginLeft: 6 }} onClick={(e) => (e.preventDefault(), useStore.getState().setLedEdit(null))}>
              listo
            </a>
          </div>
          <Field label={`Desde (${ends[0]})`} help="mm desde la punta A de la pieza">
            <NumInput value={Math.round(Math.min(l.from, l.to) * 10) / 10} unit="mm" step={10} min={0} max={m.length} onChange={(v) => v != null && up({ from: Math.max(0, Math.min(v, l.to - 5)) })} />
          </Field>
          <Field label={`Hasta (${ends[1]})`}>
            <NumInput value={Math.round(Math.max(l.from, l.to) * 10) / 10} unit="mm" step={10} min={0} max={m.length} onChange={(v) => v != null && up({ to: Math.min(m.length, Math.max(v, l.from + 5)) })} />
          </Field>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap', margin: '0 0 8px' }}>
            <button className="btn sm" onClick={() => up({ from: 0, to: m.length, full: true })}>Todo el largo</button>
            <button className="btn sm" onClick={() => up({ from: 0, to: m.length / 2 })}>Mitad {ends[0]}</button>
            <button className="btn sm" onClick={() => up({ from: m.length / 2, to: m.length })}>Mitad {ends[1]}</button>
          </div>
          <Field label="Ancho de la tira" help={`Entra en la cámara de la canaleta (${p.slot.innerWidth} mm de ancho interior).`}>
            <NumInput value={l.width} unit="mm" step={1} min={3} max={Math.max(3, p.slot.innerWidth - 1)} onChange={(v) => v != null && up({ width: v })} />
          </Field>
          <LedLook l={l} up={up} />
          {l.diffuser && (
            <>
              <Field label="Difusor desde / hasta" help="Por defecto, igual que la tira. Podés hacerlo más largo (p. ej. toda la canaleta) o más corto.">
                <div className="row" style={{ gap: 4 }}>
                  <NumInput value={Math.round((l.diffFrom ?? l.from) * 10) / 10} unit="mm" step={10} min={0} max={m.length} width={70} onChange={(v) => v != null && up({ diffFrom: Math.max(0, v) })} />
                  <NumInput value={Math.round((l.diffTo ?? l.to) * 10) / 10} unit="mm" step={10} min={0} max={m.length} width={70} onChange={(v) => v != null && up({ diffTo: Math.min(m.length, v) })} />
                </div>
              </Field>
              {(l.diffFrom != null || l.diffTo != null) && (
                <button className="btn sm" style={{ marginBottom: 6 }} onClick={() => up({ diffFrom: undefined, diffTo: undefined })}>
                  Difusor igual a la tira
                </button>
              )}
            </>
          )}
          <div className="row" style={{ gap: 4, flexWrap: 'wrap', margin: '6px 0' }}>
            <button className="btn sm" title="Pone esta misma tira (largo, color, brillo y difusor) en todas las canaletas de esta pieza que todavía no tienen" onClick={() => toast(`${copyToAllSlots(l, m, p)} tiras copiadas a las otras canaletas`)}>
              Copiar a todas las canaletas
            </button>
            {leds.length > 1 && (
              <button className="btn sm" title="Todas las tiras de esta pieza quedan con este color, brillo y difusor (cada una conserva su largo)" onClick={() => (upAll({ color: l.color, brightness: l.brightness, width: l.width, diffuser: l.diffuser, diffuserType: l.diffuserType }), toast('Todas las tiras de la pieza iguales a esta'))}>
                Igualar las {leds.length} tiras
              </button>
            )}
            {multi.length > 1 && (
              <button
                className="btn sm"
                title="Copia las tiras de esta pieza a las otras piezas seleccionadas (misma canaleta y largo; reemplaza las que tenían)"
                onClick={() => {
                  const ks = useStore.getState().multi;
                  toast(`${copyLedsToMembers(m, members.filter((x) => ks.includes(x.key) && x.key !== m.key), profOf)} tiras copiadas a las piezas seleccionadas`);
                }}
              >
                Copiar a las {multi.length - 1} piezas seleccionadas
              </button>
            )}
            <button className="btn sm danger" onClick={() => removeLeds([l.id])}>
              Quitar esta tira
            </button>
          </div>
        </>
      )}
      {l && (
        <div className="row" style={{ gap: 8, alignItems: 'center', marginTop: 4 }}>
          <span className="small">Esta tira encendida</span>
          <Switch on={l.on !== false} onChange={(on) => up({ on })} />
        </div>
      )}
      {leds.length > 1 && (
        <div className="row" style={{ gap: 8, alignItems: 'center', marginTop: 4 }}>
          <span className="small">Las {leds.length} tiras de este perfil encendidas</span>
          <Switch on={leds.some((x) => x.on !== false)} onChange={(on) => upAll({ on })} />
        </div>
      )}
      {(() => {
        // todo el conjunto (la lámpara): las piezas que se tocan con esta, aunque sean de otros perfiles
        const keys = connectedMembers(members, panels, profOf, m.key, project.groups ?? []);
        const lamp = (project.leds ?? []).filter((x) => keys.includes(x.member));
        const pieces = new Set(lamp.map((x) => x.member)).size;
        if (!lamp.some((x) => x.member !== m.key)) return null;
        return (
          <div className="row" style={{ gap: 8, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
            <span className="small" title="Todas las piezas que se tocan con esta (directamente o a través de otras), como una lámpara entera">
              Toda la lámpara encendida <span className="muted">({lamp.length} tiras en {pieces} piezas)</span>
            </span>
            <Switch on={lamp.some((x) => x.on !== false)} onChange={(on) => updateLeds(lamp.map((x) => x.id), () => ({ on }))} />
            <a href="#" className="small" title="Elige todas las piezas de esta lámpara (para ver cuáles son, moverlas o copiarlas)" onClick={(e) => (e.preventDefault(), useStore.setState({ multi: keys, selection: { kind: 'member', key: m.key }, ledEdit: null }))}>
              ver cuáles
            </a>
          </div>
        );
      })()}
      <div className="small muted" style={{ marginTop: 4 }}>
        {flags.ledsOn ? 'Todas las tiras del diseño se prenden y apagan juntas con 💡 LED arriba; la oscuridad del entorno, en Luz.' : (
          <>
            Las tiras del diseño están apagadas con 💡 LED arriba.{' '}
            <a href="#" onClick={(e) => (e.preventDefault(), setFlags({ ledsOn: true }))}>Prenderlas</a>
          </>
        )}
      </div>
    </Section>
    {leds.length > 1 && <LedBulk ids={leds.map((x) => x.id)} title={`Luz de las ${leds.length} tiras de este perfil`} help="Color, brillo y difusor para todas las tiras de esta pieza a la vez (cada una conserva su largo)." defaultOpen={false} />}
    {lampIds.length > leds.length && (
      <LedBulk ids={lampIds} title={`Luz de toda la lámpara (${lampIds.length} tiras)`} help="Todas las tiras de las piezas que se tocan con esta: probá cálida, fría o RGB de una vez." defaultOpen={!active} />
    )}
    </>
  );
}

