import { describe, expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { buildAssembly } from '../assembly';
import { findScrewCandidate } from '../freeScrews';

const cat = createDefaultCatalog();

describe('tornillos libres', () => {
  it('desde arriba del larguero sobre la pata: enrosca en la pata y hace los agujeros', () => {
    const p = newProjectFromTypology('escritorio');
    p.freeScrews = [{ id: 's1', a: 'larguero-sup-F', dir: 'z', sign: 1, pos: 20, offset: 0 }];
    const m = buildModel(p, cat);
    const s = m.assembly.screws.find((x) => x.jointKey === 'libre:s1')!;
    expect(s).toBeTruthy();
    expect(s.hidden).toBe(true);
    const rail = m.assembly.members.find((x) => x.key === 'larguero-sup-F')!;
    expect(rail.machining.some((h) => h.jointId === 'T1' && h.kind === 'perforacion-pasante')).toBe(true);
    const leg = m.assembly.members.find((x) => x.key === 'pata-F1')!;
    expect(leg.machining.some((h) => h.jointId === 'T1' && h.kind === 'roscado-extremo')).toBe(true);
    expect(m.warnings.some((w) => w.code === 'tornillo-fuera-de-orificio')).toBe(false);
  });
  it('sin pieza detrás: avisa y suma una tuerca', () => {
    const p = newProjectFromTypology('escritorio');
    p.freeScrews = [{ id: 's2', a: 'larguero-sup-F', dir: 'z', sign: 1, pos: 300, offset: 0 }];
    const m = buildModel(p, cat);
    expect(m.warnings.some((w) => w.code === 'tornillo-sin-destino')).toBe(true);
  });
  it('quitar el tornillo quita sus agujeros', () => {
    const p = newProjectFromTypology('escritorio');
    p.freeScrews = [];
    const m = buildModel(p, cat);
    const rail = m.assembly.members.find((x) => x.key === 'larguero-sup-F')!;
    expect(rail.machining.some((h) => h.jointId.startsWith('T'))).toBe(false);
  });
  it('imán: cerca del orificio central de la pata se engancha en él', () => {
    const asm = buildAssembly(newProjectFromTypology('escritorio'), cat);
    const c = findScrewCandidate('larguero-sup-F', [23, 22, 715], [0, 0, 1], asm.members, cat);
    expect('error' in c).toBe(false);
    if ('error' in c) return;
    expect(c.snapped).toBe('orificio');
    expect(c.def.pos).toBeCloseTo(20, 6);
    expect(c.def.offset).toBeCloseTo(0, 6);
  });
});

it('imán: no se engancha a orificios que quedan fuera de la pieza apuntada', () => {
  const asm = buildAssembly(newProjectFromTypology('escritorio'), cat);
  // travesaño extremo derecho (no apoya sobre la pata): no debe ofrecer el orificio de la pata
  const c = findScrewCandidate('travesano-sup-3', [1480, 45, 715], [0, 0, 1], asm.members, cat);
  if ('error' in c) return;
  expect(c.snapped).not.toBe('orificio');
});
