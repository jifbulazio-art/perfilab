import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Model } from '../engine/model';
import { groupOf, useStore } from '../state/store';
import { onContextMenu, type CtxRequest } from './ctxBus';
import { duplicateSelection } from './dupActions';
import { useLamps } from './LampsList';
import { connectedPieces } from '../engine/leds';
import { updateLeds } from './ledActions';
import { groupSelection, pickedKeys, ungroupSelection } from './SelectionTools';

/** Mismo efecto que el atajo de teclado (así el menú y las teclas hacen exactamente lo mismo). */
const press = (key: string, mods: { ctrl?: boolean; shift?: boolean } = {}) =>
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: !!mods.ctrl, shiftKey: !!mods.shift, bubbles: true }));

interface Item {
  label: string;
  hint?: string;
  run: () => void;
  danger?: boolean;
  dot?: string;
}

/**
 * Menú del clic derecho (un clic, sin arrastrar): atajos a lo que más se usa con lo elegido — luces de la
 * lámpara, aislar, ocultar, agrupar, mover, duplicar, borrar. Lo de configurar (perfil, patas…) queda en el
 * panel derecho.
 */
export default function ContextMenu({ model }: { model: Model }) {
  const [req, setReq] = useState<CtxRequest | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const lamps = useLamps(model);
  // se suscribe para refrescar el menú si cambia algo con el menú abierto
  useStore((s) => s.selection);
  useStore((s) => s.multi);
  const project = useStore((s) => s.projects.find((p) => p.id === s.currentId)!);
  const flags = useStore((s) => s.flags);
  const isolated = useStore((s) => s.isolated);
  const clipboard = useStore((s) => s.clipboard);

  useEffect(
    () =>
      onContextMenu((r) => {
        const st = useStore.getState();
        if (st.tool !== 'seleccionar' || st.moveMode) return;
        // con algo elegido, el clic derecho en cualquier lado (sobre la pieza o no) da las opciones de lo elegido;
        // sin nada elegido, sobre una pieza la elige (con su grupo); en el vacío, las opciones generales
        if (pickedKeys().length) r = { ...r, key: pickedKeys()[0] };
        else if (r.key) st.pickPiece(r.key);
        setReq(r);
        setPos({ x: r.x, y: r.y });
      }),
    [],
  );
  // que no se salga de la pantalla
  useLayoutEffect(() => {
    if (!req || !ref.current) return;
    const b = ref.current.getBoundingClientRect();
    const x = Math.max(4, Math.min(req.x, window.innerWidth - b.width - 4));
    const y = Math.max(4, Math.min(req.y, window.innerHeight - b.height - 4));
    if (x !== pos?.x || y !== pos?.y) setPos({ x, y });
  });
  useEffect(() => {
    if (!req) return;
    const close = (e: Event) => {
      if (e instanceof MouseEvent && ref.current?.contains(e.target as Node)) return;
      setReq(null);
    };
    // Esc con el menú abierto sólo cierra el menú (no suelta la selección)
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      setReq(null);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('wheel', close, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('wheel', close, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', close);
    };
  }, [req]);
  if (!req || !pos) return null;

  const st = useStore.getState();
  const leds = project.leds ?? [];
  const keys = req.key ? pickedKeys() : [];
  const sections: { title?: string; items: Item[] }[] = [];
  const hex = (on: boolean) => (on ? '#ffd27a' : '#4a4d52');
  const allLit = (ids: string[]) => ids.length > 0 && leds.filter((l) => ids.includes(l.id)).some((l) => l.on !== false);
  const switchLeds = (ids: string[], on: boolean) => updateLeds(ids, () => ({ on }));
  let title = '';

  if (keys.length) {
    const ks = new Set(keys);
    const ms = model.assembly.members.filter((m) => ks.has(m.key));
    const pns = model.assembly.panels.filter((p) => ks.has(p.key));
    const one = keys.length === 1 ? ms[0] ?? pns[0] : null;
    const mine = lamps.filter((l) => l.keys.some((k) => ks.has(k)));
    const whole = mine.length === 1 && mine[0].keys.length === keys.length && mine[0].keys.every((k) => ks.has(k)) ? mine[0] : null;
    title = whole ? whole.name : one ? `${one.id} · ${one.label}` : `${keys.length} piezas`;

    // ------------------------------------------------ luces
    const light: Item[] = [];
    const selLeds = leds.filter((l) => ks.has(l.member)).map((l) => l.id);
    for (const l of mine.slice(0, 3)) {
      const on = allLit(l.ledIds);
      light.push({ label: `${on ? 'Apagar' : 'Prender'} ${l.name}`, dot: hex(on), run: () => switchLeds(l.ledIds, !on) });
    }
    if (selLeds.length && !mine.some((l) => l.ledIds.length === selLeds.length && l.ledIds.every((id) => selLeds.includes(id)))) {
      const on = allLit(selLeds);
      light.push({ label: `${on ? 'Apagar' : 'Prender'} sólo las tiras de lo elegido`, dot: hex(on), run: () => switchLeds(selLeds, !on) });
    }
    if (mine.length && lamps.length > 1) {
      const mineIds = new Set(mine.flatMap((l) => l.ledIds));
      light.push({
        label: mine.length === 1 ? `Dejar prendida sólo ${mine[0].name}` : 'Dejar prendidas sólo estas lámparas',
        run: () => {
          switchLeds(leds.filter((l) => !mineIds.has(l.id)).map((l) => l.id), false);
          switchLeds([...mineIds], true);
        },
      });
    }
    if (mine.length === 1 && !whole) light.push({ label: `Elegir toda ${mine[0].name}`, run: () => useStore.setState({ multi: mine[0].keys, selection: { kind: 'member', key: mine[0].keys[0] }, ledEdit: null }) });
    if (light.length) sections.push({ title: 'Luz', items: light });

    // ------------------------------------------------ vista
    const view: Item[] = [];
    const isoKeys = st.isoKeys;
    const isoHere = !!isoKeys && isoKeys.length === keys.length && keys.every((k) => isoKeys.includes(k));
    view.push(isoHere ? { label: 'Quitar aislado (ver todo)', hint: 'I', dot: '#2fc2b0', run: () => st.unisolate() } : { label: 'Aislar (sólo esto a la vista)', hint: 'I', run: () => st.isolate(keys) });
    // todo lo unido (se toca o está agrupado): la lámpara o el mueble entero, sin tener que elegirlo a mano
    const joined = connectedPieces(model.assembly.members, model.assembly.panels, (id) => st.catalog.profiles.find((x) => x.id === id), keys, project.groups ?? []);
    if (joined.length > keys.length) {
      const isoJ = !!isoKeys && isoKeys.length === joined.length && joined.every((k) => isoKeys.includes(k));
      view.push(isoJ ? { label: 'Quitar aislado (ver todo)', dot: '#2fc2b0', run: () => st.unisolate() } : { label: `Aislar todo lo unido (${joined.length} piezas)`, run: () => st.isolate(joined) });
    }
    view.push({ label: 'Ocultar', hint: 'O', run: () => press('o') });
    view.push({
      label: 'Acercarse',
      hint: 'F',
      run: () => {
        const lo = [Infinity, Infinity, Infinity];
        const hi = [-Infinity, -Infinity, -Infinity];
        const add = (p: number[]) => p.forEach((v, i) => ((lo[i] = Math.min(lo[i], v)), (hi[i] = Math.max(hi[i], v))));
        for (const m of ms) {
          const e = [...m.start];
          e[m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2] += m.length;
          add(m.start);
          add(e);
        }
        for (const p of pns) {
          add(p.min);
          add([p.min[0] + p.size[0], p.min[1] + p.size[1], p.min[2] + p.size[2]]);
        }
        if (!isFinite(lo[0])) return;
        const c = lo.map((v, i) => (v + hi[i]) / 2) as [number, number, number];
        st.focusOn(c, Math.max(40, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2.5));
      },
    });
    if (flags.hidden.length && !isolated) view.push({ label: 'Mostrar las piezas ocultas', hint: 'Shift+O', run: () => press('O', { shift: true }) });
    view.push({ label: 'Deseleccionar', hint: 'Esc', run: () => st.select(null) });
    sections.push({ title: 'Vista', items: view });

    // ------------------------------------------------ editar
    const edit: Item[] = [];
    const grouped = keys.some((k) => groupOf(project, k));
    const g0 = groupOf(project, keys[0]);
    const sameGroup = !!g0 && keys.every((k) => groupOf(project, k)?.id === g0.id);
    if (keys.length > 1 && !sameGroup) edit.push({ label: 'Agrupar', hint: 'Ctrl+G', run: groupSelection });
    if (grouped) edit.push({ label: 'Desagrupar', hint: 'Ctrl+Shift+G', run: ungroupSelection });
    edit.push({ label: 'Mover', hint: 'M', run: () => press('m') });
    edit.push({ label: 'Duplicar', hint: 'Ctrl+D', run: () => duplicateSelection() });
    if (ms.length) {
      edit.push({ label: 'Copia espejada ↔ (izquierda / derecha)', run: () => duplicateSelection('x') });
      edit.push({ label: 'Copia espejada ↕ (adelante / atrás)', run: () => duplicateSelection('y') });
    }
    edit.push({ label: 'Copiar', hint: 'Ctrl+C', run: () => press('c', { ctrl: true }) });
    if (clipboard.length) edit.push({ label: 'Pegar', hint: 'Ctrl+V', run: () => press('v', { ctrl: true }) });
    edit.push({ label: 'Eliminar', hint: 'Supr', danger: true, run: () => press('Delete') });
    sections.push({ title: 'Editar', items: edit });
  } else {
    // ------------------------------------------------ en el vacío
    title = 'Diseño';
    const all = leds.map((l) => l.id);
    if (all.length) {
      const on = allLit(all);
      const items: Item[] = [{ label: `${on ? 'Apagar' : 'Prender'} todas las luces`, dot: hex(on), run: () => switchLeds(all, !on) }];
      for (const l of lamps.slice(0, 12)) {
        const lo = allLit(l.ledIds);
        items.push({ label: `${lo ? 'Apagar' : 'Prender'} ${l.name}`, dot: hex(lo), run: () => switchLeds(l.ledIds, !lo) });
      }
      sections.push({ title: 'Luz', items });
    }
    const view: Item[] = [];
    if (isolated) view.push({ label: 'Mostrar todo (salir de aislar)', hint: 'I', run: () => st.unisolate() });
    else if (flags.hidden.length) view.push({ label: `Mostrar las piezas ocultas (${flags.hidden.length})`, hint: 'Shift+O', run: () => press('O', { shift: true }) });
    view.push({ label: 'Ver todo el diseño', hint: '0', run: () => press('0') });
    view.push({ label: flags.xray ? 'Quitar transparente' : 'Transparente', hint: 'X', run: () => press('x') });
    sections.push({ title: 'Vista', items: view });
    const add: Item[] = [{ label: '＋ Perfil', hint: 'P', run: () => press('p') }, { label: '＋ Tabla', hint: 'T', run: () => press('t') }];
    if (clipboard.length) add.push({ label: 'Pegar', hint: 'Ctrl+V', run: () => press('v', { ctrl: true }) });
    sections.push({ title: 'Agregar', items: add });
  }

  return (
    <div ref={ref} className="ctx-menu" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      <div className="ctx-title">{title}</div>
      {sections.map((s, i) => (
        <div key={i} className="ctx-sec">
          {s.title && <div className="ctx-sec-t">{s.title}</div>}
          {s.items.map((it) => (
            <button
              key={it.label}
              className={`ctx-item ${it.danger ? 'danger' : ''}`}
              onClick={() => {
                setReq(null);
                it.run();
              }}
            >
              <span>
                {it.dot && <span className="ctx-dot" style={{ background: it.dot }} />}
                {it.label}
              </span>
              {it.hint && <kbd>{it.hint}</kbd>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
