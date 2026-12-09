import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Model } from '../engine/model';
import { useStore } from '../state/store';
import { cadBlock, dragGuard } from './CadControls';

/** ¿El segmento a-b (pantalla) toca el rectángulo? */
function segHitsRect(a: [number, number], b: [number, number], r: { x0: number; y0: number; x1: number; y1: number }) {
  // recorte de Liang–Barsky
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const [p, q] of [
    [-dx, a[0] - r.x0],
    [dx, r.x1 - a[0]],
    [-dy, a[1] - r.y0],
    [dy, r.y1 - a[1]],
  ]) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/**
 * Shift + arrastrar con el botón izquierdo (herramienta Seleccionar): recuadro
 * de selección. Suma a la selección todo perfil visible que el recuadro toque.
 */
export default function BoxSelect({ model }: { model: Model }) {
  const { camera, gl } = useThree();
  // para pruebas automáticas (sólo en desarrollo)
  if (import.meta.env.DEV) (window as unknown as { __cam: unknown }).__cam = { camera, el: gl.domElement };
  useEffect(() => {
    const el = gl.domElement;
    const host = el.parentElement ?? el;
    let start: { x: number; y: number } | null = null;
    let box: HTMLDivElement | null = null;
    let active = false;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !e.shiftKey || useStore.getState().tool !== 'seleccionar' || cadBlock.active) return;
      start = { x: e.clientX, y: e.clientY };
      active = false;
    };
    const onMove = (e: PointerEvent) => {
      if (!start) return;
      if (!active) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
        active = true;
        box = document.createElement('div');
        box.className = 'box-select';
        host.appendChild(box);
      }
      const hr = host.getBoundingClientRect();
      const x0 = Math.min(start.x, e.clientX) - hr.left;
      const y0 = Math.min(start.y, e.clientY) - hr.top;
      Object.assign(box!.style, { left: `${x0}px`, top: `${y0}px`, width: `${Math.abs(e.clientX - start.x)}px`, height: `${Math.abs(e.clientY - start.y)}px` });
    };
    const onUp = (e: PointerEvent) => {
      if (!start) return;
      const s = start;
      start = null;
      box?.remove();
      box = null;
      if (!active) return;
      active = false;
      dragGuard.until = performance.now() + 200;
      const r = el.getBoundingClientRect();
      const rect = { x0: Math.min(s.x, e.clientX), y0: Math.min(s.y, e.clientY), x1: Math.max(s.x, e.clientX), y1: Math.max(s.y, e.clientY) };
      const hidden = new Set(useStore.getState().flags.hidden);
      const v = new THREE.Vector3();
      const scr = (p: [number, number, number]): [number, number] | null => {
        v.set(p[0], p[2], -p[1]).project(camera);
        if (v.z > 1 || v.z < -1) return null;
        return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
      };
      const keys: string[] = [];
      for (const m of model.assembly.members) {
        if (hidden.has(m.key)) continue;
        const i = m.axis === 'x' ? 0 : m.axis === 'y' ? 1 : 2;
        const N = 24;
        let prev: [number, number] | null = null;
        let hit = false;
        for (let k = 0; k <= N && !hit; k++) {
          const p = [...m.start] as [number, number, number];
          p[i] += (m.length * k) / N;
          const q = scr(p);
          if (q && prev && segHitsRect(prev, q, rect)) hit = true;
          if (q && !prev && q[0] >= rect.x0 && q[0] <= rect.x1 && q[1] >= rect.y0 && q[1] <= rect.y1) hit = true;
          prev = q;
        }
        if (hit) keys.push(m.key);
      }
      // tablas: entra si el recuadro toca cualquier parte (una arista o una cara de su caja)
      const inRect = (q: [number, number]) => q[0] >= rect.x0 && q[0] <= rect.x1 && q[1] >= rect.y0 && q[1] <= rect.y1;
      const inQuad = (pt: [number, number], Q: [number, number][]) => {
        let c = false;
        for (let a = 0, b = Q.length - 1; a < Q.length; b = a++) if (Q[a][1] > pt[1] !== Q[b][1] > pt[1] && pt[0] < ((Q[b][0] - Q[a][0]) * (pt[1] - Q[a][1])) / (Q[b][1] - Q[a][1]) + Q[a][0]) c = !c;
        return c;
      };
      if (useStore.getState().flags.showTop)
        for (const pn of model.assembly.panels) {
          if (hidden.has(pn.key)) continue;
          const [x0, y0, z0] = pn.min;
          const [x1, y1, z1] = [x0 + pn.size[0], y0 + pn.size[1], z0 + pn.size[2]];
          const C = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map((p) => scr(p as [number, number, number]));
          if (C.some((q) => !q)) continue;
          const P = C as [number, number][];
          const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
          const mid: [number, number] = [(rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2];
          const faces = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
          if (P.some(inRect) || E.some(([a, b]) => segHitsRect(P[a], P[b], rect)) || faces.some((f) => inQuad(mid, f.map((i) => P[i])))) keys.push(pn.key);
        }
      const st = useStore.getState();
      if (keys.length) st.addMulti(keys);
      st.setAddHint(keys.length ? `${keys.length} pieza(s) sumadas a la selección · Shift + arrastrar suma más · Esc limpia` : 'El recuadro no tocó ninguna pieza');
      setTimeout(() => useStore.getState().setAddHint(null), 1800);
    };
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      box?.remove();
    };
  }, [camera, gl, model]);
  return null;
}
