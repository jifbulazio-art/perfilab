import type { Axis, BracketPlacement, Catalog, JointSpec, ComponentItem, HardwareUse, Joint, Member, Panel, ProfileModel, Screw, Vec3, Warning } from '../domain/types';
import { add, axisIndex, otherAxis, scale, sectionExtents, unit } from '../domain/geometry';
import { CLEARANCE, DEFAULT_AXIAL_THREAD, NOMINAL_D, TAP_DRILL } from '../catalog/defaults';
import type { GeneratedStructure } from '../typologies/types';

// ============================================================================
// Motor de uniones: a partir de las relaciones pieza-pieza determina
// tornillería, escuadras, mecanizados y verifica compatibilidades e
// interferencias. No asume que los orificios axiales vengan roscados.
// ============================================================================

export interface JointResolution {
  hardware: HardwareUse[];
  screws: Screw[];
  brackets: BracketPlacement[];
  warnings: Warning[];
  notes: string[];
}

const ENGAGEMENT_FACTOR = 1.5; // longitud mínima de rosca en aluminio ≈ 1,5·d (hipótesis)

function dirAxis(d: Vec3): { axis: Axis; sign: 1 | -1 } {
  const i = d.findIndex((v) => Math.abs(v) > 0.5);
  return { axis: (['x', 'y', 'z'] as Axis[])[i], sign: d[i] > 0 ? 1 : -1 };
}

const faceName = (axis: Axis, sign: number) => `${sign > 0 ? '+' : '-'}${axis}`;

export function axialThread(p: ProfileModel): { thread: string; assumed: boolean } {
  if (p.axial.thread) return { thread: p.axial.thread, assumed: false };
  return { thread: DEFAULT_AXIAL_THREAD[p.series] ?? 'M8', assumed: true };
}

/** Posiciones de los orificios axiales centrales de la sección, en coordenadas (u=ancho, v=alto). */
export function cellCenters(p: ProfileModel): [number, number][] {
  const nx = Math.max(1, Math.round(p.width / p.module));
  const ny = Math.max(1, Math.round(p.height / p.module));
  const out: [number, number][] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push([-p.width / 2 + p.module / 2 + i * p.module, -p.height / 2 + p.module / 2 + j * p.module]);
  return out;
}

function findScrew(cat: Catalog, thread: string, minLen: number): ComponentItem | null {
  const list = cat.components
    .filter((c) => c.category === 'tornillo' && c.thread === thread && c.standard === 'DIN 912' && (c.length ?? 0) >= minLen)
    .sort((a, b) => (a.length ?? 0) - (b.length ?? 0));
  return list[0] ?? null;
}

export function findBracket(cat: Catalog, p: ProfileModel, type: 'interna' | 'exterior'): ComponentItem | null {
  const list = cat.components.filter((c) => c.category === 'escuadra' && c.series.includes(p.series) && c.id.includes(type));
  return list.find((c) => c.id.includes(p.nominal)) ?? list.find((c) => c.slotSystem === p.slotSystem) ?? list[0] ?? null;
}

export function findBySeries(cat: Catalog, category: ComponentItem['category'], p: ProfileModel, extra?: (c: ComponentItem) => boolean): ComponentItem | null {
  const list = cat.components.filter((c) => c.category === category && (c.series.length === 0 || c.series.includes(p.series)) && (!extra || extra(c)));
  return list.find((c) => c.id.includes(p.nominal)) ?? list.find((c) => !c.slotSystem || c.slotSystem === p.slotSystem) ?? list[0] ?? null;
}

export function resolveJoints(members: Member[], joints: Joint[], panels: Panel[], cat: Catalog, finishing: GeneratedStructure['finishing'], overrides: Record<string, Partial<JointSpec>> = {}): JointResolution {
  const hardware: HardwareUse[] = [];
  const screws: Screw[] = [];
  const brackets: BracketPlacement[] = [];
  const warnings: Warning[] = [];
  // centro aproximado de la estructura (para preferir lados interiores)
  const centroid: Vec3 = [0, 0, 0];
  for (const m of members) {
    const c: Vec3 = [...m.start];
    c[axisIndex(m.axis)] += m.length / 2;
    for (let i = 0; i < 3; i++) centroid[i] += c[i] / Math.max(1, members.length);
  }
  const notes: string[] = [];
  const byKey = new Map(members.map((m) => [m.key, m]));
  const prof = (id: string) => cat.profiles.find((p) => p.id === id)!;
  const warnedProfiles = new Set<string>();
  const warnOnce = (code: string, w: Warning) => {
    if (warnedProfiles.has(code)) return;
    warnedProfiles.add(code);
    warnings.push(w);
  };

  /** Registra un roscado de extremo verificando la geometría del orificio. */
  const tapEnd = (m: Member, endIdx: 0 | 1, thread: string, depth: number, jointId: string, reason: string, uv: [number, number]) => {
    const p = prof(m.profileId);
    const offset = uv[0] !== 0 || uv[1] !== 0 ? ` (celda u=${uv[0]}, v=${uv[1]})` : '';
    if (p.axial.threaded === 'si' && p.axial.thread === thread) {
      notes.push(`${m.id}: orificio axial ya roscado ${thread} de fábrica (${reason}).`);
      return;
    }
    let note = reason + offset;
    if (p.axial.threaded === 'desconocido') {
      note += ' · verificar si el orificio viene roscado de fábrica';
      warnOnce(`rosca-${p.id}`, {
        severity: 'advertencia',
        code: 'rosca-desconocida',
        message: `${p.name}: no está confirmado si los orificios axiales vienen roscados. Se incluye el roscado ${thread} como mecanizado necesario.`,
        refs: [],
      });
    }
    const td = TAP_DRILL[thread];
    if (p.axial.diameter == null) {
      warnOnce(`diam-${p.id}`, {
        severity: 'advertencia',
        code: 'diametro-axial-desconocido',
        message: `${p.name}: falta el Ø del orificio axial. No se puede verificar que admita rosca ${thread} (broca de roscado ${td} mm).`,
        refs: [],
      });
    } else if (td && p.axial.diameter > td + 0.3) {
      warnings.push({ severity: 'error', code: 'rosca-incompatible', message: `${m.id}: el orificio axial Ø${p.axial.diameter} es mayor que la broca de roscado ${thread} (Ø${td}). No admite esa rosca.`, refs: [m.id] });
    } else if (td && p.axial.diameter < td - 0.3) {
      note += ` · ampliar a Ø${td} antes de roscar`;
    }
    m.machining.push({ kind: 'roscado-extremo', position: endIdx === 0 ? 0 : m.length, face: endIdx === 0 ? 'A' : 'B', axis: m.axis, offset: 0, diameter: NOMINAL_D[thread] ?? 8, depth, thread, jointId, note });
  };

  for (const j of joints) {
    const a = byKey.get(j.a);
    const b = byKey.get(j.b);
    if (!a || !b) continue;
    const pa = prof(a.profileId);
    const pb = prof(b.profileId);
    const { axis: dAx, sign } = dirAxis(j.direction);

    if (pa.slotSystem !== pb.slotSystem) {
      warnings.push({ severity: 'advertencia', code: 'ranuras-distintas', message: `${j.id}: ${a.id} y ${b.id} tienen sistemas de ranura distintos (${pa.slotSystem} / ${pb.slotSystem}).`, refs: [j.id] });
    }

    // ------------------------------------------------- tornillo axial pasante
    if (j.spec.method === 'tornillo-axial') {
      if (!pb.axial.centerBore) {
        warnings.push({ severity: 'error', code: 'sin-orificio-axial', message: `${j.id}: ${b.id} (${pb.name}) no tiene orificio axial central.`, refs: [j.id, b.id] });
      } else if (dAx === a.axis) {
        warnings.push({ severity: 'error', code: 'union-colineal', message: `${j.id}: la dirección de la unión es paralela al eje de ${a.id}.`, refs: [j.id] });
      } else {
        const axial = axialThread(pb);
        if (axial.assumed) {
          warnOnce(`assumed-${pb.id}`, { severity: 'info', code: 'rosca-asumida', message: `${pb.name}: rosca axial no informada; se asume ${axial.thread} (convención serie ${pb.series}).`, refs: [] });
        }
        const vAxis = otherAxis(b.axis, b.widthAxis);
        // puntos de fijación: los elegidos a mano o los centros de celda
        const bores = borePositions(pb);
        const chosen = j.spec.screwPoints?.length ? j.spec.screwPoints : cellCenters(pb);
        const groups = new Map<string, [number, number][]>();
        for (const uv of chosen) {
          const isCorner = bores.some((bp) => bp.kind === 'esquina' && Math.abs(bp.uv[0] - uv[0]) < 0.5 && Math.abs(bp.uv[1] - uv[1]) < 0.5);
          const thr = isCorner ? CORNER_THREAD : axial.thread;
          if (isCorner) warnOnce(`esquina-${pb.id}`, { severity: 'advertencia', code: 'orificio-esquina', message: `${pb.name}: el Ø de los orificios de esquina no está informado; se asume rosca ${CORNER_THREAD}. Confirmar con el proveedor.`, refs: [] });
          groups.set(thr, [...(groups.get(thr) ?? []), uv]);
        }
        for (const [thread, uvs] of groups) {
        const d = NOMINAL_D[thread] ?? 8;
        const dimA = sectionExtents(a, pa)[dAx];
        const minEng = ENGAGEMENT_FACTOR * d;
        const crossAx = otherAxis(a.axis, dAx);
        const pts = uvs.map(([u, v]) => ({ uv: [u, v] as [number, number], p0: add(add(j.point, scale(unit(b.widthAxis), u)), scale(unit(vAxis), v)) }));
        // ¿se puede esconder la cabeza en la ranura de la cara opuesta?
        const farExt = sectionExtents(a, pa)[crossAx];
        const farSlots = Array.from({ length: Math.max(1, Math.round(farExt / pa.module)) }, (_, k) => -farExt / 2 + pa.module / 2 + k * pa.module);
        const probe = findScrew(cat, thread, 0);
        const headD = probe?.headDiameter ?? d * 1.6;
        const headK = probe?.headHeight ?? d;
        const hiddenOk =
          pts.every(({ p0 }) => farSlots.some((c) => Math.abs(p0[axisIndex(crossAx)] - a.start[axisIndex(crossAx)] - c) < 0.5)) &&
          headK <= pa.slot.innerDepth - 0.5 &&
          headD <= pa.slot.innerWidth - 0.5;
        const seat = hiddenOk ? pa.slot.innerDepth : 0; // profundidad del asiento de la cabeza desde la cara opuesta
        const grip = dimA - seat; // largo de tornillo dentro del perfil A
        const screw = findScrew(cat, thread, grip + minEng);
        if (!hiddenOk) {
          warnOnce(`cabeza-vista-${j.group}`, { severity: 'info', code: 'cabeza-vista', message: `Uniones ${j.group}: el tornillo no coincide con una ranura de la cara opuesta; la cabeza queda a la vista (o requiere avellanado).`, refs: [j.id] });
        }
        if (!screw) {
          warnings.push({ severity: 'error', code: 'sin-tornillo', message: `${j.id}: no hay tornillo DIN 912 ${thread} de longitud ≥ ${Math.ceil(grip + minEng)} mm en el catálogo.`, refs: [j.id] });
        } else {
          const engagement = (screw.length ?? 0) - grip;
          const contactFaceInA = faceName(dAx, -sign);
          const farFace = faceName(dAx, sign);
          for (const { uv, p0 } of pts) {
            const [u, v] = uv;
            const posA = p0[axisIndex(a.axis)] - a.start[axisIndex(a.axis)];
            const offCross = p0[axisIndex(crossAx)] - a.start[axisIndex(crossAx)];
            if (hiddenOk) {
              a.machining.push({
                kind: 'perforacion-acceso',
                position: posA,
                face: farFace,
                axis: dAx,
                diameter: Math.ceil((screw.headDiameter ?? headD) + 1),
                depth: Math.round(pa.slot.neckDepth * 10) / 10,
                offset: offCross,
                thread: null,
                jointId: j.id,
                note: `Acceso para la cabeza (atraviesa el labio de la ranura) · la cabeza queda escondida en la ranura`,
              });
            }
            a.machining.push({
              kind: 'perforacion-pasante',
              position: posA,
              face: farFace,
              axis: dAx,
              diameter: CLEARANCE[thread] ?? d + 1,
              depth: 'pasante',
              offset: offCross,
              thread: null,
              jointId: j.id,
              note: `Paso para ${thread}×${screw.length} hacia ${b.id}${Math.abs(offCross) > 0.01 ? ` · desplazado ${offCross.toFixed(1)} mm del eje` : ''} · cara de contacto ${contactFaceInA}`,
            });
            tapEnd(b, j.bEnd, thread, Math.ceil(engagement + 3), j.id, `Rosca ${thread} prof. ${Math.ceil(engagement + 3)} para unión con ${a.id}`, [u, v]);
            hardware.push({ itemId: screw.id, qty: 1, jointId: j.id, reason: `Unión ${a.id}–${b.id}` });
            const unitDir = j.direction as Vec3;
            const head = add(p0, scale(unitDir, grip));
            const tip = add(p0, scale(unitDir, -engagement));
            screws.push({ jointId: j.id, itemId: screw.id, from: head, to: tip, diameter: d, headDiameter: screw.headDiameter ?? headD, headHeight: screw.headHeight ?? headK, hidden: hiddenOk, jointKey: j.key, uv: [u, v] });

            // ¿la cabeza queda contra la tabla u otra superficie?
            if (!hiddenOk) {
              const headPlane = head[axisIndex(dAx)];
              for (const pn of panels) {
                const i = axisIndex(dAx);
                const touches = sign > 0 ? Math.abs(pn.min[i] - headPlane) < 0.01 : Math.abs(pn.min[i] + pn.size[i] - headPlane) < 0.01;
                if (touches && screw.headHeight) {
                  warnOnce(`head-${pn.id}-${j.group}`, {
                    severity: 'advertencia',
                    code: 'cabeza-contra-tabla',
                    message: `Uniones ${j.group}: la cabeza del tornillo (${screw.headHeight} mm) queda entre el perfil y ${pn.label}. Requiere alojamiento Ø${(screw.headDiameter ?? 13) + 2} × ${screw.headHeight + 1} mm en la tabla o cabeza baja.`,
                    refs: [j.id],
                  });
                }
              }
            }
          }
          if (engagement < minEng) {
            warnings.push({ severity: 'advertencia', code: 'rosca-corta', message: `${j.id}: penetración de rosca ${engagement.toFixed(1)} mm < ${minEng.toFixed(1)} mm recomendada.`, refs: [j.id] });
          }
        }
        }
      }
    } else if (j.spec.method === 'anclaje-oculto') {
      warnings.push({ severity: 'info', code: 'anclaje-pendiente', message: `${j.id}: conector de anclaje oculto pendiente de implementación (no se computan mecanizados).`, refs: [j.id] });
    }

    // ------------------------------------------------------------- escuadras
    // Lados posibles: la escuadra va en el rincón entre la cara lateral de b
    // (normal ±eje de a) y la cara de contacto de a. Sólo es válida si sus dos
    // alas quedan apoyadas sobre los perfiles (no sobresale del mueble).
    const brType: 'interna' | 'exterior' = j.spec.bracketType === 'exterior' ? 'exterior' : 'interna';
    const brItem = findBracket(cat, pb, brType);
    const armL = brType === 'exterior' ? 2 * Math.min(pa.module, pb.module) - 1 : 31.5 * (Math.min(pa.module, pb.module) / 40);
    const ai = axisIndex(a.axis);
    const extBa = sectionExtents(b, pb)[a.axis];
    const candidates = [1, -1].filter((sd) => {
      const cEdge = j.point[ai] + (sd * extBa) / 2;
      const tip = cEdge + sd * armL;
      const lo = a.start[ai] - 0.5;
      const hi = a.start[ai] + a.length + 0.5;
      return tip >= lo && tip <= hi && b.length >= armL - 0.5;
    });
    candidates.sort((p, q) => Math.sign(centroid[ai] - j.point[ai]) * (q - p));
    const wanted = j.spec.bracketType === 'ninguna' ? [] : j.spec.bracketSides ? j.spec.bracketSides.filter((sd) => candidates.includes(sd)) : candidates.slice(0, Math.max(0, j.spec.bracketCount));
    if (brItem) for (const sd of candidates) brackets.push({ jointId: j.id, jointKey: j.key, side: sd, type: brType, itemId: brItem.id, used: wanted.includes(sd), a: a.key, b: b.key, point: j.point, direction: j.direction, label: j.label });
    if (wanted.length) {
      if (!brItem) {
        warnings.push({ severity: 'advertencia', code: 'sin-escuadra', message: `${j.id}: no hay escuadra ${brType} compatible con la serie ${pb.series} en el catálogo.`, refs: [j.id] });
      } else {
        if (brItem.slotSystem && (brItem.slotSystem !== pa.slotSystem || brItem.slotSystem !== pb.slotSystem)) {
          warnings.push({ severity: 'advertencia', code: 'escuadra-ranura', message: `${j.id}: ${brItem.name} es para ${brItem.slotSystem}; los perfiles usan ${pa.slotSystem}/${pb.slotSystem}.`, refs: [j.id] });
        }
        hardware.push({ itemId: brItem.id, qty: wanted.length, jointId: j.id, reason: `Escuadras ${a.id}–${b.id}` });
      }
    }
    if (!j.spec.bracketSides && j.spec.bracketType !== 'ninguna' && j.spec.bracketCount > candidates.length) {
      warnOnce(`esc-lugar-${j.group}`, { severity: 'info', code: 'escuadra-sin-lugar', message: `Uniones ${j.group}: no entran ${j.spec.bracketCount} escuadras en todas las uniones (sólo se colocan donde las alas quedan dentro del mueble).`, refs: [j.id] });
    }
    if (j.spec.bracketType !== 'ninguna' && wanted.length > 0) {
      /* escuadras ok */
    } else if (j.spec.method === 'solo-escuadras') {
      warnings.push({ severity: 'error', code: 'union-sin-fijacion', message: `${j.id}: método "sólo escuadras" sin escuadras: la unión no tiene fijación.`, refs: [j.id] });
    }
    if (j.spec.method === 'solo-escuadras' || j.spec.bracketCount === 0 || j.spec.bracketType === 'ninguna') {
      if (j.spec.method === 'tornillo-axial') {
        warnOnce(`rot-${j.group}`, {
          severity: 'info',
          code: 'rotacion-union',
          message: `Uniones ${j.group}: un único tornillo axial no impide el giro de la pieza alrededor del tornillo. Se recomiendan escuadras.`,
          refs: [],
        });
      }
    }
  }

  // --------------------------------------------------------- extremos de pieza
  for (const m of members) {
    const p = prof(m.profileId);
    m.ends.forEach((e, idx) => {
      if (e.kind === 'nivelador') {
        const lev = findBySeries(cat, 'nivelador', p);
        const { thread } = axialThread(p);
        if (!lev) warnings.push({ severity: 'advertencia', code: 'sin-nivelador', message: `No hay pata niveladora compatible con la serie ${p.series}.`, refs: [m.id] });
        else {
          if (lev.thread !== thread) warnings.push({ severity: 'advertencia', code: 'nivelador-rosca', message: `${m.id}: nivelador ${lev.thread} vs rosca axial ${thread}.`, refs: [m.id] });
          hardware.push({ itemId: lev.id, qty: 1, jointId: null, reason: `Nivelador ${m.id}` });
          tapEnd(m, idx as 0 | 1, lev.thread ?? thread, 20, '', `Rosca ${lev.thread ?? thread} para pata niveladora`, [0, 0]);
        }
      }
      if (e.kind === 'tapon') {
        const cap = cat.components.find((c) => c.category === 'tapa' && c.id === `tapa-${p.nominal}`) ?? null;
        if (!cap) warnOnce(`cap-${p.nominal}`, { severity: 'advertencia', code: 'sin-tapa', message: `No hay tapa/tapón ${p.nominal} en el catálogo.`, refs: [] });
        else hardware.push({ itemId: cap.id, qty: 1, jointId: null, reason: `Tapón-pie ${m.id}` });
      }
      if (e.cap) {
        const cap = cat.components.find((c) => c.category === 'tapa' && c.id === `tapa-${p.nominal}`) ?? null;
        if (!cap) warnOnce(`cap-${p.nominal}`, { severity: 'advertencia', code: 'sin-tapa', message: `No hay tapa terminal ${p.nominal} en el catálogo.`, refs: [] });
        else hardware.push({ itemId: cap.id, qty: 1, jointId: null, reason: `Tapa ${m.id} extremo ${idx === 0 ? 'A' : 'B'}` });
      }
    });
  }

  // ---------------------------------------------------------- cubreranuras
  if (finishing.slotCovers) {
    const perSystem = new Map<string, number>();
    for (const m of members) {
      const p = prof(m.profileId);
      const ext = sectionExtents(m, p);
      let slotLen = 0;
      for (const fa of (['x', 'y', 'z'] as Axis[]).filter((x) => x !== m.axis)) {
        const other = otherAxis(m.axis, fa);
        const slotsOnFace = Math.max(1, Math.round(ext[other] / p.module));
        for (const sg of [-1, 1]) {
          const plane = m.start[axisIndex(fa)] + (sg * ext[fa]) / 2;
          const covered = panels.some((pn) => (sg > 0 ? Math.abs(pn.min[axisIndex(fa)] - plane) < 0.01 : Math.abs(pn.min[axisIndex(fa)] + pn.size[axisIndex(fa)] - plane) < 0.01));
          if (!covered) slotLen += slotsOnFace * m.length;
        }
      }
      const item = findBySeries(cat, 'cubreranura', p);
      if (item) perSystem.set(item.id, (perSystem.get(item.id) ?? 0) + slotLen / 1000);
    }
    for (const [id, meters] of perSystem) hardware.push({ itemId: id, qty: Math.round(meters * 100) / 100, jointId: null, reason: 'Cubreranuras en caras no cubiertas por la tabla (aprox.: no descuenta escuadras ni uniones)' });
  }

  // ---------------------------------------------------- fijaciones del tablero
  if (finishing.tabletopFixings && panels.length) {
    const pn = panels[0];
    for (const m of members) {
      const p = prof(m.profileId);
      const top = m.start[2] + sectionExtents(m, p).z / 2;
      if (Math.abs(top - pn.min[2]) > 0.01 || m.axis === 'z') continue;
      const n = m.role === 'larguero-superior' ? Math.max(2, Math.round(m.length / 400)) : 1;
      const item = findBySeries(cat, 'fijacion-tablero', p);
      if (item) hardware.push({ itemId: item.id, qty: n, jointId: null, reason: `Fijación de tabla sobre ${m.id}` });
    }
  }

  // ------------------------------------------ rincones en L sin unión directa
  // Dos piezas perpendiculares que se tocan formando un rincón (p.ej. la pata y
  // el travesaño lateral que pasa por encima): admiten escuadra aunque no estén
  // unidas entre sí. Vienen vacíos; se colocan con la herramienta Escuadras.
  const joined = new Set(joints.flatMap((j) => [`${j.a}|${j.b}`, `${j.b}|${j.a}`]));
  const seenCorners = new Set<string>();
  for (const P of members) {
    const pP = prof(P.profileId);
    const extP = sectionExtents(P, pP);
    const pi = axisIndex(P.axis);
    for (const endIdx of [0, 1] as const) {
      const endPos = P.start[pi] + (endIdx ? P.length : 0);
      const endDir = endIdx ? 1 : -1;
      for (const Q of members) {
        if (Q.key === P.key || Q.axis === P.axis || joined.has(`${P.key}|${Q.key}`)) continue;
        const pQ = prof(Q.profileId);
        const extQ = sectionExtents(Q, pQ);
        // Q queda más allá del extremo de P, con su cara apoyada en ese plano
        if (Math.abs(Q.start[pi] - endDir * (extQ[P.axis] / 2) - endPos) > 0.6) continue;
        const qi = axisIndex(Q.axis);
        const s = Math.sign(Q.start[qi] + Q.length / 2 - P.start[qi]) || 1;
        const face = P.start[qi] + (s * extP[Q.axis]) / 2;
        const nearEnd = s > 0 ? Q.start[qi] : Q.start[qi] + Q.length;
        if (Math.abs(nearEnd - face) > 0.6) continue;
        const t = otherAxis(P.axis, Q.axis);
        const ti = axisIndex(t);
        const ov = Math.min(P.start[ti] + extP[t] / 2, Q.start[ti] + extQ[t] / 2) - Math.max(P.start[ti] - extP[t] / 2, Q.start[ti] - extQ[t] / 2);
        if (ov < 10) continue;
        const brType: 'interna' | 'exterior' = 'interna';
        const item = findBracket(cat, pP, brType);
        if (!item) continue;
        const L = 31.5 * (Math.min(pP.module, pQ.module) / 40);
        if (P.length < L || Q.length < L) continue;
        const pair = [P.key, Q.key].sort().join('|');
        if (seenCorners.has(pair)) continue;
        seenCorners.add(pair);
        const key = `esq:${P.key}|${Q.key}|${endIdx}`;
        const spec = overrides[key];
        const used = !!spec?.bracketSides?.includes(s);
        const point: Vec3 = [...P.start];
        point[pi] = endPos;
        const direction: Vec3 = [0, 0, 0];
        direction[pi] = endDir;
        brackets.push({ jointId: `${P.id}-${Q.id}`, jointKey: key, side: s, type: (spec?.bracketType as 'interna' | 'exterior') ?? brType, itemId: item.id, used, a: Q.key, b: P.key, point, direction, label: `Rincón ${P.id} – ${Q.id}` });
        if (used) hardware.push({ itemId: item.id, qty: 1, jointId: null, reason: `Escuadra en rincón ${P.id}–${Q.id}` });
      }
    }
  }

  return { hardware, screws, brackets, warnings, notes };
}

/**
 * Firma de mecanizado invariante a la orientación física de la pieza: una
 * pieza puede darse vuelta de punta (A↔B) o girarse sobre su eje, por lo que
 * piezas espejadas (p.ej. larguero delantero y trasero) son la misma marca.
 */
/** Choques entre perforaciones dentro de una misma pieza (tornillos que se cruzan). */
export function checkInterference(members: Member[], warnings: Warning[]) {
  for (const m of members) {
    const holes = m.machining.filter((h) => h.kind === 'perforacion-pasante');
    for (let i = 0; i < holes.length; i++) {
      for (let k = i + 1; k < holes.length; k++) {
        const h1 = holes[i];
        const h2 = holes[k];
        const gap = Math.abs(h1.position - h2.position);
        const minGap = (h1.diameter + h2.diameter) / 2 + 2;
        if (gap >= minGap) continue;
        if (h1.axis !== h2.axis) {
          warnings.push({
            severity: 'error',
            code: 'interferencia-perforaciones',
            message: `${m.id}: las perforaciones de ${h1.jointId} (eje ${h1.axis}) y ${h2.jointId} (eje ${h2.axis}) se cruzan a ${h1.position.toFixed(1)} mm del extremo A: los tornillos colisionan dentro del perfil. Desplazar una de las piezas ≥ ${minGap.toFixed(1)} mm o cambiar el método de unión.`,
            refs: [m.id, h1.jointId, h2.jointId],
          });
        } else if (h1.face !== h2.face) {
          warnings.push({
            severity: 'error',
            code: 'tornillos-enfrentados',
            message: `${m.id}: dos tornillos pasantes enfrentados (${h1.jointId}, ${h2.jointId}) en la misma posición: no pueden atravesar ambos el perfil.`,
            refs: [m.id, h1.jointId, h2.jointId],
          });
        }
      }
    }
  }

}

export const CORNER_THREAD = 'M5';

/** Puntos de fijación axial de la sección (centro de cada celda y, si existen, esquinas). */
export function borePositions(p: ProfileModel): { uv: [number, number]; kind: 'centro' | 'esquina'; label: string }[] {
  const out: { uv: [number, number]; kind: 'centro' | 'esquina'; label: string }[] = [];
  const wi = Math.min(p.slot.innerWidth, p.module * 0.8);
  const off = (p.module / 2 + wi / 2) / 2;
  cellCenters(p).forEach(([u, v], i) => {
    const cell = cellCenters(p).length > 1 ? ` celda ${i + 1}` : '';
    if (p.axial.centerBore) out.push({ uv: [u, v], kind: 'centro', label: `Centro${cell}` });
    if (p.axial.cornerBores) {
      const names = ['esquina ↙', 'esquina ↘', 'esquina ↖', 'esquina ↗'];
      let k = 0;
      for (const sv of [-1, 1]) for (const su of [-1, 1]) out.push({ uv: [u + su * off, v + sv * off], kind: 'esquina', label: `${names[k++]}${cell}` });
    }
  });
  return out;
}

export function machiningSignature(m: Member, p: ProfileModel): string {
  const square = Math.abs(p.width - p.height) < 0.01;
  const variants: string[] = [];
  for (const reversed of [false, true]) {
    const holes = m.machining.map((h) => ({ ...h, position: reversed ? m.length - h.position : h.position, face: h.kind === 'roscado-extremo' ? (reversed ? (h.face === 'A' ? 'B' : 'A') : h.face) : '' }));
    holes.sort((a, b) => a.position - b.position || a.kind.localeCompare(b.kind));
    const cls = new Map<string, string>();
    const axisClass = (ax: Axis | null) => {
      if (!ax || ax === m.axis) return 'ax';
      if (!square) return ax === m.widthAxis ? 'w' : 'h';
      if (!cls.has(ax)) cls.set(ax, cls.size === 0 ? 'a' : 'b');
      return cls.get(ax)!;
    };
    variants.push(holes.map((h) => `${h.kind}|${h.face}|${axisClass(h.axis)}|${h.position.toFixed(1)}|${Math.abs(h.offset).toFixed(1)}|${h.diameter}|${h.thread ?? ''}|${h.depth}`).join(';'));
  }
  return variants.sort()[0];
}
