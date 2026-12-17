import { expect, it } from 'vitest';
import { createDefaultCatalog } from '../../catalog/defaults';
import { buildModel, newProjectFromTypology } from '../model';
import { freezeProject } from '../freeze';
import { TYPOLOGIES } from '../../typologies/registry';

const cat = createDefaultCatalog();
const sig = (asm: ReturnType<typeof buildModel>['assembly']) => ({
  members: asm.members.map((m) => `${m.axis} ${m.start.map((v) => Math.round(v)).join(',')} L${Math.round(m.length)} ${m.ends.map((e) => e.kind).join('/')}`).sort(),
  joints: asm.joints.map((j) => `${asm.members.find((m) => m.key === j.a)!.start.map(Math.round)}<-${asm.members.find((m) => m.key === j.b)!.start.map(Math.round)}/${j.bEnd} ${j.spec.method}`).sort(),
  panels: asm.panels.map((p) => `${p.min.map((v) => Math.round(v))} ${p.size.map((v) => Math.round(v))} ${p.inset ? 'calada' : ''}`).sort(),
  screws: asm.screws.length,
});

it('Comenzar: cada tipología queda igual pero con piezas sueltas', () => {
  for (const t of TYPOLOGIES) {
    const p = newProjectFromTypology(t.id);
    const before = buildModel(p, cat).assembly;
    if (!before.members.length) continue;
    const { patch } = freezeProject(p, cat);
    const q = { ...p, ...patch };
    const after = buildModel(q, cat).assembly;
    expect(sig(after), t.id).toEqual(sig(before));
    expect(after.members.every((m) => m.key.startsWith('extra-')), t.id).toBe(true);
  }
});

it('Comenzar con tabla calada', () => {
  const p = newProjectFromTypology('escritorio');
  p.params = { ...p.params, topMount: 'calada' };
  const before = buildModel(p, cat).assembly;
  const after = buildModel({ ...p, ...freezeProject(p, cat).patch }, cat).assembly;
  expect(sig(after)).toEqual(sig(before));
});

it('después de Comenzar, cambiar la altura no mueve nada y las patas siguen el pie', () => {
  const p = newProjectFromTypology('escritorio');
  const q = { ...p, ...freezeProject(p, cat).patch };
  const a = buildModel(q, cat).assembly;
  const b = buildModel({ ...q, params: { ...q.params, height: 900 } }, cat).assembly;
  expect(sig(b)).toEqual(sig(a));
  // mover una pata suelta: deja de tocar el larguero → su unión desaparece
  const leg = (q.extraMembers ?? []).find((d) => d.role === 'pata')!;
  const moved = { ...q, extraMembers: q.extraMembers!.map((d) => (d === leg ? { ...d, start: [leg.start![0] + 300, leg.start![1] + 200, leg.start![2]] as [number, number, number] } : d)) };
  const c = buildModel(moved, cat).assembly;
  expect(c.joints.length).toBe(a.joints.length - 1);
});

it('dos perfiles a los dos lados de una pata: uno queda con tornillo y el otro solo con escuadras (se arma)', () => {
  const p = newProjectFromTypology('escritorio');
  const prof = cat.profiles.find((x) => x.nominal === '4040')!.id;
  const mk = (id: string, x: number) => ({ id, kind: 'fijo' as const, a: '', b: '', dir: 'x' as const, pos: 0, offset: 0, profileId: prof, orientation: 'canto' as const, start: [x, 20, 300] as [number, number, number], length: 300, widthAxis: 'y' as const });
  p.extraMembers = [mk('L', 1160), mk('R', 1500)];
  let m = buildModel(p, cat);
  const js = m.assembly.joints.filter((j) => j.b === 'extra-L' || j.b === 'extra-R');
  expect(js.length).toBe(2);
  expect(js.filter((j) => j.spec.method === 'solo-escuadras').length).toBe(1);
  expect(m.warnings.some((w) => w.code === 'tornillos-enfrentados')).toBe(false);
  // si se fuerzan los dos con tornillo, avisa
  p.jointOverrides = Object.fromEntries(js.map((j) => [j.key, { method: 'tornillo-axial' as const }]));
  expect(buildModel(p, cat).warnings.some((w) => w.code === 'tornillos-enfrentados')).toBe(true);
  // el corto sólo con escuadras → sin error, con orden de armado
  p.jointOverrides = { [js.find((j) => j.b === 'extra-R')!.key]: { method: 'solo-escuadras' } };
  m = buildModel(p, cat);
  expect(m.warnings.some((w) => w.code === 'tornillos-enfrentados')).toBe(false);
  expect(m.warnings.some((w) => w.code === 'orden-armado')).toBe(true);
});

it('las tipologías no marcan uniones sin fijación; un perfil que toca sin unión, sí', () => {
  for (const t of TYPOLOGIES) {
    const m = buildModel(newProjectFromTypology(t.id), cat);
    expect(m.warnings.filter((w) => w.code === 'contacto-sin-union' || w.code === 'union-sin-fijacion').map((w) => w.message), t.id).toEqual([]);
  }
  const p = newProjectFromTypology('escritorio');
  // un perfil libre que sale de una pata y llega justo a la otra, sin "hasta"
  p.jointOverrides = { 'j-pata-F1-larguero-sup-F': { method: 'solo-escuadras', bracketType: 'ninguna' } };
  const m = buildModel(p, cat);
  expect(m.warnings.some((w) => w.code === 'union-sin-fijacion')).toBe(true);
});
