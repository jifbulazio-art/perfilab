import type { Catalog, Joint, JointSpec, Member } from '../domain/types';
import { axisIndex, memberBox } from '../domain/geometry';

// ============================================================================
// Uniones por contacto: el extremo de una pieza apoyado sobre el costado de otra
// es una unión (a = la pieza continua, b = la que llega con su extremo). Es la
// misma regla con la que la tipología arma sus uniones, así que una pieza suelta
// queda unida donde toca, sin estar "anclada" a nada.
// ============================================================================

type RawMember = Omit<Member, 'id' | 'machining'>;
type RawJoint = Omit<Joint, 'id'>;

const TOL = 0.6;

/** Pieza cuyo costado toca el extremo `end` de m (o null). */
export function contactAt(m: RawMember, end: 0 | 1, members: RawMember[], cat: Catalog): RawMember | null {
  const i = axisIndex(m.axis);
  const P = [...m.start] as [number, number, number];
  if (end === 1) P[i] += m.length;
  const s = end === 1 ? 1 : -1;
  let best: RawMember | null = null;
  let bestScore = Infinity;
  for (const o of members) {
    if (o.key === m.key || o.axis === m.axis) continue;
    const p = cat.profiles.find((x) => x.id === o.profileId);
    if (!p) continue;
    const b = memberBox(o as Member, p);
    // la cara de o que mira hacia m tiene que estar justo en el extremo
    const face = s > 0 ? b.min[i] : b.max[i];
    if (Math.abs(face - P[i]) > TOL) continue;
    // y el centro del extremo, dentro de esa cara
    let inside = true;
    let score = 0;
    for (let k = 0; k < 3; k++) {
      if (k === i) continue;
      if (P[k] < b.min[k] - TOL || P[k] > b.max[k] + TOL) inside = false;
      score += Math.abs(P[k] - (b.min[k] + b.max[k]) / 2) / Math.max(1, b.max[k] - b.min[k]);
    }
    if (inside && score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

/**
 * Agrega las uniones por contacto de los extremos que todavía no tienen unión.
 * `which` decide qué piezas se revisan (p. ej. sólo las sueltas y lo que las toca).
 */
export function contactJoints(members: RawMember[], joints: RawJoint[], cat: Catalog, classify: (a: RawMember, b: RawMember) => { spec: JointSpec; group: string }, which: (m: RawMember, o: RawMember) => boolean) {
  const has = new Set(joints.map((j) => `${j.b}:${j.bEnd}`));
  for (const m of members)
    for (const end of [0, 1] as const) {
      if (has.has(`${m.key}:${end}`)) continue;
      if (m.ends[end].kind === 'nivelador' || m.ends[end].kind === 'tapon') continue;
      const o = contactAt(m, end, members, cat);
      if (!o || !which(m, o)) continue;
      const i = axisIndex(m.axis);
      const point = [...m.start] as [number, number, number];
      if (end === 1) point[i] += m.length;
      const direction: [number, number, number] = [0, 0, 0];
      direction[i] = end === 1 ? 1 : -1;
      const c = classify(o, m);
      joints.push({ key: `j-${m.key}-${end}`, group: c.group, label: `${m.label} → ${o.label}`, a: o.key, b: m.key, bEnd: end, direction, point, spec: { ...c.spec } });
      m.ends[end] = { kind: 'tope', cap: false, covered: false };
      has.add(`${m.key}:${end}`);
    }
}

/**
 * Pieza suelta cuyo extremo quedó metido dentro de otra (p. ej. un brazo acostado que se imantó al eje
 * de un poste): se corta en la cara de esa pieza, para que quede a tope y se una ahí. Sólo si el centro
 * del extremo cae dentro de la sección de la otra y no pasa de su eje.
 */
export function trimIntoContacts(members: RawMember[], cat: Catalog, which: (m: RawMember) => boolean) {
  for (const m of members) {
    if (!which(m)) continue;
    const i = axisIndex(m.axis);
    for (const end of [0, 1] as const) {
      if (m.ends[end].kind === 'nivelador' || m.ends[end].kind === 'tapon') continue;
      const P = [...m.start] as [number, number, number];
      if (end === 1) P[i] += m.length;
      const s = end === 1 ? 1 : -1;
      for (const o of members) {
        if (o.key === m.key || o.axis === m.axis) continue;
        const p = cat.profiles.find((x) => x.id === o.profileId);
        if (!p) continue;
        const b = memberBox(o as Member, p);
        const face = s > 0 ? b.min[i] : b.max[i];
        const mid = (b.min[i] + b.max[i]) / 2;
        // metido: pasó la cara de entrada pero no el eje de la otra pieza
        const depth = (P[i] - face) * s;
        if (depth <= TOL || (P[i] - mid) * s > TOL) continue;
        let inside = true;
        // dentro de la sección de la otra (también justo en su borde: brazos que nacen todos en el mismo centro)
        for (let k = 0; k < 3; k++) if (k !== i && (P[k] < b.min[k] - TOL || P[k] > b.max[k] + TOL)) inside = false;
        if (!inside || m.length - depth < 10) continue;
        m.length -= depth;
        if (end === 0) m.start[i] += depth;
        break;
      }
    }
  }
}

/**
 * Varias piezas que llegan con tornillo axial al mismo poste a la misma altura (una cruz, una T doble):
 * los tornillos se cruzan o se enfrentan dentro del poste. La primera queda con tornillo y las otras
 * pasan a sólo escuadras (como en las patas de los muebles base).
 */
export function untangleAxial(joints: RawJoint[], members: RawMember[], cat: Catalog, from: number, overrides: Record<string, Partial<JointSpec> | undefined> = {}) {
  const byKey = new Map(members.map((m) => [m.key, m]));
  // lo que el usuario (o Comenzar) ya decidió manda: no se toca y cuenta como está
  const method = (j: RawJoint) => overrides[j.key]?.method ?? j.spec.method;
  const fresh = joints.slice(from).filter((j) => method(j) === 'tornillo-axial');
  // primero las decididas, después las más largas (se arman primero y se quedan con el tornillo)
  fresh.sort((x, y) => Number(!!overrides[x.key]?.method) * -1 + Number(!!overrides[y.key]?.method) || (byKey.get(y.b)?.length ?? 0) - (byKey.get(x.b)?.length ?? 0));
  const kept: RawJoint[] = [];
  for (const j of fresh) {
    const a = byKey.get(j.a);
    if (!a) continue;
    const pa = cat.profiles.find((x) => x.id === a.profileId);
    const ai = axisIndex(a.axis);
    const near = kept.some((k) => k.a === j.a && Math.abs(k.point[ai] - j.point[ai]) < (pa?.width ?? 40) * 0.6);
    if (!near || overrides[j.key]?.method) {
      kept.push(j);
      continue;
    }
    j.spec = { ...j.spec, method: 'solo-escuadras', bracketType: j.spec.bracketType === 'ninguna' ? 'interna' : j.spec.bracketType, bracketCount: Math.max(1, j.spec.bracketCount) };
  }
}

/** Otra pieza en la misma línea, del mismo perfil y orientación, tocándola punta con punta (no se pueden unir así). */
export function collinearMate<T extends Pick<Member, 'key' | 'axis' | 'start' | 'length' | 'profileId' | 'widthAxis'>>(m: T, members: T[]): { o: T; end: 0 | 1 } | null {
  const i = axisIndex(m.axis);
  for (const o of members) {
    if (o.key === m.key || o.axis !== m.axis || o.profileId !== m.profileId || o.widthAxis !== m.widthAxis) continue;
    if (![0, 1, 2].every((k) => k === i || Math.abs(o.start[k] - m.start[k]) < 0.5)) continue;
    if (Math.abs(o.start[i] + o.length - m.start[i]) < TOL) return { o, end: 0 };
    if (Math.abs(m.start[i] + m.length - o.start[i]) < TOL) return { o, end: 1 };
  }
  return null;
}
