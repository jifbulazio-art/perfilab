// Esquinas de 3 perfiles (uno por eje: uno parado y dos acostados) y sus uniones propias:
//
// · normal: como siempre (tornillos axiales / escuadras entre cada par de piezas).
// · bloque: unión triple EXTERNA (cubo del tamaño del perfil). Cada perfil llega de punta a una
//   cara del cubo y se atornilla al orificio central roscado. No usa las ranuras (quedan libres,
//   p. ej. para tiras LED). Los perfiles terminan contra el cubo: se acortan medio cubo.
// · triple: escuadra triple (esquinero de 3 vías). El parado sube hasta la cara de afuera de los
//   acostados MENOS el espesor de la tapa, y los acostados llegan contra sus caras. Una tapa cuadrada
//   finita (del tamaño del perfil, al ras de la cara de afuera de los acostados) cubre la punta del parado y de ella salen brazos que entran en las ranuras de las caras de AFUERA:
//   uno en cada acostado y dos pestañas en las dos caras exteriores del parado, con prisioneros.
//   Reemplaza a los tornillos / escuadras de esos tres pares.
import { axisIndex, sectionExtents } from '../domain/geometry';
import type { Axis, Catalog, CornerMode, CornerNode, HardwareUse, Member, Vec3, Warning } from '../domain/types';

type RawMember = Omit<Member, 'id' | 'machining'> & { machining?: Member['machining'] };

const TOL = 0.6;

/** Esquinas en L de tres perfiles: un perfil por eje cuyos extremos llegan al mismo nudo. */
export function findCorners(raw: RawMember[], catalog: Catalog): CornerNode[] {
  const prof = (id: string) => catalog.profiles.find((p) => p.id === id);
  const ext = (m: RawMember) => {
    const p = prof(m.profileId);
    return p ? sectionExtents(m as Member, p) : { x: 40, y: 40, z: 40 };
  };
  const byAxis = (a: Axis) => raw.filter((m) => m.axis === a);
  // extremo de m que queda en la coordenada c (con tolerancia `slack`): devuelve el sentido del cuerpo (+1 / −1)
  const endNear = (m: RawMember, c: number, slack: number): 1 | -1 | 0 => {
    const i = axisIndex(m.axis);
    const a = m.start[i];
    const b = a + m.length;
    if (Math.abs(a - c) <= slack + TOL && b > c + slack) return 1;
    if (Math.abs(b - c) <= slack + TOL && a < c - slack) return -1;
    return 0;
  };
  const out: CornerNode[] = [];
  const seen = new Set<string>();
  for (const Z of byAxis('z')) {
    const eZ = ext(Z);
    for (const X of byAxis('x')) {
      // el acostado en X pasa por la línea del parado (misma Y)
      if (Math.abs(X.start[1] - Z.start[1]) > TOL) continue;
      const C: Vec3 = [Z.start[0], Z.start[1], X.start[2]];
      const eX = ext(X);
      const dz = endNear(Z, C[2], eX.z / 2);
      if (!dz) continue;
      const dx = endNear(X, C[0], eZ.x / 2);
      if (!dx) continue;
      const ys = byAxis('y').filter((Y) => Math.abs(Y.start[0] - C[0]) <= TOL && Math.abs(Y.start[2] - C[2]) <= TOL && endNear(Y, C[1], Math.max(eZ.y, eX.y) / 2) !== 0);
      if (ys.length !== 1) continue;
      const Y = ys[0];
      const dy = endNear(Y, C[1], Math.max(eZ.y, eX.y) / 2);
      // un solo perfil por eje en ese nudo (si hay dos en línea es una T, no una esquina)
      const others = raw.filter((o) => o !== Z && o !== X && o !== Y && endNear(o, C[axisIndex(o.axis)], 25) !== 0 && [0, 1, 2].every((i) => i === axisIndex(o.axis) || Math.abs(o.start[i] - C[i]) <= TOL));
      if (others.length) continue;
      const key = `esq3:${Z.key}|${X.key}|${Y.key}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const ps = [Z, X, Y].map((m) => prof(m.profileId));
      const nominal = ps.every((p) => p && p.nominal === ps[0]!.nominal) ? ps[0]!.nominal : '';
      const square = !!nominal && ps.every((p) => p && p.width === p.height);
      const has = (id: string) => catalog.components.some((c) => c.id === id);
      out.push({
        key,
        members: [Z.key, X.key, Y.key],
        center: C,
        dirs: [dx, dy, dz],
        mode: 'normal',
        nominal,
        module: ps[0]?.module ?? 40,
        blockItem: square && has(`union-triple-externa-${nominal}`) ? `union-triple-externa-${nominal}` : null,
        tripleItem: square && has(`conector-triple-${nominal}`) ? `conector-triple-${nominal}` : null,
      });
    }
  }
  return out;
}

/**
 * Aplica el modo elegido de cada esquina: con el bloque los tres perfiles terminan contra el cubo;
 * con la escuadra triple el parado llega hasta arriba y los acostados terminan contra él;
 * bloque y escuadra triple sacan las uniones entre esos tres perfiles (la esquina se fija sola).
 */
export function applyCorners(raw: RawMember[], joints: { a: string; b: string }[], corners: CornerNode[], modes: Record<string, CornerMode> | undefined, warnings: Warning[]): Set<string> {
  const covered = new Set<string>();
  for (const c of corners) {
    const want = modes?.[c.key];
    if (!want || want === 'normal') continue;
    const item = want === 'bloque' ? c.blockItem : c.tripleItem;
    if (!item) {
      warnings.push({ severity: 'advertencia', code: 'esquina-sin-pieza', message: `Esquina de ${c.members.length} perfiles: no hay ${want === 'bloque' ? 'bloque de unión triple' : 'escuadra triple'} ${c.nominal || 'para perfiles distintos'} en el catálogo; queda con la unión normal.`, refs: [] });
      continue;
    }
    c.mode = want;
    const trio = new Set(c.members);
    {
      const half = c.module / 2;
      for (let k = 0; k < 3; k++) {
        const m = raw.find((x) => x.key === c.members[k]);
        if (!m) continue;
        const i = axisIndex(m.axis);
        const d = c.dirs[i];
        // bloque: todos terminan contra el cubo (medio módulo antes del nudo).
        // triple: el parado sube hasta la cara de afuera de los acostados (lo tapa la tapa de la escuadra)
        //         y los acostados llegan contra las caras del parado.
        const stop = want === 'triple' && k === 0 ? c.center[i] - d * (half - triplePlate(c.module)) : c.center[i] + d * half;
        const end = m.start[i] + m.length;
        if (d > 0) {
          const s = [...m.start] as Vec3;
          s[i] = stop;
          Object.assign(m, { start: s, length: end - stop });
          m.ends = [{ kind: 'tope', cap: false, covered: true }, m.ends[1]];
        } else {
          Object.assign(m, { length: stop - m.start[i] });
          m.ends = [m.ends[0], { kind: 'tope', cap: false, covered: true }];
        }
      }
    }
    for (let k = joints.length - 1; k >= 0; k--) if (trio.has(joints[k].a) && trio.has(joints[k].b)) joints.splice(k, 1);
    for (const key of c.members) {
      const m = raw.find((x) => x.key === key);
      if (!m) continue;
      const i = axisIndex(m.axis);
      covered.add(`${key}:${c.dirs[i] > 0 ? 0 : 1}`);
    }
  }
  return covered;
}

/** Herrajes y mecanizados de las esquinas con bloque o escuadra triple. */
export function cornerHardware(members: Member[], corners: CornerNode[], hardware: HardwareUse[], notes: string[]) {
  const byKey = new Map(members.map((m) => [m.key, m]));
  for (const c of corners) {
    if (c.mode === 'normal') continue;
    const ms = c.members.map((k) => byKey.get(k)).filter((m): m is Member => !!m);
    const ids = ms.map((m) => m.id).join(', ');
    if (c.mode === 'bloque') {
      const big = c.nominal !== '2020';
      const thread = big ? 'M8' : 'M6';
      hardware.push({ itemId: c.blockItem!, qty: 1, jointId: null, reason: `Esquina ${ids}: bloque de unión triple` });
      hardware.push({ itemId: big ? 'tornillo-bloque-m8' : 'tornillo-bloque-m6', qty: 3, jointId: null, reason: `Esquina ${ids}: un tornillo por perfil al bloque` });
      for (const m of ms) {
        const i = axisIndex(m.axis);
        const endIdx = c.dirs[i] > 0 ? 0 : 1;
        m.machining.push({ kind: 'roscado-extremo', position: endIdx === 0 ? 0 : m.length, face: endIdx === 0 ? 'A' : 'B', axis: m.axis, offset: 0, diameter: big ? 8 : 6, depth: big ? 20 : 15, thread, jointId: '', note: 'unión al bloque de esquina (orificio central)' });
      }
      notes.push(`Esquina ${ids}: bloque de unión triple ${c.nominal}. Cada perfil termina contra una cara del cubo y se atornilla (${thread}) al orificio central roscado; las ranuras quedan libres. Tapar los agujeros libres del cubo con sus tapitas.`);
    } else {
      hardware.push({ itemId: c.tripleItem!, qty: 1, jointId: null, reason: `Esquina ${ids}: escuadra triple (esquinero)` });
      hardware.push({ itemId: 'prisionero-escuadra-triple', qty: 6, jointId: null, reason: `Esquina ${ids}: prisioneros de la escuadra triple (2 por brazo largo, 1 por pestaña)` });
      notes.push(`Esquina ${ids}: escuadra triple ${c.nominal}. El parado llega hasta arriba (al ras de los acostados) y los acostados terminan contra sus caras; la tapa de la escuadra cubre la punta del parado y sus brazos entran en las ranuras de las caras de afuera: ≈ ${Math.round(c.module * TRIPLE_ARM)} mm en cada acostado y ≈ ${Math.round(c.module * TRIPLE_TAB)} mm en dos caras del parado. Se ajusta con 6 prisioneros.`);
    }
  }
}

/** Largo de los brazos de la escuadra triple (en módulos): brazos de los acostados y pestañas del parado. */
export const TRIPLE_ARM = 1.4;
export const TRIPLE_TAB = 1.3;
/** Espesor de la tapa de la escuadra triple (mm): queda al ras de la cara de afuera de los acostados. */
export const triplePlate = (module: number) => Math.max(2, Math.round(module * 0.1 * 2) / 2);

/** Ranuras que ocupan los brazos de la escuadra triple: las de las caras de AFUERA de la esquina. */
export function tripleArmFaces(c: CornerNode): { member: string; face: `${'+' | '-'}${Axis}`; length: number }[] {
  const o = (v: number) => (v > 0 ? '-' : '+'); // afuera = contrario a donde siguen los perfiles
  return [
    { member: c.members[0], face: `${o(c.dirs[0])}x`, length: c.module * TRIPLE_TAB },
    { member: c.members[0], face: `${o(c.dirs[1])}y`, length: c.module * TRIPLE_TAB },
    { member: c.members[1], face: `${o(c.dirs[2])}z`, length: c.module * TRIPLE_ARM },
    { member: c.members[2], face: `${o(c.dirs[2])}z`, length: c.module * TRIPLE_ARM },
  ];
}
