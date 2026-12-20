import { isGlassMaterial } from '../typologies/rectFrame';
import { Fragment, useMemo, useState } from 'react';
import { kindOfKey, useStore } from '../state/store';
import { dryRunProject } from '../state/history';
import { SLIDES, drawerDefaults, drawerInterior } from '../engine/drawers';
import { useProject, useStableModel } from '../state/useModel';
import { getTypology } from '../typologies/registry';
import type { Model } from '../engine/model';
import { markOf } from '../engine/cutlist';
import { bendingProps } from '../engine/structural';
import { resolvePrice, fmtMoney } from '../catalog/pricing';
import { buildSection } from '../catalog/section';
import type { DrawerDef, EdgeKey, JointSpec, Member, Panel, ProfileModel, Vec3 } from '../domain/types';
import { duplicateSelection } from './dupActions';
import SelectionTools from './SelectionTools';
import AddProfilePanel from './AddProfilePanel';
import LedPanel, { LedBulk } from './LedPanel';
import IsoBtn, { IsoButtons } from './IsoBtn';
import LampsList, { LampRows, useLamps } from './LampsList';
import CornerPanel, { CornerChoiceByKey } from './CornerPanel';
import EndCapsPanel, { setEndCaps } from './EndCapsPanel';
import { effLed, rotateFace } from '../engine/leds';
import { copyLedsToMembers, removeLeds } from './ledActions';
import { ParamInput } from './LeftPanel';
import { ActSelect, ColorField, Field, NumInput, PreviewSelect, Section, Switch, toast } from './widgets';
import { buildAccessories } from '../engine/accessories';
import { setBracketType, toggleBracketSide } from './bracketActions';
import { borePositions } from '../engine/joints';
import { buildAssembly } from '../engine/assembly';
import { changeProfiles } from '../engine/refit';
import { buildModel } from '../engine/model';
import { betweenPanelDef, extraGlassGap, isRectOutline } from '../engine/extraMembers';
import { panelFace, panelThickness, planeAxes, sectionExtents } from '../domain/geometry';
import { ownGeometryPatch } from '../engine/panelEdit';
import { reorient } from '../engine/reorient';
import { collinearMate } from '../engine/contacts';
import { memberToFixed } from '../engine/freeze';
import { shapeAllowed } from '../engine/panelShape';

function SectionPreview({ p, size = 120 }: { p: ProfileModel; size?: number }) {
  const g = buildSection(p);
  const s = (size - 10) / Math.max(p.width, p.height);
  const d = 'M' + g.outer.map(([x, y]) => `${(x * s + size / 2).toFixed(2)},${(-y * s + size / 2).toFixed(2)}`).join(' L') + ' Z';
  return (
    <svg width={size} height={size} style={{ background: '#0f1115', borderRadius: 4, border: '1px solid #2a303d' }}>
      <path d={d} fill="#9aa3b2" stroke="#d9dee7" strokeWidth={0.6} />
      {g.bores.map((b, i) => (
        <circle key={i} cx={b.c[0] * s + size / 2} cy={-b.c[1] * s + size / 2} r={b.r * s} fill="#0f1115" stroke={b.visualOnly ? '#5e6676' : '#d9dee7'} strokeWidth={0.5} strokeDasharray={b.visualOnly ? '2 1' : undefined} />
      ))}
    </svg>
  );
}

const endKind: Record<string, string> = { libre: 'Visible', tope: 'A tope', nivelador: 'Nivelador', tapon: 'Tapón-pie', oculto: 'Oculto' };
const faceTxt = (f: string) => f.replace('+', '+').toUpperCase();

/**
 * Largo de una pieza del diseño base: cambiarlo cambia la medida general que la
 * define (ancho, profundidad o altura), y todo el mueble se acomoda.
 */
const END_NAMES: Record<'x' | 'y' | 'z', [string, string]> = { x: ['izquierdo', 'derecho'], y: ['delantero', 'trasero'], z: ['de abajo', 'de arriba'] };

/** Largo de una pieza base: sólo esa pieza (por defecto) o el mueble entero. */
function BaseLength({ m }: { m: Member }) {
  const project = useProject();
  const [side, setSide] = useState<'1' | '0' | 'ambos'>('1');
  const param = m.axis === 'x' ? 'width' : m.axis === 'y' ? 'depth' : 'height';
  const name = { width: 'ancho', depth: 'profundidad', height: 'altura total' }[param];
  const cur = Number(project.params[param]);
  const trim = project.memberTrim?.[m.key] ?? [0, 0];
  const orig = m.length - trim[0] - trim[1];
  const ends = END_NAMES[m.axis];
  const setTrim = (t: [number, number]) => useStore.getState().setMemberTrim(m.key, t);
  return (
    <>
      <Field label="Largo" help="Sólo esta pieza: el resto del mueble no se mueve. Si un extremo deja de tocar la pieza a la que iba unido, esa unión se quita y el extremo queda libre (con tapa). También podés tirar de las bolitas naranjas de los extremos.">
        <NumInput
          value={Math.round(m.length * 10) / 10}
          unit="mm"
          step={10}
          min={10}
          onChange={(v) => {
            if (v == null || !(v >= 10)) return;
            const d = v - m.length;
            if (side === 'ambos') setTrim([trim[0] + d / 2, trim[1] + d / 2]);
            else if (side === '0') setTrim([trim[0] + d, trim[1]]);
            else setTrim([trim[0], trim[1] + d]);
          }}
        />
      </Field>
      <Field label="Se mueve" help="Qué extremo cambia al escribir el largo.">
        <select className="inp" value={side} onChange={(e) => setSide(e.target.value as typeof side)}>
          <option value="1">extremo {ends[1]}</option>
          <option value="0">extremo {ends[0]}</option>
          <option value="ambos">los dos (queda centrada)</option>
        </select>
      </Field>
      {(trim[0] !== 0 || trim[1] !== 0) && (
        <div className="row small" style={{ gap: 6, alignItems: 'center', margin: '2px 0 6px' }}>
          <span className="muted">
            Original {Math.round(orig * 10) / 10} mm ({trim[0] ? `${trim[0] > 0 ? '+' : ''}${trim[0]} ${ends[0]}` : ''}
            {trim[0] && trim[1] ? ', ' : ''}
            {trim[1] ? `${trim[1] > 0 ? '+' : ''}${trim[1]} ${ends[1]}` : ''})
          </span>
          <button className="btn sm" onClick={() => setTrim([0, 0])}>
            Volver al original
          </button>
        </div>
      )}
      {Number.isFinite(cur) && (
        <Field label={`Mueble: ${name}`} help={`Cambia el ${name} de todo el mueble: todas las piezas en esa dirección se ajustan juntas (es lo que hacía antes el campo Largo).`}>
          <NumInput
            value={Math.round(cur * 10) / 10}
            unit="mm"
            step={10}
            min={{ width: 200, depth: 150, height: 150 }[param]}
            onChange={(v) => {
              if (v == null || !(v > 0)) return;
              useStore.getState().setParam(param, v);
            }}
          />
        </Field>
      )}
    </>
  );
}

/** Varias piezas seleccionadas (Ctrl/Shift+clic): acciones en grupo. */
/** Elegir perfil para una o varias piezas, con vista previa al pasar el mouse. */
function ProfilePicker({ keys, model }: { keys: string[]; model: Model }) {
  const catalog = useStore((s) => s.catalog);
  const ms = keys.map((k) => model.assembly.members.find((m) => m.key === k)).filter((m): m is Member => !!m);
  const ids = new Set(ms.map((m) => m.profileId));
  const value = ids.size === 1 ? [...ids][0] : '';
  const base = ms.some((m) => !m.key.startsWith('extra-'));
  // el cálculo parte siempre del modelo real (no del de la vista previa)
  const real = () => {
    const st = useStore.getState();
    return buildModel(st.current(), st.catalog, st.inventory);
  };
  return (
    <>
      <PreviewSelect
        value={value}
        options={[...(value ? [] : [{ value: '', label: 'Varios', disabled: true }]), ...catalog.profiles.map((p) => ({ value: p.id, label: `${p.nominal} · ${p.name}` }))]}
        onPreview={(v) => {
          if (v === null || !v) return useStore.getState().setPreview(null);
          const m0 = real();
          useStore.getState().setPreview((p) => changeProfiles(p, m0, keys, v, catalog));
        }}
        onChange={(v) => {
          if (!v) return;
          const st = useStore.getState();
          const next = changeProfiles(st.current(), real(), keys, v, catalog);
          st.updateProject({ extraMembers: next.extraMembers, params: next.params });
          const p = catalog.profiles.find((x) => x.id === v);
          toast(`${keys.length > 1 ? `${keys.length} piezas` : 'Pieza'} con perfil ${p?.nominal ?? v}`);
        }}
      />
      {base && <div className="small muted" style={{ marginTop: 3 }}>Las piezas del diseño base cambian junto con su grupo (patas, largueros, travesaños) en las opciones generales.</div>}
    </>
  );
}

/** Duplicar (queda encima y se mueve) o espejar (copia del otro lado del mueble). */
function DupButtons({ keys }: { keys: string[] }) {
  return (
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
      <button className="btn sm" title="Copia en el mismo lugar y quedan las flechas para moverla (Ctrl+D · también Ctrl+C / Ctrl+V)" onClick={() => duplicateSelection(undefined, keys)}>
        Duplicar
      </button>
      <button className="btn sm" title="Copia espejada del otro lado del mueble, de izquierda a derecha (respecto del centro en X)" onClick={() => duplicateSelection('x', keys)}>
        Espejar ↔ X
      </button>
      <button className="btn sm" title="Copia espejada del otro lado del mueble, de adelante hacia atrás (respecto del centro en Y)" onClick={() => duplicateSelection('y', keys)}>
        Espejar ⤢ Y
      </button>
    </div>
  );
}

function MultiInspector({ keys, model }: { keys: string[]; model: Model }) {
  const ms = keys.map((k) => model.assembly.members.find((m) => m.key === k)).filter((m): m is Member => !!m);
  const st = useStore.getState();
  const catalog = useStore((s) => s.catalog);
  const project = useProject();
  return (
    <Section title={`${ms.length} piezas seleccionadas`}>
      <div className="small" style={{ marginBottom: 8, lineHeight: 1.6 }}>
        {ms.map((m) => (
          <span key={m.key} className="pid" style={{ marginRight: 6, cursor: 'pointer' }} title={`${m.label} · ${Math.round(m.length)} mm · clic para sacarla de la selección`} onClick={() => {
            const rest = useStore.getState().multi.filter((k) => k !== m.key);
            useStore.setState({ multi: rest.length > 1 ? rest : [], selection: rest.length ? { kind: kindOfKey(rest[rest.length - 1]), key: rest[rest.length - 1] } : null, moveMode: false });
          }}>
            {m.id}
          </span>
        ))}
      </div>
      <div className="small muted" style={{ marginBottom: 8 }}>Shift+clic suma o saca piezas (con su grupo). Ctrl+clic elige una sola pieza aunque esté agrupada. Alt+clic elige el herraje escondido adentro. Esc o clic en el vacío limpia la selección.</div>
      <Field label="Perfil" wide help="Para todas las seleccionadas. Se conservan las caras de afuera del mueble y las piezas que llegan a ellas se ajustan para seguir unidas.">
        <ProfilePicker keys={ms.map((m) => m.key)} model={model} />
      </Field>
      <Field label={<>Color{ms.some((m) => project.memberColors?.[m.key]) && <a href="#" className="small" style={{ marginLeft: 6, color: '#ffb02e' }} onClick={(e) => (e.preventDefault(), ms.forEach((m) => st.setMemberColor(m.key, null)))}>usar el general</a>}</>}>
        <ColorField value={(() => { const cs = new Set(ms.map((m) => project.memberColors?.[m.key] ?? '')); return cs.size === 1 ? [...cs][0] : ''; })()} onChange={(c) => ms.forEach((m) => st.setMemberColor(m.key, c))} />
      </Field>
      <GroupLength ms={ms} />
      {ms.some((m) => m.axis === 'z' && m.key.startsWith('extra-')) && <LegTools ms={ms} />}
      {(() => {
        const withLeds = ms.filter((m) => (project.leds ?? []).some((l) => l.member === m.key));
        if (!withLeds.length) return null;
        return (
          <Field label="Tiras LED" wide help="Copia las tiras de una pieza a todas las demás seleccionadas (misma canaleta, largo, color y difusor).">
            <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
              {withLeds.slice(0, 4).map((src) => (
                <button key={src.key} className="btn sm" onClick={() => toast(`${copyLedsToMembers(src, ms.filter((x) => x.key !== src.key), (id) => catalog.profiles.find((x) => x.id === id))} tiras copiadas`)}>
                  Copiar las de {src.id} a las demás
                </button>
              ))}
              <button className="btn sm danger" onClick={() => removeLeds((project.leds ?? []).filter((l) => ms.some((m) => m.key === l.member)).map((l) => l.id))}>
                Quitar todas
              </button>
            </div>
          </Field>
        );
      })()}
      <div className="small muted" style={{ margin: '4px 0 8px' }}>
        Mover todas juntas: <b>M</b> (o el botón) y arrastrá las flechas. Estirar: tirá de la punta de cualquiera y las paralelas se estiran lo mismo.
      </div>
      <DupButtons keys={keys} />
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button className="btn sm" disabled={!ms.some((m) => fijoDef(project, m.key))} onClick={() => (st.setTool('seleccionar'), st.setMoveMode(true), toast('Arrastrá las flechas: se mueven todas las seleccionadas · M o Esc para terminar'))}>
          Mover (M)
        </button>
        <button className="btn sm" title="Hacé clic después en la pieza de la que querés copiar el largo (p. ej. una pata). En las piezas base sólo cambia esa pieza." onClick={() => st.setCopyPick({ target: ms.map((m) => m.key), what: 'largo' })}>
          Copiar largo de…
        </button>
        <button className="btn sm" title="Hacé clic después en la pieza modelo: todas toman su largo, perfil, color y tapas (para cambiar sólo el perfil usá el campo Perfil de arriba)" onClick={() => st.setCopyPick({ target: ms.map((m) => m.key), what: 'todo' })}>
          Copiar diseño de…
        </button>
        <button className="btn sm" onClick={() => (st.setFlags({ hidden: [...st.flags.hidden, ...keys] }), st.select(null), toast(`${keys.length} piezas ocultas · Shift+O muestra todo`))}>
          Ocultar (O)
        </button>
        <button className="btn sm danger" onClick={() => removeMany(keys)}>
          Eliminar (Supr)
        </button>
      </div>
    </Section>
  );
}

function fijoDef(project: ReturnType<typeof useProject>, key: string) {
  const d = (project.extraMembers ?? []).find((x) => `extra-${x.id}` === key);
  return d?.kind === 'fijo' ? d : undefined;
}

/** Largo de todas las seleccionadas (piezas sueltas): crecen hacia el final; las patas, hacia arriba. */
function GroupLength({ ms }: { ms: Member[] }) {
  const project = useProject();
  const items = ms.map((m) => ({ m, d: fijoDef(project, m.key) })).filter((x) => x.d);
  if (!items.length) return null;
  const ls = new Set(items.map((x) => Math.round(x.m.length * 10) / 10));
  const value = ls.size === 1 ? [...ls][0] : null;
  return (
    <Field label="Largo" help={`Para ${items.length === ms.length ? 'todas' : `las ${items.length} piezas sueltas`}${value === null ? ' (hoy tienen largos distintos)' : ''}. Queda fijo el inicio (abajo, adelante o a la izquierda).`}>
      <NumInput
        value={value}
        allowNull
        unit="mm"
        min={10}
        onChange={(v) => {
          if (v === null || v < 10) return;
          const patches: Record<string, { length: number }> = {};
          for (const x of items) patches[x.d!.id] = { length: v };
          useStore.getState().updateExtraMembers(patches);
        }}
      />
    </Field>
  );
}

export function removeMany(keys: string[]) {
  const st = useStore.getState();
  // primero los agregados (pueden depender de piezas base)
  // tablas: por tabla (no por parte); la principal no se borra desde acá
  for (const id of new Set(keys.filter((k) => k.startsWith('cajon-')).map((k) => k.split('-')[1]))) st.removeDrawer(id);
  keys = [...new Set(keys.map((k) => k.split('~')[0]))].filter((k) => !k.startsWith('cajon-') && (!k.startsWith('tabla') || k.startsWith('tabla-extra-')));
  for (const k of [...keys].sort((a, b) => Number(b.startsWith('extra-')) - Number(a.startsWith('extra-')))) st.removeMember(k);
  st.select(null);
  toast(`${keys.length} piezas eliminadas · Ctrl+Z para deshacer`);
}

/** Nombre a gusto de cualquier pieza (perfil o tabla, agregada o del diseño base) */
/** clave estable de un herraje para ponerle nombre (los ids de la lista cambian con el diseño) */
function accLabelKey(ref: { type: string; [k: string]: unknown } | undefined): string | null {
  if (!ref) return null;
  if (ref.type === 'free-screw') return `acc:libre:${ref.id}`;
  if (ref.type === 'screw' && !ref.jointKey && !ref.uv) return null; // tornillos de escuadra: varios iguales
  if (ref.type === 'screw') return `acc:tornillo:${ref.jointKey ?? ref.jointId}:${(ref.uv as number[] | undefined)?.join(',') ?? ''}`;
  if (ref.type === 'bracket') return `acc:escuadra:${ref.jointKey}:${ref.side}`;
  if (ref.type === 'foot' || ref.type === 'cap') return `acc:${ref.type}:${ref.memberId}`;
  return null;
}

function NameField({ pkey, current }: { pkey: string; current: string }) {
  const project = useProject();
  const base = pkey.split('~')[0];
  const exM = (project.extraMembers ?? []).find((e) => `extra-${e.id}` === base);
  const exP = (project.extraPanels ?? []).find((e) => `tabla-extra-${e.id}` === base);
  const value = exM ? exM.label ?? project.labels?.[base] ?? current : exP ? exP.name ?? project.labels?.[base] ?? '' : project.labels?.[base] ?? '';
  const set = (v: string) => {
    const st = useStore.getState();
    if (exM) return st.updateExtraMember(exM.id, { label: v || undefined });
    if (exP) return st.updateExtraPanel(exP.id, { name: v || undefined });
    const labels = { ...(st.current().labels ?? {}) };
    if (v) labels[base] = v;
    else delete labels[base];
    st.updateProject({ labels });
  };
  return (
    <Field label="Nombre" wide>
      <input className="inp" value={value} placeholder={current} onChange={(e) => set(e.target.value)} />
    </Field>
  );
}

function MemberInspector({ m, model }: { m: Member; model: Model }) {
  const catalog = useStore((s) => s.catalog);
  const removeMember = useStore((s) => s.removeMember);
  const flags = useStore((s) => s.flags);
  const setFlags = useStore((s) => s.setFlags);
  const project = useProject();
  const p = catalog.profiles.find((x) => x.id === m.profileId)!;
  const joints = model.assembly.joints.filter((j) => j.a === m.key || j.b === m.key);
  const price = resolvePrice(catalog, { itemId: p.id, qty: m.length / 1000, supplierId: project.purchase.preferredSupplierId, currency: project.purchase.currency, finish: String(project.params.finish ?? 'natural') });
  const bp = bendingProps(m, p);
  const select = useStore((s) => s.select);
  return (
    <>
      <Section title={<><span className="pid">{m.id}</span> {m.label}</>}>
        {!m.key.startsWith('extra-') && <NameField pkey={m.key} current={m.label} />}
        <dl className="kv">
          <dt>Marca de corte</dt>
          <dd>{markOf(model.cutList, m.id)}</dd>
          <dt>Longitud de corte</dt>
          <dd style={{ color: '#ffb02e', fontWeight: 700 }}>{(Math.round(m.length * 10) / 10).toLocaleString('es-AR')} mm</dd>
          <dt>Perfil</dt>
          <dd>{p.nominal}</dd>
          <dt>Eje / ancho según</dt>
          <dd>
            {m.axis.toUpperCase()} / {m.widthAxis.toUpperCase()}
          </dd>
          <dt>Inicio (X,Y,Z)</dt>
          <dd>{m.start.map((v) => Math.round(v * 10) / 10).join(', ')}</dd>
          <dt>Extremo A</dt>
          <dd>
            {endKind[m.ends[0].kind]}
            {m.ends[0].cap ? ' + tapa' : ''}
          </dd>
          <dt>Extremo B</dt>
          <dd>
            {endKind[m.ends[1].kind]}
            {m.ends[1].cap ? ' + tapa' : ''}
          </dd>
          <dt>Flexión (vertical)</dt>
          <dd className="small">{bp.which.split(' ')[0]}</dd>
          <dt>Peso</dt>
          <dd>{p.weightPerM != null ? `${((p.weightPerM * m.length) / 1000).toFixed(2)} kg` : 'sin dato'}</dd>
          <dt>Costo</dt>
          <dd>{price ? fmtMoney((price.unitPrice * m.length) / 1000, project.purchase.currency) : 'sin precio'}</dd>
        </dl>
        <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'flex-start' }}>
          <SectionPreview p={p} />
          <div className="small muted" style={{ lineHeight: 1.45 }}>
            {p.name}
            <br />
            Ranura {p.slot.opening} mm{p.unconfirmed.includes('slot.opening') ? ' (a confirmar)' : ''}
            <br />
            Ø axial: {p.axial.diameter ?? 's/d'} · roscado: {p.axial.threaded}
          </div>
        </div>
        <Field label={<>Color de esta pieza{project.memberColors?.[m.key] && <a href="#" className="small" style={{ marginLeft: 6, color: '#ffb02e' }} onClick={(e) => (e.preventDefault(), useStore.getState().setMemberColor(m.key, null))}>usar el general</a>}</>}>
          <ColorField value={project.memberColors?.[m.key] ?? (project.params.finish === 'pintado' ? String(project.params.profileColor) : '')} onChange={(c) => useStore.getState().setMemberColor(m.key, c)} />
        </Field>
        <div className="small muted">Sólo esta pieza. El color general se cambia en Terminación (panel izquierdo).</div>
        <div className="row" style={{ marginTop: 10, gap: 6, flexWrap: 'wrap' }}>
          <button className="btn sm" title="Hacé clic después en otra pieza (p. ej. una pata) y esta toma su mismo largo" onClick={() => useStore.getState().setCopyPick({ target: m.key, what: 'largo' })}>
            Copiar largo de…
          </button>
          <button className="btn sm" title="Hacé clic después en otra pieza: esta toma su largo, perfil, color y tapas" onClick={() => useStore.getState().setCopyPick({ target: m.key, what: 'todo' })}>
            Copiar diseño de…
          </button>
        </div>
        <DupButtons keys={[m.key]} />
        <div className="row" style={{ marginTop: 10, gap: 6, flexWrap: 'wrap' }}>
          <IsoButtons keys={[m.key]} model={model} />
        </div>
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn sm" onClick={() => setFlags({ hidden: [...flags.hidden, m.key] })}>
            Ocultar
          </button>
          <button
            className="btn sm danger"
            onClick={() => {
              removeMember(m.key);
              useStore.getState().select(null);
              toast('Pieza eliminada · Ctrl+Z para deshacer');
            }}
          >
            Eliminar pieza
          </button>
        </div>
        {!m.key.startsWith('extra-') && <BaseLength m={m} />}
        {!m.key.startsWith('extra-') && (
          <div className="small muted" style={{ marginTop: 6 }}>
            Pieza base: su perfil y posición salen de los parámetros del panel izquierdo; el largo se puede cambiar sólo para esta pieza. Si la eliminás, se recupera desde la lista (panel derecho sin selección) o con "Recuperar todas".
          </div>
        )}
      </Section>
      {m.key.startsWith('extra-') && <ExtraEditor m={m} model={model} />}
      <EndCapsPanel m={m} />
      <CornerPanel memberKey={m.key} model={model} />
      <LedPanel m={m} p={p} members={model.assembly.members} panels={model.assembly.panels} profOf={(id) => catalog.profiles.find((x) => x.id === id)} />
      <Section title={`Mecanizados (${m.machining.length})`}>
        {m.machining.length === 0 && <div className="small muted">Sin mecanizados.</div>}
        {m.machining.map((h, i) => (
          <div key={i} className="small" style={{ padding: '4px 0', borderBottom: '1px solid #2a303d' }}>
            <span className="mono" style={{ color: '#ff8a8a' }}>
              {h.kind === 'roscado-extremo' ? `Rosca ${h.thread} × ${h.depth} mm · extremo ${h.face}` : `Ø${h.diameter} pasante · eje ${h.axis?.toUpperCase()} · @ ${h.position.toFixed(1)} mm`}
            </span>
            <div className="muted">
              {h.jointId && <span className="pid">{h.jointId}</span>} {h.note}
              {h.kind !== 'roscado-extremo' && ` · entrada ${faceTxt(h.face)}`}
            </div>
          </div>
        ))}
      </Section>
      <Section title={`Uniones (${joints.length})`}>
        {joints.map((j) => (
          <div key={j.key} className="row small" style={{ justifyContent: 'space-between', padding: '2px 0' }}>
            <span>
              <span className="pid">{j.id}</span> {j.label}
            </span>
            <button className="btn sm" onClick={() => select({ kind: 'joint', key: j.key })}>
              ver
            </button>
          </div>
        ))}
      </Section>
    </>
  );
}

function ScrewControls({ jointKey, uv, model }: { jointKey: string; uv: [number, number]; model: Model }) {
  const catalog = useStore((s) => s.catalog);
  const setOverride = useStore((s) => s.setJointOverride);
  const select = useStore((s) => s.select);
  const j = model.assembly.joints.find((x) => x.key === jointKey);
  const b = j && model.assembly.members.find((m) => m.key === j.b);
  if (!j || !b) return null;
  const pb = catalog.profiles.find((p) => p.id === b.profileId)!;
  const bores = borePositions(pb);
  const current = model.assembly.screws.filter((s) => s.jointKey === jointKey).map((s) => s.uv);
  const same = (p: [number, number], q: [number, number]) => Math.abs(p[0] - q[0]) < 0.5 && Math.abs(p[1] - q[1]) < 0.5;
  const idx = bores.findIndex((bp) => same(bp.uv, uv));
  return (
    <div style={{ marginTop: 10 }}>
      <Field label="Orificio de la pieza a tope" wide help={`Los 5 puntos de fijación del ${pb.nominal}. Al cambiarlo se rehacen los agujeros y el largo del tornillo.`}>
        <ActSelect
          className="inp"
          value={idx}
          onChange={(e) => {
            const target = bores[Number(e.target.value)].uv;
            const next = current.map((p) => (same(p, uv) ? target : p));
            setOverride(jointKey, { screwPoints: next, method: 'tornillo-axial' });
            select(null);
          }}
        >
          {bores.map((bp, i) => (
            <option key={i} value={i} disabled={i !== idx && current.some((p) => same(p, bp.uv))}>
              {bp.label}
            </option>
          ))}
        </ActSelect>
      </Field>
      <div className="row" style={{ marginTop: 6 }}>
        <button
          className="btn sm"
          onClick={() => {
            const next = current.filter((p) => !same(p, uv));
            setOverride(jointKey, next.length ? { screwPoints: next } : { method: 'solo-escuadras', screwPoints: undefined });
            select(null);
          }}
        >
          Quitar este tornillo
        </button>
        <button className="btn sm primary" title="Mover este tornillo a mano (se imanta a los orificios)" onClick={() => (useStore.getState().setMoving({ jointKey, uv }), useStore.getState().setTool('tornillo'))}>
          Mover libremente
        </button>
        <button
          className="btn sm"
          onClick={() => {
            const free = bores.find((bp) => !current.some((p) => same(p, bp.uv)));
            if (free) setOverride(jointKey, { screwPoints: [...current, free.uv], method: 'tornillo-axial' });
          }}
        >
          + Otro tornillo
        </button>
      </div>
      <div className="small muted" style={{ marginTop: 6 }}>Si quitás todos los tornillos, la unión queda sólo con escuadras (poné escuadras con la herramienta Escuadras).</div>
    </div>
  );
}

function AccessoryInspector({ id, model }: { id: string; model: Model }) {
  const catalog = useStore((s) => s.catalog);
  const project = useProject();
  const setParam = useStore((s) => s.setParam);
  const select = useStore((s) => s.select);
  const prims = useMemo(() => buildAccessories(model.assembly, catalog, String(project.params.capColor ?? '#1c1d20'), String(project.params.cornerCapColor ?? project.params.capColor ?? '#1c1d20'), project.params.cornerCaps !== false), [model.assembly, catalog, project.params.capColor, project.params.cornerCapColor, project.params.cornerCaps]);
  const p = prims.find((x) => x.id === id);
  if (!p || !p.info) return <div className="empty">El herraje ya no existe (cambió el diseño).</div>;
  const ref = p.info.ref;
  const lkey = accLabelKey(ref);
  const named = lkey ? project.labels?.[lkey] : undefined;
  return (
    <Section title={named ? `${named} · ${p.info.title}` : p.info.title}>
      {lkey && <NameField pkey={lkey} current={p.info.title} />}
      <dl className="kv">
        {p.info.lines.map(([k, v]) => (
          <Fragment key={k}>
            <dt>{k}</dt>
            <dd style={{ whiteSpace: 'normal' }}>{v}</dd>
          </Fragment>
        ))}
      </dl>
      {ref.type === 'bracket' && p.kind === 'bracket' && (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn sm" onClick={() => (toggleBracketSide(model, ref.jointKey, ref.side, p.pick.used), p.pick.used && select(null))}>
            {p.pick.used ? 'Quitar esta escuadra' : 'Poner escuadra acá'}
          </button>
          <button className="btn sm" onClick={() => setBracketType(ref.jointKey, p.type === 'interna' ? 'exterior' : 'interna')}>
            Cambiar a {p.type === 'interna' ? 'exterior' : 'interna'}
          </button>
        </div>
      )}
      {ref.type === 'corner' && <div style={{ marginTop: 8 }}><CornerChoiceByKey cornerKey={ref.key} model={model} /></div>}
      {ref.type === 'bracket' && <div className="small muted" style={{ marginTop: 6 }}>La escuadra va en el rincón de la unión; sólo puede estar en los lugares donde sus dos alas apoyan en los perfiles (herramienta Escuadras).</div>}
      {ref.type === 'screw' && ref.jointKey && ref.uv && <ScrewControls jointKey={ref.jointKey} uv={ref.uv} model={model} />}
      {ref.type === 'free-screw' && (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn sm primary" onClick={() => (useStore.getState().setMoving({ freeId: ref.id }), useStore.getState().setTool('tornillo'))}>
            Mover
          </button>
          <button className="btn sm danger" onClick={() => useStore.getState().removeFreeScrew(ref.id)}>
            Quitar tornillo (y su agujero)
          </button>
        </div>
      )}
      {ref.type === 'foot' && (
        <div style={{ marginTop: 10 }}>
          <Field label="Pie de las patas" wide>
            <ActSelect className="inp" value={String(project.params.footType ?? (project.params.levelers ? 'nivelador' : 'ninguno'))} onChange={(e) => setParam('footType', e.target.value)}>
              <option value="nivelador">Nivelador roscado (regulable)</option>
              <option value="tapon">Tapón plástico encastrado</option>
              <option value="ninguno">Sin pie</option>
            </ActSelect>
          </Field>
          {p.kind === 'cap' && (
            <Field label="Color">
              <ColorField value={String(project.params.capColor ?? '#1c1d20')} onChange={(c) => setParam('capColor', c)} />
            </Field>
          )}
          <div className="small muted">Se aplica a todas las patas.</div>
        </div>
      )}
      {ref.type === 'cap' && ref.end != null && (() => {
        const mm = model.assembly.members.find((x) => x.id === ref.memberId);
        return mm ? (
          <button className="btn sm" style={{ marginBottom: 6 }} onClick={() => (setEndCaps([{ key: mm.key, i: ref.end! }], false), useStore.getState().select(null))}>
            Sacar esta tapa (dejar el extremo a la vista)
          </button>
        ) : null;
      })()}
      {ref.type === 'cap' && (
        <Field label="Color de tapas">
          <ColorField value={String(project.params.capColor ?? '#1c1d20')} onChange={(c) => setParam('capColor', c)} />
        </Field>
      )}
    </Section>
  );
}

function ExtraEditor({ m, model }: { m: Member; model: Model }) {
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  const update = useStore((s) => s.updateExtraMember);
  const def = (project.extraMembers ?? []).find((e) => `extra-${e.id}` === m.key);
  if (!def) return null;
  if (def.kind === 'fijo') return <FixedEditor m={m} def={def} model={model} />;
  const idOf = (k: string) => model.assembly.members.find((x) => x.key === k)?.id ?? model.assembly.panels.find((x) => x.key === k)?.id ?? '?';
  const libre = def.kind === 'libre' || def.kind === 'extremo';
  return (
    <Section title="Perfil agregado">
      <div className="small muted" style={{ marginBottom: 6 }}>
        {libre ? (
          <>
            {def.kind === 'extremo' ? 'Cierra el extremo de' : 'Sale de'} <span className="pid">{idOf(def.a)}</span> con un largo fijo{def.base === 'tabla' ? ' (parado sobre la tabla)' : ''}{def.kind === 'extremo' ? `: ${idOf(def.a)} queda a tope contra su costado, a ras del borde exterior` : ''}. Sigue a la estructura si cambian las medidas.
          </>
        ) : (
          <>
            Une <span className="pid">{idOf(def.a)}</span> con <span className="pid">{idOf(def.b)}</span>. La longitud se calcula sola y sigue a la estructura si cambian las medidas.
          </>
        )}
      </div>
      <Field label="Largo" help={libre ? 'Largo del perfil libre (se estira desde la punta libre).' : 'Ahora llega hasta la pieza de enfrente. Si escribís otro largo, queda libre (más corto o más largo) y deja de seguir a esa pieza.'}>
        <NumInput
          value={Math.round(m.length * 10) / 10}
          onChange={(v) => {
            const L = Math.max(5, v ?? 400);
            if (libre) {
              update(def.id, { length: L, to: undefined });
              return;
            }
            const A = model.assembly.members.find((x) => x.key === def.a);
            const i = def.dir === 'x' ? 0 : def.dir === 'y' ? 1 : 2;
            const sign: 1 | -1 = A && m.start[i] + m.length / 2 < A.start[i] ? -1 : 1;
            update(def.id, { kind: 'libre', sign, length: L });
          }}
          unit="mm"
          step={10}
        />
      </Field>
      {libre && <OrientRow m={m} def={def} />}
      {libre && m.axis === 'z' && m.role === 'pata' && <LegTools ms={[m]} />}
      {libre && (
        <div className="row" style={{ gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
          <button className="btn sm" title="Hacé clic después en la pieza contra la que tiene que llegar: el largo se ajusta solo y la sigue si cambian las medidas. También podés arrastrar la bolita naranja del extremo en el 3D." onClick={() => useStore.getState().setCopyPick({ target: m.key, what: 'hasta' })}>
            Estirar hasta…
          </button>
          {def.dir === 'z' && (def.sign ?? 1) < 0 && def.to !== '@piso' && (
            <button className="btn sm" title="Baja hasta el piso como las patas del mueble, lleva su mismo pie, y sigue a la altura si la cambiás" onClick={() => update(def.id, { to: '@piso' })}>
              Es pata (hasta el piso)
            </button>
          )}
          {def.to && (
            <button className="btn sm" title="Deja de seguir a esa pieza y queda con el largo actual" onClick={() => update(def.id, { to: undefined, length: m.length })}>
              {def.to === '@piso' ? 'Dejar de ser pata (largo fijo)' : `Soltar de ${idOf(def.to)}`}
            </button>
          )}
          <button className="btn sm" onClick={() => update(def.id, { sign: (def.sign ?? 1) > 0 ? -1 : 1, to: undefined })}>
            Invertir sentido
          </button>
          {def.b && (
            <button className="btn sm" title="Vuelve a llegar hasta la pieza de enfrente y a seguirla si cambian las medidas" onClick={() => update(def.id, { kind: 'puente' })}>
              Llegar hasta {idOf(def.b)}
            </button>
          )}
        </div>
      )}
      {def.kind !== 'extremo' && <Field label={def.base === 'tabla' ? 'Posición X sobre la tabla' : `Posición sobre ${idOf(def.a)}`} help={def.base === 'tabla' ? 'Distancia desde el borde izquierdo de la tabla al eje del perfil.' : 'Distancia desde el extremo A de la pieza de origen (eje del perfil nuevo).'}>
        <NumInput value={Math.round(def.pos * 10) / 10} onChange={(v) => update(def.id, { pos: v ?? 0 })} unit="mm" step={5} />
      </Field>}
      <Field label={def.base === 'tabla' ? 'Posición Y sobre la tabla' : 'Corrimiento lateral'}>
        <NumInput value={def.offset} onChange={(v) => update(def.id, { offset: v ?? 0 })} unit="mm" step={5} />
      </Field>
      <Field label="Perfil" wide>
        <ActSelect className="inp" value={def.profileId ?? ''} onChange={(e) => update(def.id, { profileId: e.target.value || null })}>
          <option value="">Igual a la pieza de origen</option>
          {catalog.profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nominal} · {p.name}
            </option>
          ))}
        </ActSelect>
      </Field>
      <Field label="Orientación" wide>
        <ActSelect className="inp" value={def.orientation} onChange={(e) => update(def.id, { orientation: e.target.value as 'canto' | 'plano' })}>
          <option value="canto">Ancho sobre el eje de la pieza de origen</option>
          <option value="plano">Ancho sobre el eje transversal</option>
        </ActSelect>
      </Field>
      <div className="row" style={{ marginTop: 8, gap: 6, alignItems: 'center' }}>
        <button className="btn sm" title="Queda donde está, pero ya no depende de la pieza de la que sale: se mueve y estira sola, y se une donde toque" onClick={() => (useStore.getState().detachExtraMember(def.id), toast('Ahora es una pieza suelta'))}>
          Soltar (pieza independiente)
        </button>
      </div>
      <div className="small muted" style={{ marginTop: 4 }}>Ahora sigue a {idOf(def.a)}: si esa pieza se mueve o se estira, ésta se mueve con ella.</div>
    </Section>
  );
}

const AX_NAMES: Record<'x' | 'y' | 'z', string> = { x: 'izquierda → derecha', y: 'adelante → atrás', z: 'abajo → arriba' };
const ROLE_NAMES: Record<string, string> = { pata: 'Pata', 'larguero-superior': 'Larguero superior', 'travesano-superior': 'Travesaño superior', 'larguero-inferior': 'Larguero inferior', 'travesano-inferior': 'Travesaño inferior', refuerzo: 'Refuerzo / otro' };

/** Pieza suelta: todo lo suyo se edita acá (no depende de ninguna otra). */
/** Girar la pieza: parada o acostada (apoyada donde estaba, con el mismo largo). */
function OrientRow({ m, def }: { m: Member; def: import('../domain/types').ExtraMember }) {
  const catalog = useStore((s) => s.catalog);
  const update = useStore((s) => s.updateExtraMember);
  const p = catalog.profiles.find((x) => x.id === m.profileId);
  if (!p) return null;
  const go = (axis: 'x' | 'y' | 'z') => {
    if (axis === m.axis) return;
    const r = reorient(m, p, axis);
    const leg = m.role === 'pata' && axis !== 'z';
    const fixed = memberToFixed({ ...m, axis, start: r.start, widthAxis: r.widthAxis, role: leg ? 'refuerzo' : m.role, label: def.label ?? (leg ? 'Perfil' : m.label) }, def.id);
    const st = useStore.getState();
    const leds = st.current().leds ?? [];
    if (leds.some((l) => l.member === m.key)) st.updateProject({ leds: leds.map((l) => (l.member === m.key ? { ...l, face: rotateFace(l.face, m.axis, axis) } : l)) });
    update(def.id, { ...fixed, to: undefined, end: undefined, sign: undefined, base: undefined });
    toast(axis === 'z' ? 'Pieza parada' : `Pieza acostada (${AX_NAMES[axis]})`);
  };
  const opts: ['x' | 'y' | 'z', string][] = [
    ['z', '↕ Parada'],
    ['x', '↔ Acostada izq–der'],
    ['y', '⤢ Acostada adel–atrás'],
  ];
  return (
    <Field label="Orientación" wide help="Gira la pieza: queda apoyada en el mismo lugar (misma esquina de abajo) y con el mismo largo. Acostada, el lado ancho del perfil queda abajo.">
      <div className="row" style={{ gap: 3, flexWrap: 'wrap' }}>
        {opts.map(([a, l]) => (
          <button key={a} className={`btn sm ${m.axis === a ? 'on' : ''}`} onClick={() => go(a)}>
            {l}
          </button>
        ))}
      </div>
    </Field>
  );
}

const FOOT_NAMES: Record<string, string> = { nivelador: 'Nivelador roscado', tapon: 'Tapón plástico', ninguno: 'Sin pie (crudo)' };
/** Patas (una o varias): que lleguen al piso y qué pie llevan (el general o uno propio). */
function LegTools({ ms }: { ms: Member[] }) {
  const project = useProject();
  const updateMany = useStore((s) => s.updateExtraMembers);
  const defs = ms
    .filter((m) => m.axis === 'z')
    .map((m) => ({ m, d: (project.extraMembers ?? []).find((e) => `extra-${e.id}` === m.key) }))
    .filter((x): x is { m: Member; d: import('../domain/types').ExtraMember } => !!x.d);
  if (!defs.length) return null;
  const general = String(project.params.footType ?? 'nivelador');
  const feet = new Set(defs.map((x) => x.d.foot ?? ''));
  const foot = feet.size === 1 ? [...feet][0] : 'mix';
  const onFloor = defs.every((x) => x.m.role === 'pata');
  const all = (f: (x: { m: Member; d: import('../domain/types').ExtraMember }) => Partial<import('../domain/types').ExtraMember>) => updateMany(Object.fromEntries(defs.map((x) => [x.d.id, f(x)])));
  const n = defs.length;
  return (
    <>
      {!onFloor && (
        <div className="row" style={{ gap: 6, margin: '4px 0 6px' }}>
          <button
            className="btn sm"
            title="Bajan hasta el piso (el extremo de arriba queda donde está), quedan como patas y llevan el pie"
            onClick={() => {
              all((x) => (x.d.kind === 'fijo' || (x.d.sign ?? 1) < 0 ? { to: '@piso', role: 'pata' } : { role: 'pata' }));
              toast(n > 1 ? `${n} patas: llegan al piso` : 'Llega al piso: es pata');
            }}
          >
            {n > 1 ? `Son patas: llegan al piso (${n})` : 'Es pata: llega al piso'}
          </button>
        </div>
      )}
      <Field label={n > 1 ? `Pie de las ${n} patas` : 'Pie'} wide help="Lo que va abajo de la pata, en el piso. «General» sigue al pie elegido en el panel izquierdo (Terminación); si no, esta pata lleva el suyo. Sólo en patas que llegan al piso.">
        <select
          className="inp"
          value={foot === 'mix' ? 'mix' : foot}
          onChange={(e) => {
            const v = e.target.value;
            if (v === 'mix') return;
            all((x) => ({ foot: v ? (v as 'nivelador' | 'tapon' | 'ninguno') : undefined, ...(x.d.kind === 'fijo' && x.m.role !== 'pata' ? { to: '@piso', role: 'pata' as const } : {}) }));
            toast(v ? `${FOOT_NAMES[v]} en ${n > 1 ? `${n} patas` : 'esta pata'}` : 'Siguen al pie general');
          }}
        >
          {foot === 'mix' && <option value="mix">(distintos)</option>}
          <option value="">General: {FOOT_NAMES[general] ?? general}</option>
          <option value="nivelador">{FOOT_NAMES.nivelador}</option>
          <option value="tapon">{FOOT_NAMES.tapon}</option>
          <option value="ninguno">{FOOT_NAMES.ninguno}</option>
        </select>
      </Field>
    </>
  );
}

/** Pieza suelta en línea con otra, punta con punta: se funden en una sola pieza pasante. */
function MergeMate({ m, def, model }: { m: Member; def: import('../domain/types').ExtraMember; model: Model }) {
  const project = useProject();
  const c = collinearMate(m, model.assembly.members.filter((x) => x.key.startsWith('extra-')));
  const od = c ? (project.extraMembers ?? []).find((e) => `extra-${e.id}` === c.o.key) : undefined;
  if (!c || !od) return null;
  const i = m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2;
  const go = () => {
    const st = useStore.getState();
    const start = [...(c.end === 0 ? c.o.start : m.start)] as [number, number, number];
    const length = m.length + c.o.length;
    // la otra pieza desaparece; sus tiras LED pasan a esta, corridas lo que corresponda
    const shift = c.end === 0 ? 0 : m.length;
    const leds = (project.leds ?? []).map((l) => (l.member === c.o.key || l.member === m.key ? { ...effLed(l, l.member === c.o.key ? c.o.length : m.length), full: false } : l)).map((l) => (l.member === c.o.key ? { ...l, member: m.key, from: l.from + shift, to: l.to + shift } : c.end === 0 && l.member === m.key ? { ...l, from: l.from + c.o.length, to: l.to + c.o.length } : l));
    st.updateProject({
      extraMembers: (project.extraMembers ?? []).filter((e) => e.id !== od.id).map((e) => (e.id === def.id ? { ...e, ...memberToFixed({ ...m, start, length }, def.id), label: def.label, to: undefined } : e)),
      leds,
    });
    void i;
    toast(`Ahora es una sola pieza de ${Math.round(length)} mm`);
  };
  return (
    <div className="row" style={{ gap: 6, margin: '4px 0 8px' }}>
      <button className="btn sm primary" title="Las dos piezas están en línea, tocándose punta con punta: así no se pueden unir. Juntas quedan como un solo perfil pasante." onClick={go}>
        Unir con {c.o.id} en una sola pieza ({Math.round(m.length + c.o.length)} mm)
      </button>
    </div>
  );
}

function FixedEditor({ m, def, model }: { m: Member; def: import('../domain/types').ExtraMember; model: Model }) {
  const update = useStore((s) => s.updateExtraMember);
  const [side, setSide] = useState<'1' | '0' | 'ambos'>('1');
  const i = m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2;
  const ends = END_NAMES[m.axis];
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const setLength = (v: number) => {
    const d = v - m.length;
    const st = [...m.start] as [number, number, number];
    if (side === '0') st[i] -= d;
    else if (side === 'ambos') st[i] -= d / 2;
    update(def.id, { start: st, length: v, ...(side !== '1' && def.to === '@piso' ? { to: undefined } : {}) });
  };
  const others = (['x', 'y', 'z'] as const).filter((a) => a !== m.axis);
  return (
    <Section title="Pieza suelta">
      <div className="small muted" style={{ marginBottom: 6 }}>No depende de ninguna otra pieza: se une sola donde toca a otra. Movela con M (flechas) o estirala tirando de las bolitas de los extremos.</div>
      <Field label="Nombre" wide>
        <input className="inp" value={def.label ?? m.label} onChange={(e) => update(def.id, { label: e.target.value })} />
      </Field>
      <MergeMate m={m} def={def} model={model} />
      <OrientRow m={m} def={def} />
      <Field label="Tipo" help="Define qué uniones lleva por defecto y cómo se calcula (las patas llevan el pie elegido en el panel izquierdo).">
        <ActSelect className="inp" value={def.role ?? 'refuerzo'} onChange={(e) => update(def.id, { role: e.target.value as Member['role'] })}>
          {Object.entries(ROLE_NAMES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </ActSelect>
      </Field>
      {m.axis === 'z' && (
        <Field label="Llega al piso" help="Como pata: baja hasta el piso, lleva el pie (nivelador o tapón) y sigue si cambiás el pie. El extremo de arriba queda donde está.">
          <Switch on={def.to === '@piso' || (m.role === 'pata' && !def.to && Math.abs(def.start?.[2] ?? 1) < 0.5)} onChange={(on) => update(def.id, { to: on ? '@piso' : undefined, ...(on ? { role: 'pata' as const } : { start: [...m.start] as [number, number, number], length: m.length }) })} />
        </Field>
      )}
      {m.axis === 'z' && (def.to === '@piso' || m.role === 'pata') && <LegTools ms={[m]} />}
      <Field label="Largo">
        <NumInput value={r1(m.length)} unit="mm" step={10} min={5} onChange={(v) => v != null && v >= 5 && setLength(v)} />
      </Field>
      <Field label="Se mueve" help="Qué extremo cambia al escribir el largo.">
        <select className="inp" value={side} onChange={(e) => setSide(e.target.value as typeof side)}>
          <option value="1">extremo {ends[1]}</option>
          <option value="0">extremo {ends[0]}</option>
          <option value="ambos">los dos (queda centrada)</option>
        </select>
      </Field>
      <div className="row" style={{ gap: 6, margin: '4px 0' }}>
        <button className="btn sm" title="Hacé clic después en la pieza hasta la que tiene que llegar: el extremo que mira hacia ella se estira hasta su cara" onClick={() => useStore.getState().setCopyPick({ target: m.key, what: 'hasta' })}>
          Estirar hasta…
        </button>
      </div>
      <div className="small muted" style={{ margin: '6px 0 2px' }}>
        Posición (eje del perfil en el extremo {ends[0]}) · va de {AX_NAMES[m.axis]}
      </div>
      {(['x', 'y', 'z'] as const).map((a, k) => (
        <Field key={a} label={a.toUpperCase()}>
          <NumInput
            value={r1(m.start[k])}
            unit="mm"
            step={5}
            onChange={(v) => {
              if (v == null) return;
              const st = [...m.start] as [number, number, number];
              st[k] = v;
              // mover a mano una pata que llega al piso en altura: deja de seguir al piso
              update(def.id, { start: st, length: m.length, ...(k === 2 && def.to === '@piso' ? { to: undefined } : {}) });
            }}
          />
        </Field>
      ))}
      <Field label="Perfil" wide help="Conserva las caras de afuera del mueble; lo que llega a esta pieza se alarga o acorta para seguir tocándola.">
        <ProfilePicker keys={[m.key]} model={model} />
      </Field>
      <Field label="Ancho del perfil" wide help="Para perfiles rectangulares (40×80, etc.): en qué dirección queda el lado ancho.">
        <ActSelect className="inp" value={m.widthAxis} onChange={(e) => update(def.id, { widthAxis: e.target.value as 'x' | 'y' | 'z' })}>
          {others.map((a) => (
            <option key={a} value={a}>
              {AX_NAMES[a]}
            </option>
          ))}
        </ActSelect>
      </Field>
    </Section>
  );
}

function JointInspector({ jKey, model }: { jKey: string; model: Model }) {
  const j = model.assembly.joints.find((x) => x.key === jKey)!;
  const project = useProject();
  const setOverride = useStore((s) => s.setJointOverride);
  const select = useStore((s) => s.select);
  const a = model.assembly.members.find((m) => m.key === j.a)!;
  const b = model.assembly.members.find((m) => m.key === j.b)!;
  const ov = project.jointOverrides[j.key];
  const hw = model.assembly.hardware.filter((h) => h.jointId === j.id);
  const catalog = useStore((s) => s.catalog);
  const set = (s: Partial<JointSpec>) => setOverride(j.key, s);
  const warns = model.warnings.filter((w) => w.refs.includes(j.id));
  return (
    <>
      <Section title={<><span className="pid">{j.id}</span> {j.label}</>}>
        <dl className="kv">
          <dt>Pieza continua (perforada)</dt>
          <dd>
            <a href="#" onClick={(e) => (e.preventDefault(), select({ kind: 'member', key: a.key }))} className="pid">
              {a.id}
            </a>
          </dd>
          <dt>Pieza a tope (extremo {j.bEnd === 0 ? 'A' : 'B'})</dt>
          <dd>
            <a href="#" onClick={(e) => (e.preventDefault(), select({ kind: 'member', key: b.key }))} className="pid">
              {b.id}
            </a>
          </dd>
          <dt>Dirección</dt>
          <dd>{dirName(j.direction)}</dd>
        </dl>
        <div style={{ marginTop: 8 }}>
          <Field label="Método" wide>
            <ActSelect className="inp" value={j.spec.method} onChange={(e) => set({ method: e.target.value as JointSpec['method'] })}>
              <option value="tornillo-axial">Tornillo pasante → orificio axial</option>
              <option value="solo-escuadras">Sólo escuadras</option>
              <option value="anclaje-oculto" disabled>
                Anclaje oculto (pendiente)
              </option>
            </ActSelect>
          </Field>
          <Field label="Escuadras" wide>
            <ActSelect className="inp" value={j.spec.bracketType} onChange={(e) => set({ bracketType: e.target.value as JointSpec['bracketType'] })}>
              <option value="interna">Internas ocultas</option>
              <option value="exterior">Exteriores reforzadas</option>
              <option value="ninguna">Sin escuadras</option>
            </ActSelect>
          </Field>
          {j.spec.bracketType !== 'ninguna' && (
            <Field label="Cantidad">
              <NumInput value={j.spec.bracketCount} onChange={(v) => set({ bracketCount: v ?? 0 })} min={0} max={4} unit="u" />
            </Field>
          )}
          {ov && (
            <div className="row" style={{ marginTop: 6 }}>
              <span className="small" style={{ color: '#ffb02e' }}>
                Configuración individual (difiere del grupo)
              </span>
              <button className="btn sm" onClick={() => setOverride(j.key, null)}>
                Usar la del grupo
              </button>
            </div>
          )}
        </div>
      </Section>
      <Section title="Herrajes de esta unión">
        {hw.length === 0 && <div className="small muted">Ninguno.</div>}
        {hw.map((h, i) => (
          <div key={i} className="small">
            {h.qty} × {catalog.components.find((c) => c.id === h.itemId)?.name}
          </div>
        ))}
        <div className="small muted" style={{ marginTop: 6 }}>
          Los kits (tornillos y tuercas de cada escuadra) se expanden en el listado de materiales.
        </div>
      </Section>
      {warns.length > 0 && (
        <Section title="Advertencias">
          {warns.map((w, i) => (
            <div key={i} className={`warn-item ${w.severity}`}>
              {w.message}
            </div>
          ))}
        </Section>
      )}
    </>
  );
}

function Overview({ model }: { model: Model }) {
  const select = useStore((s) => s.select);
  const flags = useStore((s) => s.flags);
  const setFlags = useStore((s) => s.setFlags);
  const hidden = new Set(flags.hidden);
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  // piezas base eliminadas: se muestran tachadas en su grupo, con "recuperar"
  const gone = useMemo(() => {
    if (!project.removed.length) return [] as Member[];
    const full = buildAssembly({ ...project, removed: [] }, catalog);
    return full.members.filter((m) => project.removed.includes(m.key));
  }, [project, catalog]);
  const groups = new Map<string, Member[]>();
  for (const m of [...model.assembly.members, ...gone]) groups.set(m.group, [...(groups.get(m.group) ?? []), m]);
  const goneKeys = new Set(gone.map((m) => m.key));
  const lampCount = useLamps(model).length;
  const recover = (keys: string[]) => useStore.getState().updateProject({ removed: project.removed.filter((k) => !keys.includes(k)) });
  return (
    <>
      <div className="empty">Hacé clic en una pieza del modelo 3D o en la lista para ver sus propiedades, mecanizados y uniones. El interruptor muestra u oculta la pieza (sin borrarla).</div>
      {(project.leds ?? []).length > 0 && (
        <LedBulk ids={(project.leds ?? []).map((l) => l.id)} title={`Tiras LED · ${lampCount} ${lampCount === 1 ? 'lámpara' : 'lámparas'}`} help="Abajo: la luz de todas las tiras juntas para probar cálida, fría o RGB." defaultOpen>
          <LampRows model={model} />
        </LedBulk>
      )}
      {gone.length > 0 && (
        <div className="row small" style={{ justifyContent: 'space-between', padding: '6px 10px', background: '#2a2416', borderTop: '1px solid #5a4a20', borderBottom: '1px solid #5a4a20' }}>
          <span style={{ color: '#ffb02e' }}>{gone.length} pieza(s) base eliminada(s)</span>
          <button className="btn sm" onClick={() => recover(gone.map((m) => m.key))}>
            Recuperar todas
          </button>
        </div>
      )}
      {[...groups].map(([g, ms]) => (
        <Section key={g} title={`${g} (${ms.length})`} right={<IsoBtn keys={ms.filter((m) => !goneKeys.has(m.key)).map((m) => m.key)} title={`Aislar todo «${g}». Otro clic vuelve.`} />}>
          {ms.map((m) =>
            goneKeys.has(m.key) ? (
              <div key={m.key} className="row small" style={{ justifyContent: 'space-between', padding: '2px 0' }}>
                <span className="muted" style={{ textDecoration: 'line-through' }}>
                  {m.label} <span className="mono">{Math.round(m.length * 10) / 10}</span>
                </span>
                <button className="btn sm" title="Volver a poner esta pieza" onClick={() => recover([m.key])}>
                  Recuperar
                </button>
              </div>
            ) : (
            <div key={m.key} className="row small" style={{ justifyContent: 'space-between', padding: '2px 0' }}>
              <a href="#" onClick={(e) => (e.preventDefault(), select({ kind: 'member', key: m.key }))} style={{ color: 'inherit', textDecoration: 'none' }}>
                <span className="pid">{m.id}</span> {m.label} <span className="muted mono">{Math.round(m.length * 10) / 10}</span>
              </a>
              <span className="row" style={{ gap: 6, alignItems: 'center' }}>
                <IsoBtn keys={[m.key]} />
                <Switch on={!hidden.has(m.key)} onChange={(on) => setFlags({ hidden: on ? flags.hidden.filter((k) => k !== m.key) : [...flags.hidden, m.key] })} />
              </span>
            </div>
            ),
          )}
        </Section>
      ))}
      {model.assembly.panels.length > 0 && (
        <Section title={`Tablas (${model.assembly.panels.length})`} right={<IsoBtn keys={model.assembly.panels.map((p) => p.key)} title="Aislar todas las tablas. Otro clic vuelve." />}>
          {model.assembly.panels.map((pn) => (
            <div key={pn.key} className="row small" style={{ justifyContent: 'space-between', padding: '2px 0' }}>
              <a href="#" onClick={(e) => (e.preventDefault(), select({ kind: 'panel', key: pn.key }))} style={{ color: 'inherit', textDecoration: 'none' }}>
                <span className="pid">{pn.id}</span> {pn.label} <span className="muted mono">{Math.round(pn.size[0])}×{Math.round(pn.size[1])}</span>
              </a>
              <span className="row" style={{ gap: 6, alignItems: 'center' }}>
                <IsoBtn keys={[pn.key]} />
                <Switch on={!hidden.has(pn.key)} onChange={(on) => setFlags({ hidden: on ? flags.hidden.filter((k) => k !== pn.key) : [...flags.hidden, pn.key] })} />
              </span>
            </div>
          ))}
          <div className="row small" style={{ justifyContent: 'space-between', marginTop: 4 }}>
            <span className="muted">Mostrar todas las tablas</span>
            <Switch on={flags.showTop} onChange={(on) => setFlags({ showTop: on })} />
          </div>
        </Section>
      )}
      {flags.hidden.length > 0 && (
        <div style={{ padding: 10 }}>
          <button className="btn sm" onClick={() => setFlags({ hidden: [] })}>
            Mostrar todas las piezas
          </button>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- varias tablas
type XP = import('../domain/types').ExtraPanel;
const baseKey = (k: string) => k.split('~')[0];
/** tablas seleccionadas (sin repetir partes de una misma tabla): agregadas por id; la principal como 'main' */
function panelTargets(keys: string[]) {
  const pr = useStore.getState().current();
  const ids = [...new Set(keys.map(baseKey))];
  const defs = ids.map((k) => (pr.extraPanels ?? []).find((d) => `tabla-extra-${d.id}` === k)).filter((d): d is XP => !!d);
  return { defs, main: ids.some((k) => !k.startsWith('tabla-extra-')), count: ids.length };
}
/** cambia todas las tablas elegidas (las agregadas con `fn`, la principal con `mainFn`) */
function forPanels(keys: string[], fn: (d: XP) => Partial<XP> | null, mainFn?: () => void) {
  const { defs, main } = panelTargets(keys);
  const st = useStore.getState();
  for (const d of defs) {
    const p = fn(d);
    if (p) st.updateExtraPanel(d.id, p);
  }
  if (main && mainFn) mainFn();
}
const setPanelsThickness = (keys: string[], T: number) => forPanels(keys, (d) => planeThickness(d, T), () => useStore.getState().setParam('topThickness', T));
function setPanelsMaterial(keys: string[], id: string) {
  const st = useStore.getState();
  const s = st.catalog.surfaces.find((q) => q.id === id);
  forPanels(
    keys,
    (d) => ({ materialId: id || null, ...(s ? { finish: { ...(d.finish ?? {}), topColor: s.color } } : {}) }),
    () => {
      if (!id) return;
      st.setParam('topMaterial', id);
      if (s) st.setParam('topColor', s.color);
    },
  );
}

/** Copia espesor, material, terminación, redondeo y apoyos de la tabla `srcKey` a las tablas pendientes. */
export function applyPanelCopy(srcKey: string) {
  const st = useStore.getState();
  const pick = st.copyPick;
  st.setCopyPick(null);
  if (!pick) return;
  const targets = (Array.isArray(pick.target) ? pick.target : [pick.target]).filter((k) => baseKey(k) !== baseKey(srcKey));
  if (!targets.length) return toast('Elegí otra tabla (no una de las que se copian).');
  const pr = st.current();
  const src = (pr.extraPanels ?? []).find((d) => `tabla-extra-${d.id}` === baseKey(srcKey));
  const P = pr.params as Record<string, unknown>;
  const T = src ? src.thickness : Number(P.topThickness ?? 18);
  const mat = src ? src.materialId ?? null : String(P.topMaterial ?? '');
  const fin = src?.finish;
  forPanels(
    targets,
    (d) => ({ ...planeThickness(d, T), materialId: src ? mat : null, finish: fin ? structuredClone(fin) : undefined, edgeRadius: src?.edgeRadius, glass: src?.glass ? { ...src.glass } : d.glass }),
    () => {
      st.setParam('topThickness', T);
      if (mat) st.setParam('topMaterial', mat);
    },
  );
  useStore.setState({ multi: targets.length > 1 ? targets : [], selection: { kind: 'panel', key: targets[0] } });
  toast(`Copiado a ${new Set(targets.map(baseKey)).size} tabla(s): espesor ${T} mm, material y terminación`);
}

function PanelMultiInspector({ keys, model }: { keys: string[]; model: Model }) {
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  const { defs, main, count } = panelTargets(keys);
  const P = project.params as Record<string, unknown>;
  const thick = [...defs.map((d) => d.thickness), ...(main ? [Number(P.topThickness ?? 18)] : [])];
  const mats = [...defs.map((d) => d.materialId ?? ''), ...(main ? [String(P.topMaterial ?? '')] : [])];
  const radii = defs.map((d) => d.edgeRadius ?? Number(P.topEdgeRadius ?? 2));
  const same = <T,>(a: T[]) => (a.length && a.every((x) => x === a[0]) ? a[0] : undefined);
  const T0 = same(thick);
  const M0 = same(mats);
  const R0 = same(radii);
  const panels = model.assembly.panels.filter((p) => keys.includes(p.key));
  const allGlass = mats.every((m) => isGlassMaterial(m || P.topMaterial));
  return (
    <Section title={`${count} tablas seleccionadas`}>
      <div className="small muted" style={{ marginBottom: 6 }}>
        {[...new Set(panels.map((p) => p.id))].join(', ')} · Lo que cambies acá se aplica a todas. Las medidas de cada una no se tocan.
      </div>
      <Field label="Espesor" help={T0 === undefined ? `Distintos (${[...new Set(thick)].join(', ')} mm): al escribir, quedan todas iguales.` : undefined}>
        <NumInput value={T0 ?? null} onChange={(v) => v != null && setPanelsThickness(keys, Math.max(3, v))} unit="mm" step={1} />
      </Field>
      <Field label="Material" wide>
        <PreviewSelect
          value={M0 ?? '__mix'}
          options={[...(M0 === undefined ? [{ value: '__mix', label: 'Distintos materiales', disabled: true }] : []), ...(main ? [] : [{ value: '', label: 'Igual a la tabla principal' }]), ...catalog.surfaces.map((m) => ({ value: m.id, label: m.name }))]}
          onPreview={(v) => {
            const st = useStore.getState();
            if (v === null) return st.setPreview(null);
            const p = dryRunProject(() => setPanelsMaterial(keys, v));
            st.setPreview(p ? () => p : null);
          }}
          onChange={(v) => setPanelsMaterial(keys, v)}
        />
      </Field>
      {!allGlass && defs.length > 0 && (
        <Field label="Redondeo de aristas" help={R0 === undefined ? 'Distintos: al escribir, quedan todas iguales.' : undefined}>
          <NumInput value={R0 ?? null} onChange={(v) => v != null && forPanels(keys, () => ({ edgeRadius: Math.max(0, v) }))} unit="mm" step={0.5} min={0} max={10} />
        </Field>
      )}
      {defs.length > 0 && <PanelFinishFields def={defs[defs.length - 1]} keys={keys} />}
      <div className="row" style={{ gap: 6, marginTop: 8 }}>
        <button className="btn sm" title="Después hacé clic en la tabla de la que se copia: espesor, material, terminación, redondeo y apoyos" onClick={() => (useStore.getState().setCopyPick({ target: keys, what: 'tabla' }), toast('Hacé clic en la tabla de la que querés copiar · Esc cancela'))}>
          Copiar de otra tabla…
        </button>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- cajones
function DrawerInspector({ id, model }: { id: string; model: Model }) {
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  const open = useStore((s) => !!s.drawersOpen[id]);
  const d = (project.drawers ?? []).find((x) => x.id === id);
  if (!d) return null;
  const o = drawerDefaults(d);
  const up = (patch: Partial<DrawerDef>) => useStore.getState().updateDrawer(d.id, patch);
  // terminación propia: por defecto como viene de fábrica; la caja sigue al frente si es del mismo material
  const drawerFinish = (key: 'frontFinish' | 'boxFinish', mat: string, title: string) => {
    const inherit = key === 'boxFinish' && !d.boxMaterialId ? d.frontFinish : undefined;
    const fin = d[key];
    return (
      <FinishFields
        base={{ ...project.params, topEnabled: true, topMaterial: mat, topFace: 'fabrica', topEdge: 'visible', topCoat: 'ninguno', ...(inherit ?? {}) }}
        finish={fin}
        set={(k, v) => up({ [key]: { ...(useStore.getState().current().drawers?.find((x) => x.id === d.id)?.[key] ?? inherit ?? {}), [k]: v } })}
        title={<>{title} {fin ? '(propia)' : inherit ? '(igual al frente)' : '(como viene de fábrica)'}</>}
        onReset={fin ? () => up({ [key]: undefined }) : undefined}
        resetLabel={key === 'boxFinish' && !d.boxMaterialId ? 'volver a igual al frente' : 'volver a como viene de fábrica'}
      />
    );
  };
  const fa = d.front[0] === 'x' ? 0 : 1;
  const la = 1 - fa;
  const W = d.max[la] - d.min[la];
  const H = d.max[2] - d.min[2];
  const D = d.max[fa] - d.min[fa];
  const parts = model.assembly.panels.filter((p) => p.key.startsWith(`cajon-${d.id}-`));
  const name = parts[0]?.group ?? d.name ?? 'Cajón';
  const sl = SLIDES[o.slide];
  const avail = D - (o.mount === 'embutido' ? o.frontT : 0) - 10;
  const lens = sl.lengths.filter((x) => x <= avail);
  const hw = model.assembly.hardware.filter((h) => h.reason.startsWith(`${name}:`));
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const matSel = (value: string | null | undefined, key: 'frontMaterialId' | 'boxMaterialId' | 'bottomMaterialId', first: string) => (
    <PreviewSelect
      value={value ?? ''}
      options={[{ value: '', label: first }, ...catalog.surfaces.map((m) => ({ value: m.id, label: m.name }))]}
      onPreview={(v) => {
        const st = useStore.getState();
        if (v === null) return st.setPreview(null);
        const p = dryRunProject(() => up({ [key]: v || null }));
        st.setPreview(p ? () => p : null);
      }}
      onChange={(v) => up({ [key]: v || null })}
    />
  );
  // medidas del hueco: el frente queda fijo; ancho crece hacia la derecha / atrás, alto hacia arriba, profundidad hacia adentro
  const setW = (v: number) => {
    const max = [...d.max] as Vec3;
    max[la] = d.min[la] + v;
    up({ max });
  };
  const setH = (v: number) => up({ max: [d.max[0], d.max[1], d.min[2] + v] });
  const setD = (v: number) => {
    const min = [...d.min] as Vec3;
    const max = [...d.max] as Vec3;
    if (d.front[1] === '-') max[fa] = d.min[fa] + v;
    else min[fa] = d.max[fa] - v;
    up({ min, max });
  };
  return (
    <Section title={`${name} (armado automático)`}>
      <div className="small muted" style={{ marginBottom: 6 }}>
        Se arma solo dentro del hueco: frente, 2 costados, contrafrente, trasera, fondo en ranura, par de rieles y tornillos. Cambiá lo que quieras: todo se recalcula.
      </div>
      {(() => {
        const ins = drawerInterior(parts, d.front);
        return ins ? (
          <div style={{ margin: '0 0 8px', padding: '6px 8px', background: '#16262a', border: '1px solid #1f5a52', borderRadius: 4 }}>
            <div className="small" style={{ color: '#4cd9b0', fontWeight: 600 }}>Espacio útil adentro</div>
            <div style={{ fontFamily: 'var(--mono, monospace)', fontSize: 13 }}>
              {ins.w} ancho × {ins.d} profundo × {ins.h} alto mm
            </div>
            <div className="small muted">Entre las 4 paredes, desde el fondo hasta el canto de arriba de los costados (ya descontados rieles, espesores y contrafrente).</div>
          </div>
        ) : null;
      })()}
      <Field label="Riel" wide help={catalog.components.find((c) => c.id === o.slide)?.notes}>
        <ActSelect value={o.slide} onChange={(e) => up({ slide: e.target.value, slideLen: undefined })}>
          {Object.entries(SLIDES).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label} (luz {v.clear} mm por lado)
            </option>
          ))}
        </ActSelect>
      </Field>
      <Field label="Largo del riel" wide>
        <ActSelect value={d.slideLen ? String(d.slideLen) : ''} onChange={(e) => up({ slideLen: e.target.value ? Number(e.target.value) : undefined })}>
          <option value="">El mayor que entra{lens.length ? ` (${lens[lens.length - 1]} mm)` : ''}</option>
          {lens.map((x) => (
            <option key={x} value={String(x)}>
              {x} mm
            </option>
          ))}
        </ActSelect>
      </Field>
      <div className="small muted" style={{ margin: '8px 0 2px' }}>Hueco (medidas máximas)</div>
      <Field label="Ancho">
        <NumInput value={r1(W)} onChange={(v) => v && setW(Math.max(80, v))} unit="mm" step={5} />
      </Field>
      <Field label="Alto">
        <NumInput value={r1(H)} onChange={(v) => v && setH(Math.max(40, v))} unit="mm" step={5} />
      </Field>
      <Field label="Profundidad">
        <NumInput value={r1(D)} onChange={(v) => v && setD(Math.max(150, v))} unit="mm" step={5} />
      </Field>
      <Field label="Se abre hacia" wide>
        <ActSelect value={d.front} onChange={(e) => up({ front: e.target.value as DrawerDef['front'] })}>
          <option value="y-">Adelante</option>
          <option value="y+">Atrás</option>
          <option value="x-">La izquierda</option>
          <option value="x+">La derecha</option>
        </ActSelect>
      </Field>
      <div className="small muted" style={{ margin: '8px 0 2px' }}>Frente (tapa)</div>
      <Field label="Montaje" wide>
        <ActSelect value={o.mount} onChange={(e) => up({ mount: e.target.value as 'embutido' | 'superpuesto' })}>
          <option value="embutido">Embutido: dentro del hueco, al ras</option>
          <option value="superpuesto">Superpuesto: por delante, tapa el hueco</option>
        </ActSelect>
      </Field>
      {o.mount === 'embutido' ? (
        <Field label="Luz alrededor" help="Separación entre el frente y el hueco, en cada lado.">
          <NumInput value={o.gap} onChange={(v) => v != null && up({ gap: Math.max(0, v) })} unit="mm" step={0.5} />
        </Field>
      ) : (
        <Field label="Pasa del hueco" help="Cuánto sobresale el frente más allá del hueco en cada lado (tapa el canto de los costados).">
          <NumInput value={o.overlap} onChange={(v) => v != null && up({ overlap: v })} unit="mm" step={1} />
        </Field>
      )}
      <Field label="Espesor">
        <NumInput value={o.frontT} onChange={(v) => v && up({ frontT: Math.max(6, v) })} unit="mm" step={1} />
      </Field>
      <Field label="Material" wide>
        {matSel(d.frontMaterialId, 'frontMaterialId', 'Igual a la tabla principal')}
      </Field>
      {drawerFinish('frontFinish', d.frontMaterialId || String(project.params.topMaterial ?? ''), 'Terminación del frente')}
      <div className="small muted" style={{ margin: '8px 0 2px' }}>Caja</div>
      <Field label="Espesor" help="12–15 mm es lo habitual (MDF, multilaminado o melamina). 15 mm aguanta bien tornillos de canto.">
        <NumInput value={o.boxT} onChange={(v) => v && up({ boxT: Math.max(9, v) })} unit="mm" step={1} />
      </Field>
      <Field label="Material" wide>
        {matSel(d.boxMaterialId, 'boxMaterialId', 'Igual al frente')}
      </Field>
      {drawerFinish('boxFinish', d.boxMaterialId || d.frontMaterialId || String(project.params.topMaterial ?? ''), 'Terminación de la caja (costados, contrafrente, trasera)')}
      <Field label="Fondo" help="3 mm hasta ~50 cm de ancho; 5,5 mm en cajones grandes o con peso.">
        <NumInput value={o.bottomT ?? (W - 2 * SLIDES[o.slide].clear - 2 * o.boxT > 550 ? 5.5 : 3)} onChange={(v) => v && up({ bottomT: Math.max(2, v) })} unit="mm" step={0.5} />
      </Field>
      <Field label="Material del fondo" wide>
        {matSel(d.bottomMaterialId, 'bottomMaterialId', 'Fibroplus blanco (habitual)')}
      </Field>
      <div className="small muted" style={{ margin: '10px 0 4px' }}>Piezas</div>
      <table className="small" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          {parts.map((p) => {
            const f = p.cut ?? panelFace(p);
            return (
              <tr key={p.key} style={{ cursor: 'pointer' }} onClick={() => useStore.getState().select({ kind: 'panel', key: p.key })} title={(p.works ?? []).join(' · ')}>
                <td style={{ padding: '1px 4px 1px 0' }}><span className="pid">{p.id}</span></td>
                <td>{p.label.split(' · ')[1]}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{r1(f[0])} × {r1(f[1])} × {r1(panelThickness(p))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {hw.length > 0 && (
        <div className="small" style={{ marginTop: 6 }}>
          {hw.map((h, i) => (
            <div key={i}>
              {h.qty} × {catalog.components.find((c) => c.id === h.itemId)?.name ?? h.itemId}
            </div>
          ))}
        </div>
      )}
      <div className="row" style={{ gap: 6, marginTop: 8 }}>
        <button className={`btn sm ${open ? 'on' : ''}`} title="Sólo para ver: abre o cierra el cajón en el 3D" onClick={() => useStore.getState().toggleDrawerOpen(d.id)}>
          {open ? 'Cerrar cajón' : 'Abrir cajón'}
        </button>
        <button className="btn sm" onClick={() => (useStore.getState().removeDrawer(d.id), toast('Cajón eliminado · Ctrl+Z para deshacer'))}>
          Eliminar cajón
        </button>
      </div>
    </Section>
  );
}

/** tabla del diseño base: sus opciones (material, espesor, montaje, voladizos, cantos...) también acá */
const TOP_FIELD = /^(top(?!Enabled)|overhang|insetTop|insetAlign|tongue|glass|tabletopFixings)/;
function BaseTopFields() {
  const project = useProject();
  const fields = getTypology(project.typologyId).schema.flatMap((g) => g.fields).filter((f) => TOP_FIELD.test(f.path) && (!f.visible || f.visible(project.params)));
  if (!fields.length) return null;
  return (
    <div className="base-top-fields" style={{ marginTop: 8 }}>
      {fields.map((f) => (
        <ParamInput key={f.path} f={f} params={project.params} />
      ))}
    </div>
  );
}

/** dirección de una unión en palabras (hacia dónde entra el tornillo) */
function dirName(d: Vec3): string {
  const i = [0, 1, 2].reduce((b, k) => (Math.abs(d[k]) > Math.abs(d[b]) ? k : b), 0);
  const pos = d[i] >= 0;
  return [pos ? 'hacia la derecha (+X)' : 'hacia la izquierda (−X)', pos ? 'hacia atrás (+Y)' : 'hacia adelante (−Y)', pos ? 'hacia arriba (+Z)' : 'hacia abajo (−Z)'][i];
}

export default function RightPanel({ model: live }: { model: Model }) {
  const model = useStableModel(live);
  const tool = useStore((s) => s.tool);
  const sel = useStore((s) => s.selection);
  const select = useStore((s) => s.select);
  const member = sel?.kind === 'member' ? model.assembly.members.find((m) => m.key === sel.key) : undefined;
  const multiRaw = useStore((s) => s.multi);
  const multiSel = sel && multiRaw.includes(sel.key) ? multiRaw : [];
  const joint = sel?.kind === 'joint' && model.assembly.joints.some((j) => j.key === sel.key);
  const mKeys = multiSel.filter((k) => kindOfKey(k) === 'member');
  const pKeys = multiSel.filter((k) => kindOfKey(k) === 'panel');
  const mOne = mKeys.length === 1 ? model.assembly.members.find((m) => m.key === mKeys[0]) : undefined;
  // varias tablas: el inspector de una sola sólo si son partes de la misma
  const manyPanels = new Set(pKeys.map(baseKey)).size > 1;
  const panel = sel?.kind === 'panel' && !manyPanels ? model.assembly.panels.find((p) => p.key === sel.key) : undefined;
  return (
    <aside className="side">
      <div className="sec-h" style={{ cursor: 'default', borderBottom: '1px solid var(--line)' }}>
        <span>Propiedades</span>
        {sel && (
          <button className="btn sm" onClick={() => select(null)}>
            ✕
          </button>
        )}
      </div>
      {tool === 'agregar' && <AddProfilePanel model={model} />}
      {multiSel.length > 1 && <SelectionTools model={model} />}
      {multiSel.length > 1 ? (
        <>
          {mKeys.length > 1 ? <MultiInspector keys={mKeys} model={model} /> : mKeys.length === 1 && mOne && <MemberInspector m={mOne} model={model} />}
          {pKeys.length > 0 && (new Set(pKeys.map(baseKey)).size > 1 ? <PanelMultiInspector keys={pKeys} model={model} /> : null)}
        </>
      ) : (
        member && <MemberInspector m={member} model={model} />
      )}
      {sel?.kind === 'accessory' && <AccessoryInspector id={sel.key} model={model} />}
      {joint && <JointInspector jKey={sel!.key} model={model} />}
      {panel && (
        <Section title={<><span className="pid">{panel.id}</span> {panel.label}</>}>
          {!panel.key.startsWith('cajon-') && <NameField pkey={panel.key} current={panel.label} />}
          <dl className="kv">
            <dt>Medidas</dt>
            <dd>{[...panelFace(panel), panelThickness(panel)].map((v) => Math.round(v * 10) / 10).join(' × ')} mm{panel.normal ? ' (parada)' : ''}</dd>
            <dt>Superficie</dt>
            <dd>{((panelFace(panel)[0] * panelFace(panel)[1]) / 1e6).toFixed(3)} m²</dd>
            <dt>Cota inferior</dt>
            <dd>{Math.round(panel.min[2] * 10) / 10} mm</dd>
            {!clearPanel(panel) && (
              <>
                <dt>Cara</dt>
                <dd>{panel.look.face.type === 'chapa' ? `chapa ${panel.look.face.species}` : panel.look.face.type}</dd>
                <dt>Cantos</dt>
                <dd>{panel.look.edge.type === 'tapacanto-madera' ? `tapacanto ${panel.look.edge.species}` : panel.look.edge.type}</dd>
              </>
            )}
            {panel.inset && (
              <>
                <dt>Medida de corte</dt>
                <dd style={{ color: '#ffb02e' }}>
                  {panel.inset.cutSize.map((v) => Math.round(v * 10) / 10).join(' × ')} mm
                </dd>
                <dt>Lengüeta</dt>
                <dd>
                  {panel.inset.tongueThickness.toFixed(1)} × {panel.inset.tongueDepth.toFixed(1)} mm
                </dd>
                <dt>{panel.normal ? 'Rebaje en cada cara' : 'Rebaje arriba / abajo'}</dt>
                <dd>
                  {panel.inset.rebateTop.toFixed(1)} / {panel.inset.rebateBottom.toFixed(1)} mm
                </dd>
              </>
            )}
          </dl>
          {panel.inset && <div className="small muted" style={{ marginTop: 6 }}>La lengüeta es continua en todo el perímetro (también en las esquinas). La tabla se coloca antes de cerrar el último lado del bastidor.</div>}
          {!panel.normal && !clearPanel(panel) && <GrainControl panel={panel} />}
          {panel.works?.length ? <div className="small" style={{ marginTop: 6 }}><b>Trabajos:</b> {panel.works.join(' · ')}</div> : null}
          {!panel.key.startsWith('tabla-extra-') && !panel.key.startsWith('cajon-') && <BaseTopFields />}
          {!panel.key.startsWith('tabla-extra-') && !panel.key.startsWith('cajon-') && <div className="small muted" style={{ marginTop: 6 }}>Es la tabla del diseño base (estas mismas opciones están a la izquierda). Cualquier perfil que la atraviese la recorta (o la divide en partes). Si preferís armar vos las tablas, apagá "Superficie de apoyo" a la izquierda y usá + Tabla.</div>}
        </Section>
      )}
      {panel && panel.key.startsWith('tabla-extra-') && <ExtraPanelEditor pkey={panel.key} model={model} />}
      {panel && panel.key.startsWith('cajon-') && <DrawerInspector id={panel.key.split('-')[1]} model={model} />}
      {multiSel.length <= 1 && <SelectionTools model={model} compact />}
      {!sel && <Overview model={model} />}
      {sel && <LampsList model={model} defaultOpen={false} />}
    </aside>
  );
}

/** vidrio / espejo / acrílico: no tienen veta, cara ni tapacanto */
const clearPanel = (panel: Panel) => panel.look.core === 'vidrio' || panel.look.core === 'acrilico';

/** Dirección de la veta de una tabla (por tabla, no general). */
function GrainControl({ panel }: { panel: Panel }) {
  const project = useProject();
  const k = panel.key.split('~')[0];
  const cur = project.panelGrain?.[k];
  const auto: 'x' | 'y' = panel.size[0] >= panel.size[1] ? 'x' : 'y';
  const set = (g: 'x' | 'y' | null) => {
    const next = { ...(project.panelGrain ?? {}) };
    if (g) next[k] = g;
    else delete next[k];
    useStore.getState().updateProject({ panelGrain: next });
  };
  const eff = cur ?? auto;
  return (
    <Field label="Veta" wide help="Por defecto sigue el lado más largo. Elegila para que todas las tablas queden iguales a la vista.">
      <div style={{ display: 'flex', gap: 4 }}>
        <button className={`btn sm ${eff === 'x' ? 'on' : ''}`} onClick={() => set('x')} title="La veta corre de izquierda a derecha">
          ↔ a lo ancho
        </button>
        <button className={`btn sm ${eff === 'y' ? 'on' : ''}`} onClick={() => set('y')} title="La veta corre de adelante hacia atrás">
          ↕ a lo profundo
        </button>
        {cur && (
          <button className="btn sm" onClick={() => set(null)} title="Volver a la dirección automática (lado más largo)">
            auto
          </button>
        )}
      </div>
    </Field>
  );
}

/** Vidrio / espejo / acrílico apoyado: tipo de apoyo de goma y dónde van. */
function GlassSupportFields({ def, model }: { def: import('../domain/types').ExtraPanel; model: Model }) {
  const project = useProject();
  const update = useStore((s) => s.updateExtraPanel);
  if (!isGlassMaterial(def.materialId ?? project.params.topMaterial)) return null;
  if (def.mount === 'calada' || (def.plane && def.plane.normal !== 'z')) return null;
  const g = def.glass ?? {};
  const kind = g.support ?? 'adhesivo';
  const set = (patch: Partial<NonNullable<typeof def.glass>>) => update(def.id, { glass: { ...g, ...patch } });
  const n = (model.assembly.pads ?? []).filter((p) => p.panel === `tabla-extra-${def.id}`).length;
  const sup = new Map<string, NonNullable<import('../domain/types').Panel['supports']>[number]>();
  for (const pn of model.assembly.panels) if (pn.key.split('~')[0] === `tabla-extra-${def.id}`) for (const x of pn.supports ?? []) if (!sup.has(x.key) || x.used) sup.set(x.key, x);
  const glassBottom = model.assembly.panels.find((p) => p.key.split('~')[0] === `tabla-extra-${def.id}`)?.min[2] ?? 0;
  const toggle = (key: string, on: boolean) => {
    const ex = new Set(g.exclude ?? []);
    if (on) ex.delete(key);
    else ex.add(key);
    set({ exclude: ex.size ? [...ex] : undefined });
  };
  return (
    <div style={{ borderTop: '1px solid var(--line)', marginTop: 6, paddingTop: 6 }}>
      <div className="small muted" style={{ marginBottom: 4 }}>
        {kind === 'ninguno' ? 'Sin apoyos: el vidrio apoya directo sobre lo que tiene abajo (sobre aluminio conviene poner algo para que no lo raye ni lo golpee).' : <>Apoyos del vidrio: no puede tocar el aluminio. </>}{kind === 'ninguno' ? '' : n ? `${n} apoyos, se ven en el 3D (Mostrar → Herrajes).` : 'No hay perfiles ni tablas justo debajo para ponerlos.'}
      </div>
      {sup.size > 0 && kind !== 'ninguno' && (
        <div style={{ marginBottom: 6 }}>
          <div className="small" style={{ marginBottom: 2 }}>Apoya sobre (destildá donde no querés apoyos):</div>
          {[...sup.values()].sort((a, b) => b.top - a.top).map((x) => (
            <label key={x.key} className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={x.used} disabled={x.why === 'bajo'} onChange={(e) => toggle(x.key, e.target.checked)} />
              <span>{x.name}</span>
              <span className="muted">
                {x.why === 'bajo' ? `${Math.round((glassBottom - x.top) * 10) / 10} mm abajo: el vidrio apoya en lo más alto, acá no` : x.why === 'quitado' ? 'sin apoyos' : `apoyo de ${Math.round((glassBottom - x.top) * 10) / 10} mm`}
              </span>
            </label>
          ))}
        </div>
      )}
      <Field label="Apoyo" wide>
        <ActSelect className="inp" value={kind} onChange={(e) => set({ support: e.target.value as 'adhesivo' | 'ranura' | 'acceso' | 'ninguno' })}>
          <option value="adhesivo">Almohadilla autoadhesiva transparente (2 mm)</option>
          <option value="ranura">Tope de goma roscado en la ranura (5 mm)</option>
          <option value="acceso">Tope de goma en agujero Ø14</option>
          <option value="ninguno">Sin apoyos: el vidrio apoya directo</option>
        </ActSelect>
      </Field>
      {kind === 'acceso' && (
        <Field label="Altura del tope">
          <NumInput value={g.gap ?? 3} onChange={(v) => set({ gap: Math.max(1, Math.min(10, v ?? 3)) })} unit="mm" step={0.5} min={1} max={10} />
        </Field>
      )}
      {kind !== 'ninguno' && (<>
      <Field label="Desde las puntas" help="Distancia de cada apoyo al extremo del tramo de perfil que queda bajo la tabla.">
        <NumInput value={g.inset ?? 50} onChange={(v) => set({ inset: Math.max(10, v ?? 50) })} unit="mm" step={5} min={10} />
      </Field>
      <Field label="Apoyos también en el medio" help="En los tramos de más de ~60 cm, uno más en el centro (recomendado en vidrios grandes o de poco espesor).">
        <Switch on={!!g.mid} onChange={(v) => set({ mid: v })} />
      </Field>
      </>)}
    </div>
  );
}

function ExtraPanelEditor({ pkey, model }: { pkey: string; model: Model }) {
  const project = useProject();
  const catalog = useStore((s) => s.catalog);
  const update = useStore((s) => s.updateExtraPanel);
  const remove = useStore((s) => s.removeMember);
  const def = (project.extraPanels ?? []).find((d) => `tabla-extra-${d.id}` === pkey.split('~')[0]);
  if (!def) return null;
  return (
    <Section title="Tabla agregada">
      {def.plane ? <PlaneInfo def={def} model={model} /> : <div className="small muted" style={{ marginBottom: 6 }}>
        {def.outline && isRectOutline(def.outline)
          ? 'Tabla rectangular apoyada: medidas y posición propias (no sigue a los perfiles).'
          : def.outline
          ? `Forma libre de ${def.outline.length} esquinas, apoyada sobre los perfiles. Las manijas de los bordes la estiran o achican; para cambiar la forma, eliminala y marcala de nuevo (herramienta Tabla → Por puntos).`
          : def.bounds?.length
            ? `Limitada por ${def.bounds.map((k) => model.assembly.members.find((m) => m.key === k)?.id ?? '(eliminado)').join(', ')}. Si esos perfiles cambian, la tabla los sigue. Donde no hay perfil queda abierta hasta el final de los perfiles.`
            : 'Apoya sobre el rectángulo de perfiles horizontales conectados a esa altura. Si cambian los perfiles, la tabla los sigue.'}
        {def.mount === 'calada' && !def.outline
          ? ' Calada: la medida la dan los perfiles de las ranuras. Si la estirás con las manijas naranjas o la movés (M), pasa a tener medidas propias (sigue calada, con sus lengüetas) y deja de seguir a los perfiles.'
          : ' Arrastrá las manijas naranjas de los 4 bordes para agrandarla o achicarla (se imantan a las caras de los perfiles)' + (def.outline ? '.' : '; al estirarla pasa a tener medidas propias y deja de seguir a los perfiles.')}
      </div>}
      <div className="row" style={{ gap: 6, margin: '2px 0 8px' }}>
        <button className="btn sm" title="Flechas para moverla en X, Y y Z (de a 5 mm, con imán a las caras de los perfiles)" onClick={() => { const st = useStore.getState(); st.setTool('seleccionar'); st.setMoveMode(true); toast('Arrastrá las flechas para mover la tabla · M o Esc para terminar'); }}>
          Mover (M)
        </button>
        <button className="btn sm" title="Copia en el mismo lugar y quedan las flechas para moverla (Ctrl+D · también Ctrl+C / Ctrl+V). Con varias seleccionadas, duplica todas." onClick={() => { const st = useStore.getState(); duplicateSelection(undefined, st.multi.length ? st.multi : [pkey]); }}>
          Duplicar
        </button>
        <button className="btn sm" title="Después hacé clic en la tabla de la que se copia: espesor, material, terminación, redondeo y apoyos (no las medidas)" onClick={() => (useStore.getState().setCopyPick({ target: pkey, what: 'tabla' }), toast('Hacé clic en la tabla de la que querés copiar · Esc cancela'))}>
          Copiar de otra tabla…
        </button>
      </div>
      {!def.plane && (!def.outline || isRectOutline(def.outline)) && <Field label="Montaje" wide>
        <ActSelect
          className="inp"
          value={def.outline ? 'apoyada' : def.mount ?? 'apoyada'}
          onChange={(e) => {
            const mount = e.target.value as 'apoyada' | 'calada';
            if (mount === 'calada' && def.outline) {
              // rectángulo → calada: los perfiles que corren por sus bordes pasan a ser sus límites
              const b = boundsAround(def.outline, def.z, model, catalog);
              if (!b.length) return toast('No hay perfiles a esa altura alrededor de la tabla para calarla.');
              const xs = def.outline.map((q) => q[0]);
              const ys = def.outline.map((q) => q[1]);
              update(def.id, { mount: 'calada', outline: undefined, bounds: b, a: b[0], hint: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] });
              return;
            }
            update(def.id, { mount });
          }}
        >
          <option value="apoyada">Apoyada sobre los perfiles</option>
          <option value="calada">Calada en las ranuras</option>
        </ActSelect>
      </Field>}
      {def.restOn && (
        <div className="note" style={{ marginTop: 6 }}>
          Apoyada sobre {model.assembly.panels.find((p) => p.key.split('~')[0] === def.restOn!.panel)?.id ?? '(tabla eliminada)'}
          {def.restOn.edge ? ', encima de su lengüeta' : ', encima de su cara de arriba'}: si esa {def.restOn.edge ? 'lengüeta' : 'tabla'} sube o baja, ésta la sigue.{' '}
          <button className="btn sm" onClick={() => useStore.getState().updateExtraPanel(def.id, { restOn: undefined, z: model.assembly.panels.find((p) => p.key === `tabla-extra-${def.id}`)?.min[2] ?? def.z })}>Soltar</button>
        </div>
      )}
      {def.outline && isRectOutline(def.outline) && <RectFields def={def} model={model} />}
      {def.mount === 'calada' && <InsetHeight def={def} model={model} />}
      {(def.plane || def.mount === 'calada') && <EdgeTongues def={def} model={model} />}
      <Field label="Espesor">
        <NumInput value={def.thickness} onChange={(v) => update(def.id, planeThickness(def, Math.max(3, v ?? 18)))} unit="mm" step={1} />
      </Field>
      <ShapeFields def={def} model={model} glass={isGlassMaterial(def.materialId ?? project.params.topMaterial)} />
      {(def.mount ?? 'apoyada') === 'apoyada' && !def.outline && !def.plane && <Field label="Voladizo (c/lado)" help="Cuánto sobresale la tabla del borde exterior de los perfiles. Negativo: queda más chica.">
        <NumInput value={def.overhang} onChange={(v) => update(def.id, { overhang: v ?? 0 })} unit="mm" step={5} />
      </Field>}
      <Field label="Material" wide>
        <PreviewSelect
          value={def.materialId ?? ''}
          options={[{ value: '', label: 'Igual a la tabla principal' }, ...catalog.surfaces.map((m) => ({ value: m.id, label: m.name }))]}
          onPreview={(x) => useStore.getState().setPreview(x === null ? null : (p) => ({ ...p, extraPanels: (p.extraPanels ?? []).map((e) => (e.id === def.id ? { ...e, materialId: x || null } : e)) }))}
          onChange={(x) => {
            // como en las opciones generales: el color de melamina pasa a ser el del material elegido
            const s = catalog.surfaces.find((q) => q.id === x);
            update(def.id, { materialId: x || null, ...(s ? { finish: { ...(def.finish ?? {}), topColor: s.color } } : {}) });
          }}
        />
      </Field>
      <PanelFinishFields def={def} />
      <GlassSupportFields def={def} model={model} />
      <div className="row" style={{ marginTop: 8, gap: 6, flexWrap: 'wrap' }}>
        <IsoButtons keys={[pkey]} model={model} />
      </div>
      <button className="btn sm" style={{ marginTop: 8 }} onClick={() => (remove(pkey.split('~')[0]), useStore.getState().select(null), toast('Tabla eliminada · Ctrl+Z para deshacer'))}>
        Eliminar tabla
      </button>
    </Section>
  );
}

const FINISH_KEYS = ['topFace', 'topFaceSpecies', 'topColor', 'topEdge', 'topEdgeSpecies', 'topEdgeColor', 'topCoat'] as const;

/** Terminación propia de una tabla: mismas opciones que las generales; lo que no se toca sigue a la general. */
function PanelFinishFields({ def, keys }: { def: import('../domain/types').ExtraPanel; keys?: string[] }) {
  const project = useProject();
  const fin = (def.finish ?? {}) as Record<string, unknown>;
  const own = FINISH_KEYS.some((k) => k !== 'topColor' && fin[k] !== undefined) || (fin.topColor !== undefined && fin.topColor !== project.params.topColor);
  // con varias tablas elegidas, se cambian todas (la principal sigue las opciones generales)
  const set = (k: string, v: unknown) =>
    keys ? forPanels(keys, (d) => ({ finish: { ...(d.finish ?? {}), [k]: v } }), () => useStore.getState().setParam(k, v)) : useStore.getState().updateExtraPanel(def.id, { finish: { ...(def.finish ?? {}), [k]: v } });
  return (
    <FinishFields
      base={{ ...project.params, topEnabled: true, topMaterial: def.materialId ?? project.params.topMaterial }}
      finish={def.finish}
      set={set}
      title={keys ? 'Terminación (se aplica a todas)' : <>Terminación de esta tabla {own ? '(propia)' : '(igual a la general)'}</>}
      onReset={own && !keys ? () => useStore.getState().updateExtraPanel(def.id, { finish: undefined }) : undefined}
    />
  );
}

/** Campos de terminación (cara, enchapado, color, cantos, laca) sobre una base; lo que no se toca sigue a la base. */
function FinishFields({ base, finish, set, title, onReset, resetLabel }: { base: Record<string, unknown>; finish?: object; set: (k: string, v: unknown) => void; title: React.ReactNode; onReset?: () => void; resetLabel?: string }) {
  const project = useProject();
  const fields = getTypology(project.typologyId)
    .schema.flatMap((g) => g.fields)
    .filter((f) => (FINISH_KEYS as readonly string[]).includes(f.path));
  if (!fields.length) return null;
  const eff: Record<string, unknown> = { ...base, ...(finish ?? {}) };
  const preview = (k: string, v: string | null) => {
    const st = useStore.getState();
    if (v === null) return st.setPreview(null);
    const p = dryRunProject(() => set(k, v));
    st.setPreview(p ? () => p : null);
  };
  const visible = fields.filter((f) => !f.visible || f.visible(eff));
  if (!visible.length) return null;
  return (
    <div style={{ borderTop: '1px solid var(--line)', marginTop: 6, paddingTop: 6 }}>
      <div className="small muted" style={{ marginBottom: 4 }}>
        {title}
        {onReset && (
          <a href="#" className="small" style={{ marginLeft: 6, color: '#ffb02e' }} onClick={(e) => (e.preventDefault(), onReset())}>
            {resetLabel ?? 'volver a la general'}
          </a>
        )}
      </div>
      {visible.map((f) =>
        f.type === 'select' ? (
          <Field key={f.path} label={f.label} wide>
            <PreviewSelect value={String(eff[f.path] ?? '')} options={(f.options ?? []).map((o) => ({ value: String(o.value), label: o.label, disabled: o.disabled }))} onPreview={(v) => preview(f.path, v)} onChange={(v) => set(f.path, v)} />
          </Field>
        ) : f.type === 'color' ? (
          <Field key={f.path} label={f.label}>
            <ColorField value={String(eff[f.path] ?? '')} onChange={(c) => set(f.path, c)} />
          </Field>
        ) : null,
      )}
    </div>
  );
}

/** Cambiar el espesor de una tabla entre perfiles sin que se meta en ellos. */
function planeThickness(def: import('../domain/types').ExtraPanel, T: number): Partial<import('../domain/types').ExtraPanel> {
  const P = def.plane;
  if (!P) return { thickness: T };
  const old = Math.max(3, def.thickness);
  // calada con la lengüeta a una altura dada (venía de un vano): queda fija la cara de arriba
  if (def.mount === 'calada' && P.tongueAt != null) return { thickness: T, plane: { ...P, n0: P.n0 + old - T, tongueT: P.tongueMax != null ? Math.min(T, P.tongueMax) : T } };
  if (def.mount === 'calada') return { thickness: T, plane: { ...P, n0: P.n0 + (old - T) / 2, tongueT: P.tongueMax != null ? Math.min(T, P.tongueMax) : T } };
  return { thickness: T, plane: { ...P, n0: (P.side ?? 1) > 0 ? P.n0 : P.n0 + old - T } };
}

const PLANE_AXES_TXT: Record<'x' | 'y' | 'z', [string, string]> = { x: ['Profundidad (Y)', 'Alto (Z)'], y: ['Ancho (X)', 'Alto (Z)'], z: ['Ancho (X)', 'Profundidad (Y)'] };
const SIDE_TXT: Record<'x' | 'y' | 'z', [string, string]> = { x: ['cara izquierda', 'cara derecha'], y: ['cara de adelante', 'cara de atrás'], z: ['cara de abajo', 'cara de arriba'] };

/** Tabla entre dos perfiles: montaje, lado y medidas. */
function PlaneInfo({ def, model }: { def: import('../domain/types').ExtraPanel; model: Model }) {
  const catalog = useStore((s) => s.catalog);
  const P = def.plane!;
  const names = (def.bounds ?? []).map((k) => model.assembly.members.find((m) => m.key === k)?.id ?? '(eliminado)');
  const canRedo = (def.bounds ?? []).length === 2 && (def.bounds ?? []).every((k) => model.assembly.members.some((m) => m.key === k));
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const value = def.mount === 'calada' ? 'calada' : (P.side ?? 1) > 0 ? 'ap+' : 'ap-';
  const setMount = (v: string) => {
    if (!canRedo) return toast('Uno de los dos perfiles ya no está: eliminá la tabla y hacela de nuevo.');
    const mount = v === 'calada' ? 'calada' : 'apoyada';
    const side = v === 'ap-' ? -1 : 1;
    const look = model.assembly.panels[0]?.look;
    const r = betweenPanelDef(def.bounds![0], def.bounds![1], mount, side, def.thickness, model.assembly.members, catalog, look?.core === 'vidrio' || look?.core === 'acrilico');
    if ('error' in r) return toast(`No se puede: ${r.error}.`);
    useStore.getState().updateExtraPanel(def.id, { mount, plane: r.plane });
  };
  const setRange = (which: 'u' | 'v', size: number) => {
    if (!(size >= 20)) return;
    const rg = P[which];
    useStore.getState().updateExtraPanel(def.id, { plane: { ...P, [which]: [rg[0], rg[0] + size] } });
  };
  return (
    <>
      <div className="small muted" style={{ marginBottom: 6 }}>
        Tabla {P.normal === 'z' ? 'acostada' : 'parada'}{names.length ? ` entre ${names.join(names.length === 2 ? ' y ' : ', ')}` : ''}: medidas propias (si movés los perfiles no los sigue). Arrastrá las manijas naranjas de los bordes para agrandarla o achicarla.
      </div>
      <Field label="Montaje" wide>
        <ActSelect className="inp" value={value} onChange={(e) => setMount(e.target.value)}>
          <option value="calada">Calada en las ranuras</option>
          <option value="ap-">Apoyada en la {SIDE_TXT[P.normal][0]}</option>
          <option value="ap+">Apoyada en la {SIDE_TXT[P.normal][1]}</option>
        </ActSelect>
      </Field>
      {def.mount === 'calada' && (
        <Field label="Bordes calados" wide help="Al estirarla o moverla contra un perfil, el borde que queda contra su ranura lleva lengüeta (y ruteado) solo. En tablas paradas alcanza con los laterales: la tabla queda trabada y es menos trabajo.">
          <ActSelect value={def.tongueEdges ?? 'auto'} onChange={(e) => useStore.getState().updateExtraPanel(def.id, { tongueEdges: e.target.value as 'auto' | 'todos' | 'manual' })}>
            <option value="auto">{P.normal === 'z' ? 'Todos los que tocan un perfil (recomendado)' : 'Sólo los laterales (recomendado)'}</option>
            {P.normal !== 'z' && <option value="todos">Todos los que tocan un perfil (también arriba y abajo)</option>}
            <option value="manual">Sólo los de los perfiles elegidos al crearla</option>
          </ActSelect>
        </Field>
      )}
      <Field label={PLANE_AXES_TXT[P.normal][0]} help={P.tongues ? 'Cuerpo visible; la medida de corte suma las lengüetas.' : undefined}>
        <NumInput value={r1(P.u[1] - P.u[0])} unit="mm" step={10} min={20} onChange={(v) => v && setRange('u', v)} />
      </Field>
      <Field label={PLANE_AXES_TXT[P.normal][1]}>
        <NumInput value={r1(P.v[1] - P.v[0])} unit="mm" step={10} min={20} onChange={(v) => v && setRange('v', v)} />
      </Field>
    </>
  );
}

/** Madera calada: dónde queda la tabla (la lengüeta siempre en la ranura). */
function InsetHeight({ def, model }: { def: import('../domain/types').ExtraPanel; model: Model }) {
  const pn = model.assembly.panels.find((p) => p.key.split('~')[0] === `tabla-extra-${def.id}`);
  if (!pn || pn.look.core === 'vidrio' || pn.look.core === 'acrilico' || (pn.normal && pn.normal !== ('z' as never))) return null;
  const mode = def.insetAlign ?? 'ras';
  const set = (patch: Partial<import('../domain/types').ExtraPanel>) => useStore.getState().updateExtraPanel(def.id, patch);
  const T = panelThickness(pn);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const ins = pn.inset;
  const warn = model.warnings.find((w) => w.code === 'calado-espesor-insuficiente' && w.refs.includes(`tabla-extra-${def.id}`));
  return (
    <div style={{ marginTop: 8 }}>
      <Field label="Altura de la tabla" wide help="La lengüeta siempre queda en la ranura del perfil; lo que sube o baja es la tabla.">
        <ActSelect value={mode} onChange={(e) => set({ insetAlign: e.target.value as 'ras' | 'centrada' | 'libre', ...(e.target.value === 'libre' && def.insetDrop == null ? { insetDrop: 0 } : {}) })}>
          <option value="ras">Al ras de arriba del perfil</option>
          <option value="centrada">Lengüeta centrada en el espesor</option>
          <option value="libre">Libre (a mano, en mm)</option>
        </ActSelect>
      </Field>
      {mode === 'libre' && (
        <Field label="Por debajo del ras" help="0 = al ras; positivo = más abajo; negativo = sobresale del perfil.">
          <div className="row" style={{ flexWrap: 'nowrap', gap: 3 }}>
            <button className="btn sm" title="Subir 1 mm" onClick={() => set({ insetDrop: r1((def.insetDrop ?? 0) - 1) })}>▲</button>
            <NumInput value={def.insetDrop ?? 0} unit="mm" step={0.5} onChange={(v) => v != null && set({ insetDrop: v })} />
            <button className="btn sm" title="Bajar 1 mm" onClick={() => set({ insetDrop: r1((def.insetDrop ?? 0) + 1) })}>▼</button>
          </div>
        </Field>
      )}
      {ins && (
        <div className="small muted" style={{ lineHeight: 1.45 }}>
          Canto de {T} mm: lengüeta de {r1(ins.tongueThickness)} mm, con {r1(ins.rebateBottom)} mm rebajados abajo y {r1(ins.rebateTop)} mm arriba.
        </div>
      )}
      {warn && <div className="small" style={{ color: 'var(--warn)', marginTop: 4, lineHeight: 1.45 }}>{warn.message.replace(/^[^:]*: (.)/, (_m, c: string) => c.toUpperCase())}</div>}
    </div>
  );
}

const EDGE_NAMES: Record<'x' | 'y' | 'z', Record<EdgeKey, string>> = {
  z: { u0: 'Izquierdo', u1: 'Derecho', v0: 'Frente', v1: 'Fondo' },
  x: { u0: 'Frente', u1: 'Fondo', v0: 'Abajo', v1: 'Arriba' },
  y: { u0: 'Izquierdo', u1: 'Derecho', v0: 'Abajo', v1: 'Arriba' },
};

/** Calado borde por borde: prender / apagar y medidas de cada lengüeta (o galce). */
function EdgeTongues({ def, model }: { def: import('../domain/types').ExtraPanel; model: Model }) {
  const parts = model.assembly.panels.filter((p) => p.key.split('~')[0] === `tabla-extra-${def.id}`);
  const pn = parts[0];
  if (!pn) return null;
  const normal = (pn.normal ?? 'z') as 'x' | 'y' | 'z';
  const [iu, iv] = planeAxes(normal);
  const ni = normal === 'x' ? 0 : normal === 'y' ? 1 : 2;
  const T = panelThickness(pn);
  const n0 = pn.min[ni];
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const edgeOf = (st: { min: Vec3; size: Vec3; edge?: EdgeKey }): EdgeKey | null => {
    if (st.edge) return st.edge;
    if (st.min[iu] < pn.min[iu] - 0.01) return 'u0';
    if (st.min[iu] + st.size[iu] > pn.min[iu] + pn.size[iu] + 0.01) return 'u1';
    if (st.min[iv] < pn.min[iv] - 0.01) return 'v0';
    if (st.min[iv] + st.size[iv] > pn.min[iv] + pn.size[iv] + 0.01) return 'v1';
    return null;
  };
  const cur: Partial<Record<EdgeKey, { depth: number; t: number; at: number }>> = {};
  for (const st of pn.inset?.strips ?? []) {
    const k = edgeOf(st);
    if (!k || cur[k]) continue;
    cur[k] = { depth: r1(st.size[k[0] === 'u' ? iu : iv]), t: r1(st.size[ni]), at: r1(st.min[ni] - n0) };
  }
  const ov = def.plane?.edges ?? {};
  const canEdit = !!def.plane || (def.mount === 'calada' && parts.length === 1);
  const setEdge = (k: EdgeKey, patch: import('../domain/types').EdgeTongue | null) => {
    const st = useStore.getState();
    const dcur = (st.current().extraPanels ?? []).find((d) => d.id === def.id);
    if (!dcur) return;
    const own = ownGeometryPatch(dcur, parts);
    const P = (own?.plane ?? dcur.plane)!;
    if (!P) return toast('Esta tabla no se puede calar borde por borde.');
    const edges = { ...(P.edges ?? {}) };
    if (patch === null) delete edges[k];
    else edges[k] = { ...(edges[k] ?? {}), ...patch };
    st.updateExtraPanel(def.id, { ...(own ?? {}), plane: { ...P, edges } });
  };
  const names = EDGE_NAMES[normal];
  return (
    <div className="edge-tongues">
      <div className="small muted" style={{ margin: '8px 0 4px', lineHeight: 1.45 }}>
        <b style={{ color: 'var(--text)' }}>Calado por borde.</b> Automático: lleva lengüeta el borde que toca la ranura de un perfil. Podés prenderlo en un borde libre (p. ej. como galce para apoyar un vidrio al lado) o apagarlo, y cambiar sus medidas.
      </div>
      {(['u0', 'u1', 'v0', 'v1'] as const).map((k) => {
        const o = ov[k];
        const c = cur[k];
        const mode = o?.on === true ? 'on' : o?.on === false ? 'off' : 'auto';
        return (
          <div key={k} className="edge-row">
            <div className="edge-h">
              <span>{names[k]}</span>
              <span className={`st ${c ? 'ok' : 'sin-datos'}`}>{c ? 'calado' : 'sin calado'}</span>
              <span className="grow" />
              {canEdit && (
                <div style={{ width: 118 }}>
                  <ActSelect value={mode} onChange={(e) => setEdge(k, e.target.value === 'auto' ? null : { on: e.target.value === 'on' })}>
                    <option value="auto">Automático</option>
                    <option value="on">Con calado</option>
                    <option value="off">Sin calado</option>
                  </ActSelect>
                </div>
              )}
            </div>
            {c && (
              <div className="edge-nums">
                <label>
                  Saliente
                  <NumInput value={c.depth} unit="mm" step={0.5} min={1} onChange={(v) => v != null && v > 0 && setEdge(k, { depth: v })} />
                </label>
                <label>
                  Espesor
                  <NumInput value={c.t} unit="mm" step={0.5} min={0.5} onChange={(v) => v != null && v > 0 && setEdge(k, { t: Math.min(v, T) })} />
                </label>
                <label>
                  Altura
                  <NumInput value={c.at} unit="mm" step={0.5} min={0} onChange={(v) => v != null && setEdge(k, { at: Math.max(0, Math.min(v, T - c.t)) })} />
                </label>
                {o && (o.depth != null || o.t != null || o.at != null) && (
                  <button className="btn sm ghost" title="Volver a las medidas automáticas" onClick={() => setEdge(k, { depth: undefined, t: undefined, at: undefined })}>↺</button>
                )}
              </div>
            )}
          </div>
        );
      })}
      <div className="small muted" style={{ marginTop: 4 }}>Saliente: cuánto sobresale del cuerpo. Altura: desde la cara de abajo de la tabla ({T} mm de espesor) hasta la cara de abajo de la lengüeta.</div>
    </div>
  );
}

/** Tabla rectangular suelta: posición y medidas. */
function RectFields({ def, model }: { def: import('../domain/types').ExtraPanel; model: Model }) {
  const o = def.outline!;
  const x0 = Math.min(...o.map((q) => q[0]));
  const x1 = Math.max(...o.map((q) => q[0]));
  const y0 = Math.min(...o.map((q) => q[1]));
  const y1 = Math.max(...o.map((q) => q[1]));
  const set = (a: number, b: number, c: number, d: number) =>
    useStore.getState().updateExtraPanel(def.id, { outline: [[a, c], [b, c], [b, d], [a, d]] });
  const r1 = (v: number) => Math.round(v * 10) / 10;
  // vidrio: la cara de abajo queda sobre los topes de goma (la altura guardada es la del perfil)
  const project = useProject();
  const lift = isGlassMaterial(def.materialId ?? project.params.topMaterial) ? extraGlassGap(def) : 0;
  return (
    <>
      <Field label="Ancho (X)">
        <NumInput value={r1(x1 - x0)} unit="mm" step={10} min={20} onChange={(v) => v && v >= 20 && set(x0, x0 + v, y0, y1)} />
      </Field>
      <Field label="Profundidad (Y)">
        <NumInput value={r1(y1 - y0)} unit="mm" step={10} min={20} onChange={(v) => v && v >= 20 && set(x0, x1, y0, y0 + v)} />
      </Field>
      <Field label="Desde X (izq.)">
        <NumInput value={r1(x0)} unit="mm" step={5} onChange={(v) => v != null && set(v, v + x1 - x0, y0, y1)} />
      </Field>
      <Field label="Desde Y (frente)">
        <NumInput value={r1(y0)} unit="mm" step={5} onChange={(v) => v != null && set(x0, x1, v, v + y1 - y0)} />
      </Field>
      {def.z != null && (
        <Field label="Altura (cara de abajo)">
          <NumInput value={r1(model.assembly.panels.find((p) => p.key.split('~')[0] === `tabla-extra-${def.id}`)?.min[2] ?? def.z + lift)} unit="mm" step={5} onChange={(v) => v != null && useStore.getState().updateExtraPanel(def.id, { z: v - lift, a: '', restOn: undefined, ...(lift ? { glass: def.glass ?? {} } : {}) })} />
        </Field>
      )}
    </>
  );
}

/** Perfiles horizontales a la altura de la tabla que corren por los bordes del rectángulo. */
function boundsAround(o: [number, number][], z: number | undefined, model: Model, catalog: ReturnType<typeof useStore.getState>['catalog']): string[] {
  const x0 = Math.min(...o.map((q) => q[0]));
  const x1 = Math.max(...o.map((q) => q[0]));
  const y0 = Math.min(...o.map((q) => q[1]));
  const y1 = Math.max(...o.map((q) => q[1]));
  const out: string[] = [];
  for (const m of model.assembly.members) {
    if (m.axis === 'z') continue;
    const p = catalog.profiles.find((x) => x.id === m.profileId);
    if (!p) continue;
    const e = sectionExtents(m, p);
    if (z != null && Math.abs(m.start[2] + e.z / 2 - z) > 45) continue;
    const i = m.axis === 'x' ? 0 : 1;
    const o2 = 1 - i;
    const [lo, hi] = i === 0 ? [x0, x1] : [y0, y1];
    const edges = o2 === 0 ? [x0, x1] : [y0, y1];
    const along = Math.min(hi, m.start[i] + m.length) - Math.max(lo, m.start[i]);
    if (along < (hi - lo) * 0.5) continue;
    if (edges.some((ed) => Math.abs(m.start[o2] - ed) <= (o2 === 0 ? e.x : e.y))) out.push(m.key);
  }
  return out;
}

const CORNER_NAMES = ['Frente izq.', 'Frente der.', 'Fondo der.', 'Fondo izq.'];

/** Forma en planta (rectangular / circular), esquinas y perfil del canto arriba y abajo. */
function ShapeFields({ def, model, glass }: { def: import('../domain/types').ExtraPanel; model: Model; glass: boolean }) {
  const project = useProject();
  const [each, setEach] = useState(false);
  const parts = model.assembly.panels.filter((p) => p.key.split('~')[0] === `tabla-extra-${def.id}`);
  const pn = parts[0];
  if (!pn) return null;
  const upd = (patch: Partial<import('../domain/types').ExtraPanel>) => useStore.getState().updateExtraPanel(def.id, patch);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const canShape = shapeAllowed(def) && !pn.normal && parts.length === 1 && (!def.outline || isRectOutline(def.outline));
  const circle = def.shape === 'circulo';
  // diámetro / pasar a círculo: la tabla toma medidas propias, cuadrada alrededor de su centro
  const setDiameter = (D: number, extra: Partial<import('../domain/types').ExtraPanel> = {}) => {
    const st = useStore.getState();
    const dcur = (st.current().extraPanels ?? []).find((d) => d.id === def.id);
    if (!dcur) return;
    const own = ownGeometryPatch(dcur, parts) ?? {};
    const d0 = { ...dcur, ...own };
    const cx = pn.min[0] + pn.size[0] / 2;
    const cy = pn.min[1] + pn.size[1] / 2;
    const a: [number, number] = [r1(cx - D / 2), r1(cx + D / 2)];
    const b: [number, number] = [r1(cy - D / 2), r1(cy + D / 2)];
    if (d0.plane) st.updateExtraPanel(def.id, { ...own, ...extra, plane: { ...d0.plane, u: a, v: b } });
    else if (d0.outline) st.updateExtraPanel(def.id, { ...own, ...extra, outline: [[a[0], b[0]], [a[1], b[0]], [a[1], b[1]], [a[0], b[1]]] });
  };
  const corners = def.corners ?? [];
  const c0 = corners[0] ?? { type: 'recta', size: 20 };
  const allSame = corners.length === 0 || corners.every((c) => c && c.type === c0.type && Math.abs(c.size - c0.size) < 0.05);
  const setCorner = (i: number | 'all', c: import('../domain/types').CornerCut) => {
    const next = [0, 1, 2, 3].map((k) => (i === 'all' || i === k ? c : corners[k] ?? { type: 'recta' as const, size: 20 }));
    upd({ corners: next.every((x) => x.type === 'recta') ? undefined : next });
  };
  const cornerRow = (label: string, c: import('../domain/types').CornerCut, i: number | 'all') => (
    <div className="edge-row" key={String(i)}>
      <span className="small" style={{ width: 70 }}>{label}</span>
      <select className="inp" style={{ width: 110 }} value={c.type} onChange={(e) => setCorner(i, { type: e.target.value as 'recta', size: c.size || 20 })}>
        <option value="recta">Viva</option>
        <option value="radio">Redondeada</option>
        <option value="chaflan">Chaflán</option>
      </select>
      {c.type !== 'recta' && <NumInput value={c.size} onChange={(v) => v != null && setCorner(i, { ...c, size: Math.max(0, v) })} unit="mm" step={5} min={0} width={60} />}
    </div>
  );
  const general = Number(project.params.topEdgeRadius ?? 2);
  const baseR = def.edgeRadius ?? general;
  const baseProf: import('../domain/types').EdgeProfile = { type: baseR > 0.05 ? 'redondeado' : 'recto', size: baseR };
  const top = def.edgeTop ?? baseProf;
  const bottom = def.edgeBottom ?? baseProf;
  const edgeRow = (label: string, e: import('../domain/types').EdgeProfile, k: 'edgeTop' | 'edgeBottom') => (
    <div className="edge-row" key={k}>
      <span className="small" style={{ width: 70 }}>{label}</span>
      <select className="inp" style={{ width: 110 }} value={e.type} onChange={(ev) => upd({ [k]: { type: ev.target.value as 'recto', size: e.size > 0.05 ? e.size : ev.target.value === 'chaflan' ? 5 : 2 } })}>
        <option value="recto">Viva</option>
        <option value="redondeado">Redondeada</option>
        <option value="chaflan">Chaflán 45°</option>
      </select>
      {e.type !== 'recto' && <NumInput value={r1(e.size)} onChange={(v) => v != null && upd({ [k]: { ...e, size: Math.max(0, v) } })} unit="mm" step={1} min={0} width={60} />}
    </div>
  );
  return (
    <>
      {canShape && (
        <Field label="Forma" help="Circular: la tabla queda redonda, centrada en el mismo lugar. Se agranda con la manija o con el diámetro.">
          <select
            className="inp"
            value={circle ? 'circulo' : 'rect'}
            onChange={(e) => (e.target.value === 'circulo' ? setDiameter(r1(Math.min(pn.size[0], pn.size[1])), { shape: 'circulo' }) : upd({ shape: undefined }))}
          >
            <option value="rect">Rectangular</option>
            <option value="circulo">Circular</option>
          </select>
        </Field>
      )}
      {canShape && circle && (
        <Field label="Diámetro">
          <NumInput value={r1(pn.size[0])} onChange={(v) => v != null && v >= 20 && setDiameter(v)} unit="mm" step={10} min={20} />
        </Field>
      )}
      {canShape && !circle && (
        <div className="edge-tongues" style={{ marginTop: 6 }}>
          <div className="small muted" style={{ marginBottom: 4 }}>
            Esquinas (en planta){' '}
            <a href="#" className="small" onClick={(e) => (e.preventDefault(), setEach(!each))}>
              {each || !allSame ? 'todas iguales' : 'cada una'}
            </a>
          </div>
          {each || !allSame ? CORNER_NAMES.map((n, i) => cornerRow(n, corners[i] ?? { type: 'recta', size: 20 }, i)) : cornerRow('Todas', c0, 'all')}
        </div>
      )}
      {!glass && (
        <div className="edge-tongues" style={{ marginTop: 6 }}>
          <div className="small muted" style={{ marginBottom: 4 }}>
            Aristas del canto{' '}
            {(def.edgeTop || def.edgeBottom || def.edgeRadius != null) && (
              <a href="#" className="small" style={{ color: '#ffb02e' }} onClick={(e) => (e.preventDefault(), upd({ edgeTop: undefined, edgeBottom: undefined, edgeRadius: undefined }))}>
                usar el general (R{general})
              </a>
            )}
          </div>
          {edgeRow('Arriba', top, 'edgeTop')}
          {edgeRow('Abajo', bottom, 'edgeBottom')}
        </div>
      )}
    </>
  );
}
