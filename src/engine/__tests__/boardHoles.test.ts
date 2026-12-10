import { expect, it } from 'vitest';
import { shapedBoardGeometry, splitNotches } from '../../viewer/boardShape';
it('cruceta interior: un agujero, canto redondeado también adentro', () => {
  const circ: [number, number][] = Array.from({ length: 96 }, (_, i) => [300 * Math.cos((i / 96) * Math.PI * 2), 300 * Math.sin((i / 96) * Math.PI * 2)]);
  const notches = [{ c: [0, 0] as [number, number], s: [400, 40] as [number, number] }, { c: [0, 0] as [number, number], s: [40, 400] as [number, number] }, { c: [290, 0] as [number, number], s: [40, 40] as [number, number] }];
  const { holes, rest } = splitNotches(circ, notches, 4);
  expect(holes.length).toBe(1);
  expect(holes[0].length).toBe(12);
  expect(rest.length).toBe(1);
  const g = shapedBoardGeometry(circ, 18, { type: 'redondeado', size: 3 }, { type: 'redondeado', size: 3 }, true, holes);
  const p = g.getAttribute('position');
  // hay vértices del canto del agujero con normal hacia el hueco y caras con agujero
  let inner = 0;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > 19.9 && Math.abs(p.getX(i)) < 23.1 && Math.abs(p.getY(i)) > 199.9 && Math.abs(p.getY(i)) < 203.1) inner++;
  expect(inner).toBeGreaterThan(0);
  // ningún triángulo de la cara de arriba cae dentro del hueco
  const idx = g.groups.find((x) => x.materialIndex === 0)!;
  for (let t = idx.start; t < idx.start + idx.count; t += 3) {
    const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, cy = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3;
    expect(Math.abs(cx) < 19 && Math.abs(cy) < 190).toBe(false);
  }
});

it('recortes: llevan sólo el redondeo chico general, no el chaflán decorativo del borde', async () => {
  const { shapedNotchedGeometry } = await import('../../viewer/boardShape');
  const circ: [number, number][] = Array.from({ length: 96 }, (_, i) => [300 * Math.cos((i / 96) * Math.PI * 2), 300 * Math.sin((i / 96) * Math.PI * 2)]);
  // una ranura que cruza todo el círculo (llega al borde) y una interior
  const notches = [{ c: [0, 0] as [number, number], s: [700, 40] as [number, number] }, { c: [100, 120] as [number, number], s: [40, 120] as [number, number] }];
  const T = 25;
  const g = shapedNotchedGeometry(circ, notches, T, { type: 'redondeado', size: 3 }, { type: 'chaflan', size: 12 }, true, { type: 'redondeado', size: 2 });
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  let rMin = Infinity;
  let wallGap = 0;
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getZ(i) + T / 2) > 1e-3 || n.getZ(i) > -0.99) continue; // cara de abajo
    const x = p.getX(i), y = p.getY(i);
    rMin = Math.min(rMin, Math.hypot(x, y) > 200 ? Math.hypot(x, y) : Infinity);
    // borde de la ranura que cruza: |y| = 20 → abajo queda a 20 + 2 (redondeo chico), no 20 + 12
    if (Math.abs(y) < 40) wallGap = Math.max(wallGap, 40 - Math.abs(y));
  }
  // afuera, el chaflán de 12 sí está (la cara de abajo no llega al borde)
  let rMax = 0;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) + T / 2) < 1e-3 && n.getZ(i) < -0.99) rMax = Math.max(rMax, Math.hypot(p.getX(i), p.getY(i)));
  expect(rMax).toBeLessThan(289);
  expect(rMax).toBeGreaterThan(286);
  expect(wallGap).toBeCloseTo(18, 0); // 40 − (20 + 2): el borde de la ranura abajo se mete 2, no 12
  expect(rMin).toBeGreaterThan(0);
});

it('borde de los agujeros lijado: la tapa de arriba empieza 0.8 mm afuera del agujero', async () => {
  const { holedBoardGeometry, HOLE_FILLET } = await import('../../viewer/csg');
  const g = holedBoardGeometry([[-100, -100], [100, -100], [100, 100], [-100, 100]], 25, [{ c: [0, 0], r: 4.5, cb: { r: 7, depth: 8.5 } }]);
  const pos = g.getAttribute('position');
  let minTop = Infinity;
  let fil = 0;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    if (Math.abs(pos.getZ(i) - 12.5) < 1e-4) minTop = Math.min(minTop, r);
    if (pos.getZ(i) > 12.5 - HOLE_FILLET + 0.01 && pos.getZ(i) < 12.5 - 0.01) fil++;
  }
  expect(minTop).toBeCloseTo(7 + HOLE_FILLET, 1);
  expect(fil).toBeGreaterThan(0);
});
