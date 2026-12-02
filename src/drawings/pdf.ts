import { jsPDF } from 'jspdf';
import 'svg2pdf.js';
import type { Sheet } from './ir';
import { PAPER } from './ir';
import { sheetToSvg, type SheetMeta } from './svg';

/** Genera un PDF A3 apaisado con todas las hojas (vectorial). */
export async function sheetsToPdf(sheets: Sheet[], meta: Omit<SheetMeta, 'index' | 'total'>): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  const holder = document.createElement('div');
  holder.style.position = 'fixed';
  holder.style.left = '-10000px';
  document.body.appendChild(holder);
  try {
    for (let i = 0; i < sheets.length; i++) {
      if (i > 0) doc.addPage('a3', 'landscape');
      holder.innerHTML = sheetToSvg(sheets[i], { ...meta, index: i + 1, total: sheets.length });
      const svg = holder.querySelector('svg')!;
      await doc.svg(svg, { x: 0, y: 0, width: PAPER.w, height: PAPER.h });
    }
  } finally {
    holder.remove();
  }
  return doc.output('blob');
}
