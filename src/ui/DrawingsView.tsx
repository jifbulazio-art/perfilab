import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Model } from '../engine/model';
import { buildSheets } from '../drawings/sheets';
import { sheetToSvg } from '../drawings/svg';
import { sheetsToDxf } from '../drawings/dxf';
import { useStore } from '../state/store';
import { useProject } from '../state/useModel';
import { download } from '../export/exportRoot';
import { toast } from './widgets';

export function useSheets(model: Model) {
  const catalog = useStore((s) => s.catalog);
  const project = useProject();
  return useMemo(() => buildSheets(model, catalog, project), [model, catalog, project]);
}

export async function exportPdf(model: Model, sheets: ReturnType<typeof buildSheets>, name: string) {
  toast('Generando PDF…');
  const { sheetsToPdf } = await import('../drawings/pdf');
  const blob = await sheetsToPdf(sheets, { project: name, date: new Date().toLocaleDateString('es-AR') });
  download(`${name} - planos.pdf`, blob, 'application/pdf');
  void model;
}

const PAPER_RATIO = 297 / 420;

/** Visor de hojas con zoom hacia el cursor (rueda) y desplazamiento arrastrando. */
function SheetCanvas({ svg, sheetKey }: { svg: string; sheetKey: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ w: 1000, x: 20, y: 20 }); // ancho del papel en px y posición
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  const fit = useCallback(() => {
    const el = host.current;
    if (!el) return;
    const pad = 24;
    const w = Math.min(el.clientWidth - 2 * pad, (el.clientHeight - 2 * pad) / PAPER_RATIO);
    setView({ w, x: (el.clientWidth - w) / 2, y: (el.clientHeight - w * PAPER_RATIO) / 2 });
  }, []);
  useEffect(() => fit(), [fit, sheetKey]);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setView((v) => {
      const w = Math.min(Math.max(v.w * factor, 200), 30000);
      const k = w / v.w;
      return { w, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  }, []);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(Math.exp(-delta * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const center = () => {
    const el = host.current!;
    return [el.clientWidth / 2, el.clientHeight / 2] as const;
  };
  const pct = Math.round((view.w / 1000) * 100);
  return (
    <div
      ref={host}
      className="sheet-view"
      style={{ cursor: drag.current ? 'grabbing' : 'grab' }}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.button !== 1) return;
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        setView((v) => ({ ...v, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={fit}
    >
      <div className="paper" style={{ position: 'absolute', left: view.x, top: view.y, width: view.w }} dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="sheet-zoom" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        <button className="btn sm" onClick={() => zoomAt(1 / 1.25, ...center())} title="Alejar">−</button>
        <span className="mono small" style={{ minWidth: 46, textAlign: 'center' }}>{pct} %</span>
        <button className="btn sm" onClick={() => zoomAt(1.25, ...center())} title="Acercar">+</button>
        <button className="btn sm" onClick={fit} title="Ajustar la hoja a la ventana (doble clic)">Ajustar</button>
      </div>
      <div className="sheet-hint small">Rueda: zoom hacia el cursor · Arrastrar: mover · Doble clic: ajustar</div>
    </div>
  );
}

export default function DrawingsView({ model }: { model: Model }) {
  const project = useProject();
  const sheets = useSheets(model);
  const [idx, setIdx] = useState(0);
  const i = Math.min(idx, Math.max(0, sheets.length - 1));
  const meta = { project: project.name, date: new Date().toLocaleDateString('es-AR') };
  const svg = sheets[i] ? sheetToSvg(sheets[i], { ...meta, index: i + 1, total: sheets.length }) : '';
  if (!sheets.length) return <div className="empty">No hay geometría para dibujar.</div>;
  return (
    <div className="drawings">
      <div className="sheet-list">
        <div className="muted small" style={{ marginBottom: 6 }}>
          HOJAS (A3) — generadas del modelo
        </div>
        {sheets.map((s, k) => (
          <button key={s.id} className={k === i ? 'on' : ''} onClick={() => setIdx(k)}>
            <div>
              {k + 1}. {s.title}
            </div>
            <div className="small muted">{s.subtitle}</div>
          </button>
        ))}
        <div style={{ marginTop: 10, display: 'grid', gap: 4 }}>
          <button className="btn primary" onClick={() => exportPdf(model, sheets, project.name).catch((e) => toast('Error PDF: ' + e.message))}>
            Descargar PDF (todas)
          </button>
          <button className="btn" onClick={() => download(`${project.name} - ${sheets[i].id}.svg`, svg, 'image/svg+xml')}>
            Descargar SVG (hoja actual)
          </button>
          <button className="btn" onClick={() => download(`${project.name} - planos.dxf`, sheetsToDxf(sheets), 'application/dxf')}>
            Descargar DXF 1:1 (todas)
          </button>
          <div className="small muted" style={{ marginTop: 4 }}>
            DXF en escala real (mm), capas: contorno, ranuras, ocultas, ejes, cotas, mecanizados, textos.
          </div>
        </div>
      </div>
      <SheetCanvas svg={svg} sheetKey={sheets[i].id} />
    </div>
  );
}
