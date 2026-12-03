import type { ProfileModel } from '../domain/types';

// ============================================================================
// Generador paramétrico de la sección transversal de un perfil ranurado.
// Es la única fuente geométrica de la sección: la usan el visor 3D (extrusión)
// y los planos (cortes / vistas de extremo).
// Sistema local: X = ancho, Y = alto, origen en el centro de la sección.
// ============================================================================

export type P2 = [number, number];

export interface SectionGeometry {
  outer: P2[]; // contorno exterior (antihorario), incluye ranuras en T
  bores: { c: P2; r: number; kind: 'central' | 'esquina'; visualOnly: boolean }[];
  width: number;
  height: number;
}

const cache = new Map<string, SectionGeometry>();

export function sectionKey(p: ProfileModel): string {
  return JSON.stringify([p.cornerRadius, p.width, p.height, p.module, p.slot, p.axial.centerBore, p.axial.cornerBores, p.axial.diameter]);
}

export function buildSection(p: ProfileModel): SectionGeometry {
  const k = sectionKey(p);
  const hit = cache.get(k);
  if (hit) return hit;

  const W = p.width;
  const H = p.height;
  const m = p.module;
  const o = Math.min(p.slot.opening, m * 0.6);
  const n = Math.min(p.slot.neckDepth, m * 0.3);
  const wi = Math.min(p.slot.innerWidth, m * 0.8);
  const d = Math.min(Math.max(p.slot.innerDepth, n + 1), m * 0.45);
  // empalme de las 4 esquinas exteriores (dato del fabricante; 4040 Aluar: R3)
  const r = Math.max(0, Math.min(p.cornerRadius ?? (p.series === '40' ? 3 : 1.5), (m - o) / 2 - 0.5));

  const outer: P2[] = [];
  const faces: { start: P2; t: P2; nrm: P2; length: number }[] = [
    { start: [-W / 2, -H / 2], t: [1, 0], nrm: [0, 1], length: W },
    { start: [W / 2, -H / 2], t: [0, 1], nrm: [-1, 0], length: H },
    { start: [W / 2, H / 2], t: [-1, 0], nrm: [0, -1], length: W },
    { start: [-W / 2, H / 2], t: [0, -1], nrm: [1, 0], length: H },
  ];

  for (const f of faces) {
    const at = (s: number, depth: number): P2 => [f.start[0] + f.t[0] * s + f.nrm[0] * depth, f.start[1] + f.t[1] * s + f.nrm[1] * depth];
    if (r <= 0.01) outer.push(at(0, 0));
    const cells = Math.max(1, Math.round(f.length / m));
    for (let i = 0; i < cells; i++) {
      const c = m / 2 + i * m;
      const mid = n + (d - n) * 0.45;
      outer.push(at(c - o / 2, 0), at(c - o / 2, n), at(c - wi / 2, n), at(c - wi / 2, mid), at(c - o * 0.6, d), at(c + o * 0.6, d), at(c + wi / 2, mid), at(c + wi / 2, n), at(c + o / 2, n), at(c + o / 2, 0));
    }
    if (r > 0.01) {
      // arco de la esquina final de esta cara hacia la siguiente
      outer.push(at(f.length - r, 0));
      const C: P2 = [f.start[0] + f.t[0] * (f.length - r) + f.nrm[0] * r, f.start[1] + f.t[1] * (f.length - r) + f.nrm[1] * r];
      for (let k = 1; k <= 14; k++) {
        const ph = (k / 14) * (Math.PI / 2);
        outer.push([C[0] + r * (-Math.cos(ph) * f.nrm[0] + Math.sin(ph) * f.t[0]), C[1] + r * (-Math.cos(ph) * f.nrm[1] + Math.sin(ph) * f.t[1])]);
      }
    }
  }

  const bores: SectionGeometry['bores'] = [];
  const nx = Math.max(1, Math.round(W / m));
  const ny = Math.max(1, Math.round(H / m));
  const realR = p.axial.diameter ? p.axial.diameter / 2 : null;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const cx = -W / 2 + m / 2 + i * m;
      const cy = -H / 2 + m / 2 + j * m;
      if (p.axial.centerBore) bores.push({ c: [cx, cy], r: realR ?? m * 0.085, kind: 'central', visualOnly: realR === null });
      if (p.axial.cornerBores) {
        const off = (m / 2 + wi / 2) / 2;
        const r = Math.max(0.6, Math.min(2.5, (m / 2 - wi / 2) / 2 - 0.8));
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) bores.push({ c: [cx + sx * off, cy + sy * off], r, kind: 'esquina', visualOnly: true });
      }
    }
  }

  const g = { outer, bores, width: W, height: H };
  cache.set(k, g);
  return g;
}

export function sectionToSvgPath(g: SectionGeometry, tx: (p: P2) => P2): string {
  const parts = ['M' + g.outer.map((q) => tx(q).map((v) => v.toFixed(3)).join(',')).join(' L') + ' Z'];
  return parts.join(' ');
}
