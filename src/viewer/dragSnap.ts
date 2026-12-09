// Imán y paso al arrastrar (estirar perfiles y tablas, mover piezas).
//  - normal: imán suave (hay que acercarse a ~4 px en pantalla) y paso de 5 mm
//  - Shift apretado mientras se arrastra: sin imán, de a 1 mm
import type * as THREE from 'three';

/** Tolerancia del imán en mm: ~4 px en pantalla a esa distancia de la cámara. */
export function snapTol(camera: THREE.Camera, dist: number): number {
  const fov = (camera as THREE.PerspectiveCamera).fov ?? 40;
  const h = typeof window !== 'undefined' ? Math.max(400, window.innerHeight) : 900;
  const mmPerPx = (2 * dist * Math.tan(((fov * Math.PI) / 180) / 2)) / h;
  return Math.max(1.5, Math.min(12, 4 * mmPerPx));
}

/** ¿Arrastre libre? (Shift) */
export const freeDrag = (ev: { shiftKey: boolean }) => ev.shiftKey;

/** Redondeo del paso: 1 mm libre, 5 mm normal. */
export const stepRound = (v: number, free: boolean) => (free ? Math.round(v) : Math.round(v / 5) * 5);

export const FREE_HINT = 'Shift: libre de a 1 mm';
