import type { Assembly, Catalog, LoadSettings, Member, ProfileModel } from '../domain/types';
import { otherAxis } from '../domain/geometry';

// ============================================================================
// Análisis estructural simplificado (estimaciones). No es una certificación.
// Sólo calcula cuando existen las propiedades del fabricante necesarias;
// en caso contrario informa qué datos faltan.
// ============================================================================

const G = 9.81;
const E_GENERIC = 69000; // MPa — valor genérico de aleaciones de aluminio (hipótesis declarada)

export type CheckStatus = 'ok' | 'atencion' | 'excede' | 'sin-datos' | 'info';

export interface StructCheck {
  id: string;
  title: string;
  memberIds: string[];
  status: CheckStatus;
  values: { label: string; value: string }[];
  missing: string[];
  formula: string;
}

export interface StructResult {
  hypotheses: string[];
  checks: StructCheck[];
  loads: { label: string; kg: number | null; note: string }[];
  lateral: { title: string; text: string; status: CheckStatus }[];
}

/** Inercia que trabaja a flexión bajo carga vertical según orientación. */
export function bendingProps(m: Pick<Member, 'axis' | 'widthAxis'>, p: ProfileModel): { I: number | null; W: number | null; which: string } {
  const heightAxis = otherAxis(m.axis, m.widthAxis);
  if (heightAxis === 'z') return { I: p.Ix, W: p.Wx, which: `Ix (alto ${p.height} mm vertical)` };
  return { I: p.Iy, W: p.Wy, which: `Iy (ancho ${p.width} mm vertical)` };
}

const f = (v: number, d = 2) => v.toLocaleString('es-AR', { maximumFractionDigits: d });

export function analyzeStructure(asm: Assembly, cat: Catalog, loads: LoadSettings, params: Record<string, unknown>): StructResult {
  const prof = (id: string) => cat.profiles.find((p) => p.id === id)!;
  const hypotheses: string[] = [
    'Cálculo elástico lineal de vigas aisladas. No considera la rigidez de la tabla ni la colaboración entre piezas.',
    'Largueros superiores: viga simplemente apoyada entre ejes de patas consecutivas (conservador; se ignora la continuidad y los voladizos).',
    'Carga repartida: se asigna la mitad de la carga total sobre la tabla a cada larguero superior, uniforme en su longitud.',
    'Carga puntual: se aplica completa sobre un único elemento en la posición indicada (caso más desfavorable). Cada verificación es independiente; los resultados no se suman.',
    'Patas: compresión centrada (N = carga total / nº de patas + mitad de la carga puntual). Pandeo de Euler con factor de longitud K = 2 (pórtico desplazable, hipótesis conservadora).',
    `Módulo de elasticidad: el informado por el fabricante o, si falta, ${f(E_GENERIC, 0)} MPa (valor genérico de aleaciones de aluminio).`,
    'Las uniones no se verifican (resistencia de roscas, escuadras, tornillos). Su rigidez rotacional no se modela.',
  ];

  // ------------------------------------------------------------------ cargas
  const loadsOut: StructResult['loads'] = [];
  let surfaceKg: number | null = 0;
  for (const pn of asm.panels) {
    const mat = cat.surfaces.find((s) => s.id === pn.materialId);
    if (!mat?.density) surfaceKg = null;
    else if (surfaceKg !== null) surfaceKg += (pn.size[0] * pn.size[1] * pn.size[2] * 1e-9) * mat.density;
  }
  loadsOut.push({ label: 'Peso de la tabla', kg: surfaceKg, note: surfaceKg === null ? 'Falta densidad del material' : 'Volumen × densidad (típica) del catálogo' });

  let selfKg: number | null = 0;
  const missingW = new Set<string>();
  for (const m of asm.members) {
    const p = prof(m.profileId);
    if (p.weightPerM == null) {
      missingW.add(p.name);
      selfKg = null;
    } else if (selfKg !== null) selfKg += (m.length / 1000) * p.weightPerM;
  }
  loadsOut.push({ label: 'Peso propio de la estructura', kg: selfKg, note: selfKg === null ? `Falta peso por metro: ${[...missingW].join(', ')}` : 'Σ longitud × peso por metro' });
  const personsKg = loads.persons * loads.personKg;
  loadsOut.push({ label: 'Objetos repartidos', kg: loads.distributedKg, note: 'Ingresado por el usuario' });
  if (loads.persons) loadsOut.push({ label: `Personas (${loads.persons} × ${loads.personKg} kg)`, kg: personsKg, note: 'Considerado como carga repartida estática (sin coeficiente dinámico)' });
  loadsOut.push({ label: 'Carga puntual', kg: loads.pointKg, note: `Posición ${Math.round(loads.pointPosX * 100)} % del vano` });

  const distKg = (surfaceKg ?? 0) + loads.distributedKg + personsKg;
  const P = loads.pointKg * G; // N
  const checks: StructCheck[] = [];

  const E = (p: ProfileModel) => p.youngModulus ?? E_GENERIC;

  // ------------------------------------------------------- vigas horizontales
  const legs = asm.members.filter((m) => m.role === 'pata');
  const rails = asm.members.filter((m) => m.role === 'larguero-superior');
  const assemblyA = (params.assembly ?? 'A') !== 'B';

  const beamCheck = (m: Member, span: number, qNmm: number, title: string, id: string) => {
    const p = prof(m.profileId);
    const { I, W, which } = bendingProps(m, p);
    const missing: string[] = [];
    if (I == null) missing.push(`${which} de ${p.name}`);
    const values: StructCheck['values'] = [
      { label: 'Vano de cálculo', value: `${f(span, 1)} mm` },
      { label: 'Inercia utilizada', value: I == null ? `${which}: sin dato` : `${which} = ${f(I, 0)} mm⁴` },
    ];
    if (I == null) {
      checks.push({ id, title, memberIds: [m.id], status: 'sin-datos', values, missing, formula: 'δ = 5qL⁴/384EI + Pb(L²−b²)^1.5/(9√3·L·EI)' });
      return;
    }
    const e = E(p);
    const dq = (5 * qNmm * span ** 4) / (384 * e * I);
    const a = Math.min(Math.max(loads.pointPosX, 0), 1) * span;
    const b = Math.min(a, span - a);
    const dp = b > 0 ? (P * b * Math.pow(span * span - b * b, 1.5)) / (9 * Math.sqrt(3) * span * e * I) : 0;
    const delta = dq + dp;
    const lim = span / loads.deflectionLimit;
    const M = (qNmm * span * span) / 8 + (P * a * (span - a)) / span;
    values.push({ label: 'Carga repartida', value: `${f(qNmm * 1000, 1)} N/m` });
    values.push({ label: 'Flecha por carga repartida', value: `${f(dq, 2)} mm` });
    values.push({ label: 'Flecha por carga puntual', value: `${f(dp, 2)} mm` });
    values.push({ label: 'Flecha total estimada', value: `${f(delta, 2)} mm` });
    values.push({ label: `Límite adoptado L/${loads.deflectionLimit}`, value: `${f(lim, 2)} mm` });
    values.push({ label: 'Momento máximo (suma conservadora)', value: `${f(M / 1000, 1)} N·m` });
    let status: CheckStatus = delta <= lim ? 'ok' : delta <= lim * 1.5 ? 'atencion' : 'excede';
    if (W != null) {
      const sigma = M / W;
      values.push({ label: 'Tensión de flexión', value: `${f(sigma, 1)} MPa` });
      if (p.yieldStrength != null) {
        const fs = p.yieldStrength / sigma;
        values.push({ label: 'Factor respecto a fluencia', value: f(fs, 2) });
        if (fs < 1.5) status = 'excede';
      } else missing.push(`límite elástico de ${p.name} (no se verifica resistencia)`);
    } else missing.push(`módulo resistente de ${p.name} (no se calcula tensión)`);
    checks.push({ id, title, memberIds: [m.id], status, values, missing, formula: 'δ = 5qL⁴/384EI + Pb(L²−b²)^1.5/(9√3·L·EI)' });
  };

  for (const r of rails) {
    let span: number;
    if (assemblyA) {
      const xs = legs.map((l) => l.start[0]).filter((v, i, arr) => arr.indexOf(v) === i).sort((a, b) => a - b);
      span = 0;
      for (let i = 0; i < xs.length - 1; i++) span = Math.max(span, xs[i + 1] - xs[i]);
    } else {
      const lp = legs[0] ? prof(legs[0].profileId) : null;
      span = r.length + (lp ? lp.width : 0);
    }
    const q = ((distKg * G) / 2) / Math.max(1, rails.length / 2) / Math.max(r.length, 1);
    beamCheck(r, span, q, `Flexión ${r.label}`, `flex-${r.id}`);
  }

  const crosses = asm.members.filter((m) => m.role === 'travesano-superior');
  const interm = crosses.filter((c) => c.label.includes('intermedio'));
  for (const c of interm.length ? interm : crosses.slice(0, 1)) {
    const area = asm.panels[0] ? asm.panels[0].size[0] * asm.panels[0].size[1] : 1;
    const xs = crosses.map((x) => x.start[0]).sort((a, b) => a - b);
    const idx = xs.indexOf(c.start[0]);
    const trib = ((xs[idx + 1] ?? c.start[0]) - (xs[idx - 1] ?? c.start[0])) / 2;
    const q = (distKg * G * (trib * (asm.panels[0]?.size[1] ?? c.length))) / area / c.length;
    beamCheck(c, c.length, q, `Flexión ${c.label} (ancho tributario ${f(trib, 0)} mm)`, `flex-${c.id}`);
  }

  // ------------------------------------------------------------------ patas
  if (legs.length) {
    const totalN = (distKg + (selfKg ?? 0)) * G;
    const N = totalN / legs.length + P / 2;
    const l = legs[0];
    const p = prof(l.profileId);
    const missing: string[] = [];
    const values: StructCheck['values'] = [
      { label: 'Esfuerzo normal por pata', value: `${f(N, 0)} N (${f(N / G, 1)} kg)` },
      { label: 'Longitud de pata', value: `${f(l.length, 1)} mm` },
    ];
    let status: CheckStatus = 'ok';
    if (p.area != null) values.push({ label: 'Tensión de compresión', value: `${f(N / p.area, 2)} MPa` });
    else missing.push(`área de la sección de ${p.name}`);
    const Imin = p.Ix != null && p.Iy != null ? Math.min(p.Ix, p.Iy) : p.Ix ?? p.Iy;
    if (Imin != null) {
      const Lk = 2 * l.length;
      const Pcr = (Math.PI ** 2 * E(p) * Imin) / (Lk * Lk);
      values.push({ label: 'Carga crítica de Euler (K=2)', value: `${f(Pcr / 1000, 1)} kN` });
      const fs = Pcr / Math.max(N, 1);
      values.push({ label: 'Factor frente a pandeo', value: f(fs, 1) });
      status = fs > 10 ? 'ok' : fs > 3 ? 'atencion' : 'excede';
    } else {
      missing.push(`inercia mínima de ${p.name}`);
      status = 'sin-datos';
    }
    if (selfKg === null) missing.push('peso propio (no incluido en N)');
    checks.push({ id: 'patas', title: `Compresión y pandeo de patas (${legs.length})`, memberIds: legs.map((x) => x.id), status, values, missing, formula: 'Pcr = π²EI/(K·L)²' });
  }

  // --------------------------------------------------- estabilidad lateral
  const lateral: StructResult['lateral'] = [];
  const lowerRear = asm.members.some((m) => m.role === 'larguero-inferior' && m.start[1] > (asm.bbox.max[1] + asm.bbox.min[1]) / 2);
  const lowerFront = asm.members.some((m) => m.role === 'larguero-inferior' && m.start[1] <= (asm.bbox.max[1] + asm.bbox.min[1]) / 2);
  const lowerSides = asm.members.some((m) => m.role === 'travesano-inferior');
  const brackets = asm.joints.filter((j) => j.group === 'pata-larguero' && j.spec.bracketType !== 'ninguna' && j.spec.bracketCount > 0).length;
  lateral.push({
    title: 'Triangulación',
    status: 'atencion',
    text: 'Ningún plano de la estructura está triangulado (no hay diagonales). Los refuerzos horizontales forman marcos cerrados pero NO equivalen a una triangulación: la rigidez lateral depende de la rigidez rotacional de las uniones.',
  });
  lateral.push({
    title: 'Desplazamiento en dirección del ancho (X)',
    status: lowerRear || lowerFront ? 'info' : 'atencion',
    text: `${lowerRear ? 'El larguero inferior trasero cierra un marco en el plano posterior' : 'Plano posterior sin refuerzo inferior'}${lowerFront ? ' y el delantero en el plano frontal' : '; frente libre'}. ${brackets ? `${brackets} uniones pata–larguero con escuadras` : 'Uniones pata–larguero sin escuadras'}. La magnitud del desplazamiento no se calcula (rigidez de uniones no modelada).`,
  });
  lateral.push({
    title: 'Desplazamiento en dirección de la profundidad (Y)',
    status: lowerSides ? 'info' : 'atencion',
    text: lowerSides ? 'Los travesaños inferiores laterales cierran marcos en ambos planos laterales.' : 'Planos laterales sin refuerzo inferior: el movimiento depende sólo de las uniones superiores.',
  });
  lateral.push({
    title: 'Pendiente',
    status: 'info',
    text: 'Cálculo de rigidez lateral, vuelco y verificación de uniones: pendiente. Para muebles que soportan personas, validar con un profesional y/o ensayo.',
  });

  return { hypotheses, checks, loads: loadsOut, lateral };
}
