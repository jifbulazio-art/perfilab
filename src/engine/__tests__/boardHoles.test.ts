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
