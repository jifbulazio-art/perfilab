import { expect, it } from 'vitest';
import type { ExtraPanel } from '../../domain/types';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { movePanelPatch, ownGeometryPatch } from '../panelEdit';

const cat = createDefaultCatalog();

function setup(mount: 'calada' | 'apoyada') {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, lower: { ...(p.params.lower as object), front: true, rear: true, sides: true } };
  p.extraPanels = [{ id: 'b', a: 'larguero-inf-F', thickness: 18, overhang: 0, mount, side: 1 }];
  return p;
}
const get = (p: ReturnType<typeof setup>) => buildModel(p, cat).assembly.panels.find((x) => x.key === 'tabla-extra-b')!;

for (const mount of ['calada', 'apoyada'] as const)
  it(`tabla ${mount} limitada por perfiles → medidas propias sin cambiar nada, y se mueve`, () => {
    const p = setup(mount);
    const before = get(p);
    expect(before).toBeTruthy();
    const patch = ownGeometryPatch(p.extraPanels![0], [before])!;
    expect(patch).toBeTruthy();
    p.extraPanels = [{ ...p.extraPanels![0], ...patch }];
    const same = get(p);
    for (let i = 0; i < 3; i++) {
      expect(same.min[i]).toBeCloseTo(before.min[i], 1);
      expect(same.size[i]).toBeCloseTo(before.size[i], 1);
    }
    if (mount === 'calada') {
      expect(same.inset?.strips.length).toBe(before.inset?.strips.length);
      for (const [k, s] of (same.inset?.strips ?? []).entries()) {
        const o = before.inset!.strips.find((x) => Math.abs(x.min[0] - s.min[0]) < 0.2 && Math.abs(x.min[1] - s.min[1]) < 0.2)!;
        expect(o, `lengüeta ${k}`).toBeTruthy();
        for (let i = 0; i < 3; i++) expect(s.size[i]).toBeCloseTo(o.size[i], 1);
        expect(s.min[2]).toBeCloseTo(o.min[2], 1);
      }
    }
    for (const k of [0, 1, 2] as const) {
      const d0: ExtraPanel = p.extraPanels![0];
      p.extraPanels = [{ ...d0, ...movePanelPatch(d0, k, 50, same.min[2]) }];
      const moved = get(p);
      p.extraPanels = [d0];
      expect(moved.min[k]).toBeCloseTo(same.min[k] + 50, 1);
    }
  });
