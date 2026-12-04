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
