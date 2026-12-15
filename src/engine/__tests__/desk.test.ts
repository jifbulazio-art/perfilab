import { describe, expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { setPath } from '../../typologies/types';
import type { Project } from '../../domain/types';

const cat = createDefaultCatalog();
const desk = (mut: (p: Project) => void = () => {}) => {
  const p = newProjectFromTypology('escritorio');
  mut(p);
  return buildModel(p, cat);
};
const lengths = (m: ReturnType<typeof desk>) => m.assembly.members.map((x) => [x.role, Math.round(x.length * 10) / 10]);

describe('Escritorio de referencia 1500×700×750, 4040, configuración A', () => {
  it('configuración básica = 7,56 m', () => {
    const m = desk();
    expect(m.cutList.totalMeters).toBeCloseTo(7.56, 6);
    const L = lengths(m);
    expect(L.filter(([r, l]) => r === 'larguero-superior' && l === 1500)).toHaveLength(2);
    expect(L.filter(([r, l]) => r === 'travesano-superior' && l === 620)).toHaveLength(3);
    expect(L.filter(([r, l]) => r === 'pata' && l === 675)).toHaveLength(4);
  });
  it('con refuerzo trasero = 8,98 m (larguero inferior 1420)', () => {
    const m = desk((p) => (p.params = setPath(p.params, 'lower.rear', true)));
    expect(m.cutList.totalMeters).toBeCloseTo(8.98, 6);
    expect(lengths(m).some(([r, l]) => r === 'larguero-inferior' && l === 1420)).toBe(true);
  });
  it('con refuerzo trasero y laterales = 10,22 m', () => {
    const m = desk((p) => {
      p.params = setPath(setPath(p.params, 'lower.rear', true), 'lower.sides', true);
      p.params = setPath(p.params, 'lower.sidesHeight', 250);
    });
    expect(m.cutList.totalMeters).toBeCloseTo(10.22, 6);
  });
  it('ancho 1800 actualiza largueros', () => {
    const m = desk((p) => (p.params = setPath(setPath(p.params, 'width', 1800), 'lower.rear', true)));
    const L = lengths(m);
    expect(L.filter(([r, l]) => r === 'larguero-superior' && l === 1800)).toHaveLength(2);
    expect(L.some(([r, l]) => r === 'larguero-inferior' && l === 1720)).toBe(true);
  });
  it('configuración B: largueros entre patas', () => {
    const m = desk((p) => (p.params = setPath(p.params, 'assembly', 'B')));
    const L = lengths(m);
    expect(L.filter(([r, l]) => r === 'pata' && l === 715)).toHaveLength(4);
    expect(L.filter(([r, l]) => r === 'larguero-superior' && l === 1420)).toHaveLength(2);
    expect(L.filter(([r, l]) => r === 'travesano-superior' && l === 620)).toHaveLength(3);
  });
  it('largueros 4080 de canto recalculan patas', () => {
    const m = desk((p) => (p.params = setPath(p.params, 'profiles.rails', '4080-generico')));
    const L = lengths(m);
    expect(L.filter(([r, l]) => r === 'pata' && l === 635)).toHaveLength(4);
  });
  it('de fábrica, los travesaños justo sobre una pata van con escuadras (sin tornillos cruzados)', () => {
    const m = desk();
    expect(m.warnings.some((w) => w.code === 'interferencia-perforaciones')).toBe(false);
    const ends = m.assembly.joints.filter((j) => j.group === 'travesano-larguero' && /travesano-sup-[13]/.test(j.b));
    expect(ends.length).toBe(4);
    expect(ends.every((j) => j.spec.method === 'solo-escuadras')).toBe(true);
    // el intermedio sigue atornillado
    expect(m.assembly.joints.filter((j) => j.b === 'travesano-sup-2').every((j) => j.spec.method === 'tornillo-axial')).toBe(true);
  });
  it('detecta interferencia de tornillos sobre las patas y genera herrajes', () => {
    const axial = (p: Project) => {
      for (const j of buildModel(p, cat).assembly.joints.filter((x) => x.group === 'travesano-larguero')) p.jointOverrides[j.key] = { method: 'tornillo-axial' };
    };
    const m = desk(axial);
    expect(m.warnings.some((w) => w.code === 'interferencia-perforaciones')).toBe(true);
    const m2 = desk((p) => (axial(p), (p.params = setPath(p.params, 'crossEndInset', 40))));
    expect(m2.warnings.some((w) => w.code === 'interferencia-perforaciones')).toBe(false);
    expect(m.budget.lines.some((l) => l.description.includes('M8×40'))).toBe(true);
    expect(m.assembly.screws.every((s) => s.hidden)).toBe(true);
    expect(m.assembly.members[0].machining.some((h) => h.kind === 'perforacion-acceso' && h.diameter === 14)).toBe(true);
    expect(m.budget.lines.some((l) => l.description.includes('Escuadra interna'))).toBe(true);
  });
  it('presupuesto de perfiles con precio de referencia', () => {
    const m = desk();
    const prof = m.budget.lines.filter((l) => l.category === 'Perfiles').reduce((s, l) => s + (l.subtotal ?? 0), 0);
    expect(prof).toBeCloseTo(7.56 * 57867.22, 2);
  });
  it('optimización de barras coloca todas las piezas', () => {
    const m = desk((p) => (p.params = setPath(p.params, 'lower.rear', true)));
    const plan = m.budget.purchase.plan!;
    expect(plan.unplaced).toHaveLength(0);
    expect(plan.bars.reduce((s, b) => s + b.pieces.length, 0)).toBe(m.cutList.pieces);
    for (const b of plan.bars) expect(b.used).toBeLessThanOrEqual(b.stockLength);
  });
});

describe('optimización', () => {
  it('escritorio 1800 + refuerzo trasero: 10 m comprados con barras de 1000–6000 (sin 4000)', () => {
    const p = newProjectFromTypology('escritorio');
    p.params = setPath(setPath(p.params, 'width', 1800), 'lower.rear', true);
    const m = buildModel(p, cat);
    const plan = m.budget.purchase.plan!;
    expect(plan.unplaced).toHaveLength(0);
    expect(plan.boughtLength).toBeLessThanOrEqual(10000);
  });
});

describe('escuadras', () => {
  it('nunca sobresalen: en la pata de la esquina sólo el lado interior', () => {
    const m = desk();
    const legRail = m.assembly.joints.filter((j) => j.group === 'pata-larguero');
    for (const j of legRail) {
      const bs = m.assembly.brackets.filter((b) => b.jointKey === j.key);
      expect(bs).toHaveLength(1); // un único lado posible
      expect(bs[0].used).toBe(true);
    }
    // el travesaño central admite los dos lados
    const mid = m.assembly.joints.find((j) => j.b === 'travesano-sup-2')!;
    expect(m.assembly.brackets.filter((b) => b.jointKey === mid.key)).toHaveLength(2);
  });
  it('a mano: se respetan los lados elegidos y el BOM cuenta sólo esas', () => {
    const p = newProjectFromTypology('escritorio');
    const base = buildModel(p, cat);
    const j = base.assembly.joints.find((x) => x.b === 'travesano-sup-2')!;
    p.jointOverrides[j.key] = { bracketSides: [1, -1], bracketCount: 2 };
    const m = buildModel(p, cat);
    expect(m.assembly.brackets.filter((b) => b.jointKey === j.key && b.used)).toHaveLength(2);
    const count = (mm: typeof m) => mm.assembly.hardware.filter((h) => h.itemId === 'escuadra-interna-4040').reduce((s, h) => s + h.qty, 0);
    expect(count(m)).toBe(count(base) + 1);
  });
});

describe('pie de las patas', () => {
  it('tapón plástico: la pata descuenta su espesor y suma tapas al BOM', () => {
    const m = desk((p) => (p.params = setPath(setPath(p.params, 'footType', 'tapon'), 'footCapHeight', 4)));
    const legs = m.assembly.members.filter((x) => x.role === 'pata');
    expect(legs[0].length).toBeCloseTo(750 - 25 - 40 - 4, 6);
    expect(legs[0].ends[0].kind).toBe('tapon');
    expect(m.assembly.hardware.filter((h) => h.itemId === 'tapa-4040').reduce((s, h) => s + h.qty, 0)).toBe(4);
    expect(m.assembly.hardware.some((h) => h.itemId === 'nivelador-m8')).toBe(false);
    expect(legs[0].machining.filter((h) => h.kind === 'roscado-extremo')).toHaveLength(1); // sólo la rosca superior
  });
  it('sin pie: la pata llega al piso', () => {
    const m = desk((p) => (p.params = setPath(p.params, 'footType', 'ninguno')));
    expect(m.assembly.members.find((x) => x.role === 'pata')!.length).toBeCloseTo(750 - 25 - 40, 6);
  });
});

it('3D: el tapón-pie se dibuja en el piso con el color elegido', async () => {
  const { buildAccessories } = await import('../accessories');
  const m = desk((p) => (p.params = setPath(p.params, 'footType', 'tapon')));
  const caps = buildAccessories(m.assembly, cat, '#eceae6').filter((x) => x.kind === 'cap');
  expect(caps).toHaveLength(4);
  for (const c of caps) if (c.kind === 'cap') {
    expect(c.color).toBe('#eceae6');
    expect(c.origin[2] + c.n[2] * c.th).toBeCloseTo(0, 6); // apoya en el piso
  }
});

describe('tornillos a elección', () => {
  it('mover el tornillo de la pata a un orificio de esquina resuelve el choque y rehace los agujeros', async () => {
    const { borePositions } = await import('../joints');
    const p = newProjectFromTypology('escritorio');
    for (const j of buildModel(p, cat).assembly.joints.filter((x) => x.group === 'travesano-larguero')) p.jointOverrides[j.key] = { method: 'tornillo-axial' };
    const base = buildModel(p, cat);
    const prof = cat.profiles.find((x) => x.id === '4040-aluar-cncshop')!;
    const corner = borePositions(prof).find((b) => b.kind === 'esquina' && b.uv[0] > 0 && b.uv[1] > 0)!.uv;
    for (const j of base.assembly.joints.filter((x) => x.group === 'pata-larguero')) p.jointOverrides[j.key] = { screwPoints: [corner] };
    const m = buildModel(p, cat);
    expect(base.warnings.filter((w) => w.code === 'interferencia-perforaciones').length).toBeGreaterThan(0);
    expect(m.warnings.filter((w) => w.code === 'interferencia-perforaciones')).toHaveLength(0);
    const legScrews = m.assembly.screws.filter((s) => m.assembly.joints.find((j) => j.key === s.jointKey)?.group === 'pata-larguero');
    expect(legScrews.every((s) => s.diameter === 5)).toBe(true); // rosca M5 asumida en esquinas
    expect(m.warnings.some((w) => w.code === 'orificio-esquina')).toBe(true);
  });
  it('quitar los tornillos deja la unión sólo con escuadras', () => {
    const p = newProjectFromTypology('escritorio');
    const j = buildModel(p, cat).assembly.joints.find((x) => x.b === 'travesano-sup-2')!;
    p.jointOverrides[j.key] = { method: 'solo-escuadras' };
    const m = buildModel(p, cat);
    expect(m.assembly.screws.filter((s) => s.jointKey === j.key)).toHaveLength(0);
  });
});

describe('rincones en L sin unión directa', () => {
  it('pata con travesaño lateral: 4 lugares nuevos, vacíos por defecto, y se pueden poner', () => {
    const p = newProjectFromTypology('escritorio');
    const m = buildModel(p, cat);
    const sites = m.assembly.brackets.filter((b) => b.jointKey.startsWith('esq:'));
    expect(sites).toHaveLength(4);
    expect(sites.every((b) => !b.used)).toBe(true);
    expect(sites.every((b) => [b.a, b.b].some((k) => k.startsWith('pata-')) && [b.a, b.b].some((k) => k.startsWith('travesano-sup-')))).toBe(true);
    const count = (mm: typeof m) => mm.assembly.hardware.filter((h) => h.itemId === 'escuadra-interna-4040').reduce((s, h) => s + h.qty, 0);
    p.jointOverrides[sites[0].jointKey] = { bracketSides: [sites[0].side], bracketCount: 1 };
    const m2 = buildModel(p, cat);
    expect(m2.assembly.brackets.find((b) => b.jointKey === sites[0].jointKey)!.used).toBe(true);
    expect(count(m2)).toBe(count(m) + 1);
  });
});
