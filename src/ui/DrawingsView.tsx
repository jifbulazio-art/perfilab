import { useMemo, useState } from 'react';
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

export default function DrawingsView({ model }: { model: Model }) {
  const project = useProject();
  const sheets = useSheets(model);
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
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
          <div className="row" style={{ marginTop: 8 }}>
            <span className="small muted">Zoom</span>
            <input type="range" min={0.6} max={3} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          </div>
        </div>
      </div>
      <div className="sheet-view">
        <div className="paper" style={{ width: `${Math.round(1100 * zoom)}px` }} dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
    </div>
  );
}
