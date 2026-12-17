import { Children, isValidElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { create } from 'zustand';
import { useStore as useAppStore } from '../state/store';
import { dryRunProject, isDryRun } from '../state/history';
const useRecent = () => useAppStore((s) => s.recentColors);
const pushRecent = (c: string) => useAppStore.getState().pushRecentColor(c);

export function NumInput({ value, onChange, unit, min, max, step = 1, width, disabled, allowNull, placeholder }: { placeholder?: string; value: number | null; onChange: (v: number | null) => void; unit?: string; min?: number; max?: number; step?: number; width?: number | string; disabled?: boolean; allowNull?: boolean }) {
  const [txt, setTxt] = useState(value == null ? '' : String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setTxt(value == null ? '' : String(value));
  }, [value]);
  const parse = (s: string): number | null | undefined => {
    if (s.trim() === '') return allowNull ? null : undefined;
    const v = Number(s.replace(',', '.'));
    if (!Number.isFinite(v)) return undefined;
    return v;
  };
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const commit = (s: string, final: boolean) => {
    const v = parse(s);
    if (v === undefined) {
      if (final) setTxt(value == null ? '' : String(value));
      return;
    }
    if (v === null) return onChange(null);
    const c = clamp(v);
    if (final || c === v) onChange(c);
    if (final) setTxt(String(c));
  };
  const input = (
    <input
      className="inp num"
      style={{ width }}
      value={txt}
      placeholder={placeholder}
      disabled={disabled}
      inputMode="decimal"
      onFocus={() => (focused.current = true)}
      onBlur={(e) => {
        focused.current = false;
        commit(e.target.value, true);
      }}
      onChange={(e) => {
        setTxt(e.target.value);
        commit(e.target.value, false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const v = (parse(txt) ?? 0) + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1);
          const c = clamp(Math.round(v * 1000) / 1000);
          setTxt(String(c));
          onChange(c);
        }
      }}
    />
  );
  return unit ? (
    <div className="unit-wrap" style={{ width }}>
      {input}
      <span>{unit}</span>
    </div>
  ) : (
    input
  );
}

export function Switch({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button className={`switch ${on ? 'on' : ''}`} disabled={disabled} onClick={() => onChange(!on)} aria-pressed={on} style={disabled ? { opacity: 0.4 } : undefined} />;
}

export function Section({ title, children, defaultOpen = true, right }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="sec">
      <div className="sec-h" onClick={() => setOpen(!open)}>
        <span className="sec-t">
          <svg className={`chev${open ? ' open' : ''}`} width="10" height="10" viewBox="0 0 10 10"><path d="M3 2l3.5 3L3 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {title}
        </span>
        {right}
      </div>
      {open && <div className="sec-b">{children}</div>}
    </div>
  );
}

export function Field({ label, children, help, wide }: { label: ReactNode; children: ReactNode; help?: string; wide?: boolean }) {
  return (
    <div className={`field ${wide ? 'wide' : ''}`}>
      <label>{label}</label>
      {children}
      {help && <div className="help">{help}</div>}
    </div>
  );
}

export function Status({ s }: { s: string }) {
  const label: Record<string, string> = { publicado: 'publicado (web)', estimado: 'estimado', confirmado: 'confirmado', 'a-confirmar': 'a confirmar', 'sin-precio': 'sin precio', ok: 'OK', atencion: 'atención', excede: 'excede', 'sin-datos': 'sin datos', info: 'info' };
  return <span className={`st ${s}`}>{label[s] ?? s}</span>;
}

// --------------------------------------------------------------- toast
const useToast = create<{ msg: string | null; set: (m: string | null) => void }>((set) => ({ msg: null, set: (msg) => set({ msg }) }));
let tm: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  if (isDryRun()) return;
  useToast.getState().set(msg);
  clearTimeout(tm);
  tm = setTimeout(() => useToast.getState().set(null), 2600);
}
export function Toast() {
  const msg = useToast((s) => s.msg);
  return msg ? <div className="toast">{msg}</div> : null;
}

export function copyText(t: string, what = 'Copiado al portapapeles') {
  navigator.clipboard?.writeText(t).then(
    () => toast(what),
    () => toast('No se pudo copiar (permiso del navegador)'),
  );
}

export function pickFile(accept: string): Promise<string | null> {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.onchange = () => {
      const f = i.files?.[0];
      if (!f) return resolve(null);
      f.text().then(resolve, () => resolve(null));
    };
    i.click();
  });
}

export const fmtN = (v: number, d = 1) => v.toLocaleString('es-AR', { maximumFractionDigits: d });

// --------------------------------------------------------------- confirmación
// Diálogo propio (window.confirm no está disponible en todos los entornos).
const useAsk = create<{ msg: string | null; resolve: ((ok: boolean) => void) | null }>(() => ({ msg: null, resolve: null }));
export function ask(msg: string): Promise<boolean> {
  return new Promise((resolve) => {
    useAsk.getState().resolve?.(false);
    useAsk.setState({ msg, resolve });
  });
}
export function AskDialog() {
  const { msg, resolve } = useAsk();
  if (!msg) return null;
  const done = (ok: boolean) => {
    useAsk.setState({ msg: null, resolve: null });
    resolve?.(ok);
  };
  return (
    <div className="modal-bg" onClick={() => done(false)}>
      <div className="modal" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ marginBottom: 14, lineHeight: 1.5 }}>{msg}</div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={() => done(false)}>
            Cancelar
          </button>
          <button className="btn primary" autoFocus onClick={() => done(true)}>
            Aceptar
          </button>
        </div>
      </div>
    </div>
  );
}

// --------------------------------------------------------------- elegir entre varias opciones
type Choice = { id: string; label: string; primary?: boolean };
const useChoice = create<{ msg: string | null; choices: Choice[]; resolve: ((id: string | null) => void) | null }>(() => ({ msg: null, choices: [], resolve: null }));
/** Diálogo con varios botones; devuelve el id elegido (null = cerrado sin elegir). */
export function askChoice(msg: string, choices: Choice[]): Promise<string | null> {
  return new Promise((resolve) => {
    useChoice.getState().resolve?.(null);
    useChoice.setState({ msg, choices, resolve });
  });
}
export function ChoiceDialog() {
  const { msg, choices, resolve } = useChoice();
  if (!msg) return null;
  const done = (id: string | null) => {
    useChoice.setState({ msg: null, resolve: null });
    resolve?.(id);
  };
  return (
    <div className="modal-bg" onClick={() => done(null)} onKeyDown={(e) => e.key === 'Escape' && done(null)}>
      <div className="modal" style={{ width: 460 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ marginBottom: 14, lineHeight: 1.5 }}>{msg}</div>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
          {choices.map((c) => (
            <button key={c.id} className={`btn ${c.primary ? 'primary' : ''}`} autoFocus={c.primary} onClick={() => done(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// --------------------------------------------------------------- divisor arrastrable
/** Divisor entre paneles. `dir` = 'v' (vertical, mueve en X) o 'h' (horizontal, mueve en Y).
 *  onDrag recibe el desplazamiento acumulado en px desde el inicio del arrastre. */
export function Splitter({ dir, onStart, onDrag, onDouble, title }: { dir: 'v' | 'h'; onStart: () => void; onDrag: (delta: number) => void; onDouble?: () => void; title?: string }) {
  const start = useRef<number | null>(null);
  return (
    <div
      className={`splitter ${dir}`}
      title={title ?? 'Arrastrar para redimensionar · doble clic: ocultar/mostrar'}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        start.current = dir === 'v' ? e.clientX : e.clientY;
        document.body.classList.add(dir === 'v' ? 'resizing-v' : 'resizing-h');
        onStart();
      }}
      onPointerMove={(e) => {
        if (start.current === null) return;
        onDrag((dir === 'v' ? e.clientX : e.clientY) - start.current);
      }}
      onPointerUp={() => {
        start.current = null;
        document.body.classList.remove('resizing-v', 'resizing-h');
      }}
      onDoubleClick={onDouble}
    />
  );
}

// --------------------------------------------------------------- pedir un texto
const usePrompt = create<{ msg: string | null; value: string; resolve: ((v: string | null) => void) | null }>(() => ({ msg: null, value: '', resolve: null }));
/** hay un cuadro de nombre abierto (Ctrl+S no abre otro encima) */
export const promptOpen = () => !!usePrompt.getState().msg;
export function askText(msg: string, initial = ''): Promise<string | null> {
  return new Promise((resolve) => {
    usePrompt.getState().resolve?.(null);
    usePrompt.setState({ msg, value: initial, resolve });
  });
}
export function PromptDialog() {
  const { msg, value, resolve } = usePrompt();
  const inp = useRef<HTMLInputElement>(null);
  const done = (v: string | null) => {
    usePrompt.setState({ msg: null, resolve: null });
    resolve?.(v);
  };
  // cada vez que se abre (o se vuelve a pedir): el cursor en el nombre, todo marcado
  useEffect(() => {
    if (!msg) return;
    const t = requestAnimationFrame(() => (inp.current?.focus(), inp.current?.select()));
    return () => cancelAnimationFrame(t);
  }, [msg, resolve]);
  // Esc cierra aunque el foco se haya ido a otro lado
  useEffect(() => {
    if (!msg) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      e.preventDefault();
      const st = usePrompt.getState();
      usePrompt.setState({ msg: null, resolve: null });
      st.resolve?.(null);
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [msg]);
  if (!msg) return null;
  return (
    // clic afuera no cierra (no se pierde lo escrito) y devuelve el cursor al nombre: Cancelar o Esc para salir
    <div className="modal-bg" onMouseDown={(e) => (e.preventDefault(), inp.current?.focus())}>
      <form
        className="modal"
        style={{ width: 440 }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) done(value.trim());
        }}
      >
        <div style={{ marginBottom: 10 }}>{msg}</div>
        <input ref={inp} className="inp" autoFocus value={value} onChange={(e) => usePrompt.setState({ value: e.target.value })} />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => done(null)}>
            Cancelar
          </button>
          <button type="submit" className="btn primary" disabled={!value.trim()}>
            Guardar
          </button>
        </div>
      </form>
    </div>
  );
}

// --------------------------------------------------------------- selector de color
export const BASE_COLORS: { c: string; n: string }[] = [
  { c: '#1c1d20', n: 'Negro' },
  { c: '#3a3d42', n: 'Gris grafito' },
  { c: '#8e9298', n: 'Gris' },
  { c: '#c9cdd2', n: 'Aluminio' },
  { c: '#eceae6', n: 'Blanco' },
  { c: '#b3261e', n: 'Rojo' },
  { c: '#e8a317', n: 'Amarillo' },
  { c: '#2f6b3a', n: 'Verde' },
  { c: '#1f4e8c', n: 'Azul' },
  { c: '#c49a6c', n: 'Roble' },
  { c: '#6b4a32', n: 'Nogal' },
];

let unhoverTimer: ReturnType<typeof setTimeout> | null = null;

/** Cuadraditos de colores base + recientes + selector libre. */
export function ColorField({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const recent = useRecent();
  const pick = (c: string) => {
    unhover(true);
    onChange(c);
    pushRecent(c);
  };
  // vista previa en el 3D al pasar el mouse por una muestra (sin aplicarla)
  const hover = (c: string) => {
    if (unhoverTimer) clearTimeout(unhoverTimer);
    unhoverTimer = null;
    const st = useAppStore.getState();
    const p = dryRunProject(() => onChange(c));
    st.setPickOpen(true);
    st.setPreview(p && p !== st.current() ? () => p : null);
  };
  // al pasar de una muestra a la siguiente no se vuelve a pintar la selección en el medio
  const unhover = (now?: boolean) => {
    if (unhoverTimer) clearTimeout(unhoverTimer);
    const clear = () => {
      unhoverTimer = null;
      const st = useAppStore.getState();
      st.setPreview(null);
      st.setPickOpen(false);
    };
    if (now) clear();
    else unhoverTimer = setTimeout(clear, 180);
  };
  const sw = (c: string, title: string) => (
    <button
      key={title + c}
      type="button"
      title={title}
      onMouseEnter={() => hover(c)}
      onMouseLeave={() => unhover()}
      onClick={() => pick(c)}
      style={{ width: 18, height: 18, borderRadius: 4, background: c, border: c.toLowerCase() === (value || '').toLowerCase() ? '2px solid #ffb02e' : '1px solid #4a5366', padding: 0, cursor: 'pointer' }}
    />
  );
  return (
    <div style={{ display: 'grid', gap: 4, justifyItems: 'end' }}>
      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 170 }}>{BASE_COLORS.map((b) => sw(b.c, b.n))}</div>
      {recent.length > 0 && (
        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', maxWidth: 170 }}>
          <span className="small muted" style={{ fontSize: 10 }}>recientes</span>
          {recent.slice(0, 7).map((c) => sw(c, `Reciente ${c}`))}
        </div>
      )}
      <input type="color" className="inp" style={{ width: 60, height: 22, padding: 1 }} value={value || '#000000'} onChange={(e) => onChange(e.target.value)} onBlur={(e) => pushRecent(e.target.value)} title="Elegir cualquier color" />
    </div>
  );
}

export interface PickOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

/**
 * Desplegable con vista previa: al pasar el mouse (o moverse con las flechas)
 * por una opción, onPreview la muestra sin aplicarla; sólo el clic (o Enter)
 * la aplica. Al cerrar sin elegir, vuelve todo como estaba.
 */
export function PreviewSelect({ value, options, onChange, onPreview, title }: { value: string; options: PickOption[]; onChange: (v: string) => void; onPreview?: (v: string | null) => void; title?: string }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxH: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // valor real al abrir la lista (mientras se previsualiza, `value` puede venir del modelo de vista previa)
  const openVal = useRef(value);
  const cur = options.find((o) => o.value === value);
  const close = () => {
    setOpen(false);
    setHi(-1);
    onPreview?.(null);
  };
  const choose = (o: PickOption) => {
    if (o.disabled) return;
    onPreview?.(null);
    setOpen(false);
    setHi(-1);
    if (o.value !== openVal.current) onChange(o.value);
  };
  const show = (i: number) => {
    setHi(i);
    const o = options[i];
    if (o && !o.disabled) onPreview?.(o.value === openVal.current ? null : o.value);
  };
  const openList = () => {
    const r = btn.current!.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const up = below < 220 && above > below;
    setPos({ left: r.left, top: up ? r.top - 2 : r.bottom + 2, width: Math.max(r.width, 180), maxH: Math.min(360, up ? above : below), up });
    openVal.current = value;
    setHi(options.findIndex((o) => o.value === value));
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (btn.current?.contains(e.target as Node) || list.current?.contains(e.target as Node)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const d = e.key === 'ArrowDown' ? 1 : -1;
        let i = hi;
        for (let k = 0; k < options.length; k++) {
          i = (i + d + options.length) % options.length;
          if (!options[i].disabled) break;
        }
        show(i);
        list.current?.children[i]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (options[hi]) choose(options[hi]);
      }
    };
    const onScroll = (e: Event) => {
      // sólo si el botón se movió de lugar (la lista quedaría desfasada); la vista
      // previa puede provocar desplazamientos en otros paneles que no importan
      if (list.current?.contains(e.target as Node) || !btn.current || !pos) return;
      const r = btn.current.getBoundingClientRect();
      if (Math.abs((pos.up ? r.top - 2 : r.bottom + 2) - pos.top) > 3 || Math.abs(r.left - pos.left) > 3) close();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hi, options, value, pos]);
  useEffect(() => {
    if (!onPreview) return;
    useAppStore.getState().setPickOpen(open);
    return () => useAppStore.getState().setPickOpen(false);
  }, [open, onPreview ? 1 : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // si el componente desaparece con la vista previa puesta, se limpia
  useEffect(() => () => onPreview?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <button ref={btn} type="button" className="inp pick-btn" title={title} onClick={() => (open ? close() : openList())}>
        <span className="pick-cur">{cur?.label ?? value}</span>
        <span className="pick-arrow">▾</span>
      </button>
      {open && pos && (
        <div
          ref={list}
          className="pick-list"
          style={{ left: pos.left, width: pos.width, maxHeight: pos.maxH, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
          onMouseLeave={() => {
            setHi(-1);
            onPreview?.(null);
          }}
        >
          {options.map((o, i) => (
            <div
              key={o.value}
              className={`pick-opt ${o.value === value ? 'cur' : ''} ${i === hi ? 'hi' : ''} ${o.disabled ? 'dis' : ''}`}
              onMouseEnter={() => show(i)}
              onClick={() => choose(o)}
            >
              {o.label}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

const textOf = (n: ReactNode): string => (Array.isArray(n) ? n.map(textOf).join('') : n == null || typeof n === 'boolean' ? '' : isValidElement(n) ? textOf((n.props as { children?: ReactNode }).children) : String(n));

/**
 * Reemplazo de <select> (mismas <option> y el mismo onChange) con vista previa en
 * el 3D al pasar el mouse por cada opción: ensaya el cambio sin aplicarlo.
 */
export function ActSelect({ value, onChange, children }: { value: string | number; onChange: (e: { target: { value: string } }) => void; children: ReactNode; className?: string }) {
  const opts = Children.toArray(children)
    .filter((c): c is ReactElement<{ value: string | number; children?: ReactNode; disabled?: boolean }> => isValidElement(c))
    .map((el) => ({ value: String(el.props.value), label: textOf(el.props.children), disabled: !!el.props.disabled }));
  const run = (v: string) => onChange({ target: { value: v } });
  return (
    <PreviewSelect
      value={String(value)}
      options={opts}
      onChange={run}
      onPreview={(v) => {
        const st = useAppStore.getState();
        if (v === null) return st.setPreview(null);
        const p = dryRunProject(() => run(v));
        st.setPreview(p && p !== st.current() ? () => p : null);
      }}
    />
  );
}
