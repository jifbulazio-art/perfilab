import type { Axis, Catalog, JointSpec, Member, MemberEnd, MemberRole, Panel, PanelLook, ProfileModel, Vec3, Warning } from '../domain/types';
import { sectionExtents } from '../domain/geometry';
import type { GenerateContext, GeneratedStructure, ParamGroup, Typology } from './types';

// ============================================================================
// Generador de bastidor rectangular: escritorios, mesas, bancos, mesadas.
// Todas las longitudes de corte se derivan de las dimensiones generales, de
// las secciones reales de los perfiles del catálogo y del tipo de ensamble.
// ============================================================================

export type Orientation = 'canto' | 'plano';

export interface RectParams {
  width: number;
  depth: number;
  height: number;
  topEnabled: boolean;
  topThickness: number;
  topMaterial: string;
  topColor: string;
  /** apoyada: sobre el bastidor · calada: encastrada en las ranuras */
  topMount: 'apoyada' | 'calada';
  insetAlign: 'enrasada' | 'centrada';
  insetTopOffset: number;
  tongueClearance: number;
  tongueDepth: number;
  topFace: 'fabrica' | 'chapa' | 'melamina';
  topFaceSpecies: string;
  topEdge: 'visible' | 'tapacanto-madera' | 'tapacanto-melamina';
  topEdgeSpecies: string;
  topEdgeColor: string;
  /** acabado superficial de la madera (laca / barniz) */
  topCoat?: 'ninguno' | 'mate' | 'satinado' | 'brillante';
  /** redondeo de las aristas de la tabla (mm); 0 = canto vivo */
  topEdgeRadius: number;
  overhangSides: number;
  overhangFront: number;
  overhangBack: number;
  levelers: boolean;
  levelerHeight: number;
  /** pie de las patas: nivelador roscado, tapón plástico encastrado o nada */
  footType: 'nivelador' | 'tapon' | 'ninguno';
  footCapHeight: number;
  capColor: string;
  assembly: 'A' | 'B' | 'C';
  profiles: { legs: string; rails: string; cross: string; lower: string };
  orientation: { rails: Orientation; cross: Orientation; lower: Orientation };
  legCount: 4 | 6;
  legInset: number;
  crossEndInset: number;
  crossIntermediate: number;
  lower: {
    rear: boolean;
    rearHeight: number;
    front: boolean;
    frontHeight: number;
    sides: boolean;
    sidesHeight: number;
  };
  joints: { legRail: JointSpec; crossRail: JointSpec; lowerLeg: JointSpec };
  finish: 'natural' | 'anodizado' | 'anodizado-negro' | 'pintado';
  profileColor: string;
  /** los extremos cortados llevan el mismo acabado (pintados después de cortar) */
  cutEndsFinished: boolean;
  endCaps: boolean;
  slotCovers: boolean;
  tabletopFixings: boolean;
  diagonals: boolean;
  /** vidrio / acrílico apoyado: tipo de apoyo de goma */
  glassSupport: 'acceso' | 'ranura' | 'adhesivo';
  /** apoyos también en el medio de los largueros (y sobre travesaños intermedios) */
  glassMidSupports: boolean;
  /** cuánto sobresale el tope encastrado en el agujero de acceso (mm) */
  glassGap: number;
  /** vidrio calado con burlete en la ranura */
  glassGasket: boolean;
}

/** Materiales transparentes (por id): vidrio y acrílico. */
/** vidrio, espejo o acrílico: sin opciones de madera / melamina / tapacanto */
export const isGlassMaterial = (id: unknown) => /^vidrio|^espejo|acrilico/.test(String(id ?? ''));

const P4040 = '4040-aluar-cncshop';
/** muebles livianos (mesa ratona, auxiliar): con 20-20 alcanza */
const P2020 = '2020-generico';
const LIGHT = { profiles: { legs: P2020, rails: P2020, cross: P2020, lower: P2020 } };

export function rectDefaults(over: Partial<RectParams> = {}): RectParams {
  const base: RectParams = {
    width: 1500,
    depth: 700,
    height: 750,
    topEnabled: true,
    topThickness: 25,
    topMaterial: 'mdf',
    topColor: '#c9b79c',
    topMount: 'apoyada',
    insetAlign: 'enrasada',
    insetTopOffset: 0,
    tongueClearance: 0.5,
    tongueDepth: 8,
    topFace: 'fabrica',
    topFaceSpecies: 'roble',
    topEdge: 'visible',
    topEdgeSpecies: 'roble',
    topEdgeColor: '#1e1f22',
    topCoat: 'ninguno',
    topEdgeRadius: 2,
    overhangSides: 0,
    overhangFront: 0,
    overhangBack: 0,
    levelers: true,
    levelerHeight: 10,
    footType: 'nivelador',
    footCapHeight: 4,
    capColor: '#1c1d20',
    assembly: 'A',
    profiles: { legs: P4040, rails: P4040, cross: P4040, lower: P4040 },
    orientation: { rails: 'canto', cross: 'canto', lower: 'canto' },
    legCount: 4,
    legInset: 0,
    crossEndInset: 0,
    crossIntermediate: 1,
    lower: { rear: false, rearHeight: 120, front: false, frontHeight: 120, sides: false, sidesHeight: 120 },
    joints: {
      legRail: { method: 'tornillo-axial', bracketType: 'interna', bracketCount: 2 },
      crossRail: { method: 'tornillo-axial', bracketType: 'interna', bracketCount: 1 },
      lowerLeg: { method: 'tornillo-axial', bracketType: 'interna', bracketCount: 1 },
    },
    finish: 'natural',
    profileColor: '#1e1f22',
    cutEndsFinished: false,
    endCaps: false,
    slotCovers: false,
    tabletopFixings: true,
    diagonals: false,
    glassSupport: 'acceso',
    glassMidSupports: true,
    glassGap: 3,
    glassGasket: true,
  };
  return { ...base, ...over, profiles: { ...base.profiles, ...over.profiles }, orientation: { ...base.orientation, ...over.orientation }, lower: { ...base.lower, ...over.lower }, joints: { ...base.joints, ...over.joints } };
}

function hWidthAxis(axis: Axis, o: Orientation): Axis {
  // canto: la ALTURA del perfil queda vertical → el ancho queda horizontal
  const horizontalOther: Axis = axis === 'x' ? 'y' : 'x';
  return o === 'canto' ? horizontalOther : 'z';
}

const end = (kind: MemberEnd['kind'], caps: boolean): MemberEnd => ({ kind, cap: caps && kind === 'libre', covered: kind === 'oculto' });

export function generateRectFrame(raw: Record<string, unknown>, catalog: Catalog, ctx: GenerateContext = {}): GeneratedStructure {
  const p = rectDefaults(raw as Partial<RectParams>);
  const warnings: Warning[] = [];
  const notes: string[] = [];
  const prof = (id: string): ProfileModel => {
    const f = catalog.profiles.find((x) => x.id === id) ?? catalog.profiles.find((x) => x.id === p.profiles.legs) ?? catalog.profiles[0];
    if (f.id !== id) warnings.push({ severity: 'error', code: 'perfil-inexistente', message: `El perfil "${id}" no existe en el catálogo; se usa "${f.name}".`, refs: [] });
    return f;
  };
  const pL = prof(p.profiles.legs);
  const pR = prof(p.profiles.rails || p.profiles.legs);
  const pC = prof(p.profiles.cross || p.profiles.legs);
  const pB = prof(p.profiles.lower || p.profiles.legs);

  // ------------------------------------------------ criterio estético: series
  const series = new Set([pL, pR, pC, pB].map((x) => x.series));
  if (series.size > 1) {
    warnings.push({
      severity: 'advertencia',
      code: 'mezcla-series',
      message: `Se combinan perfiles de distintas series (${[...series].join(' / ')}). Rompe la homogeneidad visual definida como criterio (combinaciones admitidas: 20+20, 40+40).`,
      refs: [],
    });
  }

  const memberCaps = p.endCaps;
  const legsExt = sectionExtents({ axis: 'z', widthAxis: 'x' }, pL);
  const ex = legsExt.x;
  const ey = legsExt.y;
  const railWA = hWidthAxis('x', p.orientation.rails);
  const railExt = sectionExtents({ axis: 'x', widthAxis: railWA }, pR);
  const hR = railExt.z;
  const bR = railExt.y;
  const crossWA = hWidthAxis('y', p.orientation.cross);
  const crossExt = sectionExtents({ axis: 'y', widthAxis: crossWA }, pC);
  const hC = crossExt.z;
  const bC = crossExt.x;
  const lowerWAx = hWidthAxis('x', p.orientation.lower);
  const lowerWAy = hWidthAxis('y', p.orientation.lower);
  const lowerExtX = sectionExtents({ axis: 'x', widthAxis: lowerWAx }, pB);
  const lowerExtY = sectionExtents({ axis: 'y', widthAxis: lowerWAy }, pB);

  const x0 = p.overhangSides;
  const Wf = p.width - 2 * p.overhangSides;
  const y0 = p.overhangFront;
  const Df = p.depth - p.overhangFront - p.overhangBack;
  const inset = p.topEnabled && p.topMount === 'calada';
  const glass = p.topEnabled && isGlassMaterial(p.topMaterial);
  const padH = glass && !inset ? (p.glassSupport === 'ranura' ? 5 : p.glassSupport === 'adhesivo' ? 2 : Math.max(0.5, p.glassGap)) : 0;
  const topT = p.topEnabled && !inset ? p.topThickness : 0;
  const zTop = p.height - topT - padH;
  // compatibilidad: proyectos viejos sólo tenían 'levelers'
  const foot: RectParams['footType'] = (raw as Partial<RectParams>).footType ?? (p.levelers ? 'nivelador' : 'ninguno');
  const zFloor = foot === 'nivelador' ? p.levelerHeight : foot === 'tapon' ? p.footCapHeight : 0;

  if (p.assembly === 'C') {
    warnings.push({ severity: 'info', code: 'config-c-pendiente', message: 'Configuración C (estructura personalizada) pendiente de implementación: se genera la configuración A.', refs: [] });
  }
  const A = p.assembly !== 'B';

  // ---------------------------------------------------------------- patas
  const legXs: number[] = [x0 + p.legInset + ex / 2, x0 + Wf - p.legInset - ex / 2];
  if (p.legCount === 6) legXs.splice(1, 0, x0 + Wf / 2);
  const legYFront = y0 + ey / 2;
  const legYBack = y0 + Df - ey / 2;
  const legTop = A ? zTop - hR : zTop;
  const legLen = legTop - zFloor;

  const members: GeneratedStructure['members'] = [];
  const joints: GeneratedStructure['joints'] = [];
  const add = (m: Omit<Member, 'id' | 'machining' | 'ends'> & { ends?: [MemberEnd, MemberEnd] }) => {
    members.push({ ends: [end('tope', memberCaps), end('tope', memberCaps)], ...m });
  };
  const legKey = (side: 'F' | 'T', i: number) => `pata-${side}${i + 1}`;
  const legLabel = (side: 'F' | 'T', i: number) => {
    const pos = legXs.length === 4 ? '' : i === 0 ? 'izquierda' : i === legXs.length - 1 ? 'derecha' : 'central';
    const names = i === 0 ? 'izquierda' : i === legXs.length - 1 ? 'derecha' : 'central';
    return `Pata ${side === 'F' ? 'delantera' : 'trasera'} ${pos || names}`;
  };

  const legBottomEnd: MemberEnd = foot === 'nivelador' ? { kind: 'nivelador', cap: false, covered: false } : foot === 'tapon' ? { kind: 'tapon', cap: false, covered: false } : end('libre', memberCaps);
  const legTopEnd: MemberEnd = A ? end('tope', false) : { kind: 'oculto', cap: false, covered: true };

  legXs.forEach((lx, i) => {
    for (const side of ['F', 'T'] as const) {
      add({
        key: legKey(side, i),
        role: 'pata',
        label: legLabel(side, i),
        profileId: pL.id,
        axis: 'z',
        start: [lx, side === 'F' ? legYFront : legYBack, zFloor],
        length: legLen,
        widthAxis: 'x',
        optional: false,
        group: 'Patas',
        ends: [legBottomEnd, legTopEnd],
      });
    }
  });

  const zc = (h: number) => zTop - h / 2;
  const legRailSpec = p.joints.legRail;
  const crossSpec = p.joints.crossRail;
  const lowerSpec = p.joints.lowerLeg;

  // ------------------------------------------------- largueros superiores
  if (A) {
    for (const side of ['F', 'T'] as const) {
      const key = `larguero-sup-${side}`;
      add({
        key,
        role: 'larguero-superior',
        label: `Larguero superior ${side === 'F' ? 'delantero' : 'trasero'}`,
        profileId: pR.id,
        axis: 'x',
        start: [x0, side === 'F' ? y0 + bR / 2 : y0 + Df - bR / 2, zc(hR)],
        length: Wf,
        widthAxis: railWA,
        optional: false,
        group: 'Bastidor superior',
        ends: [end('libre', memberCaps), end('libre', memberCaps)],
      });
      legXs.forEach((lx, i) => {
        joints.push({
          key: `j-${legKey(side, i)}-${key}`,
          group: 'pata-larguero',
          label: `Pata → larguero (${side === 'F' ? 'del.' : 'tras.'} ${i + 1})`,
          a: key,
          b: legKey(side, i),
          bEnd: 1,
          direction: [0, 0, 1],
          point: [lx, side === 'F' ? legYFront : legYBack, legTop],
          spec: { ...legRailSpec },
        });
      });
    }
  } else {
    // B: largueros entre patas (un tramo por vano)
    for (const side of ['F', 'T'] as const) {
      for (let i = 0; i < legXs.length - 1; i++) {
        const xa = legXs[i] + ex / 2;
        const xb = legXs[i + 1] - ex / 2;
        const key = `larguero-sup-${side}${legXs.length > 2 ? i + 1 : ''}`;
        add({
          key,
          role: 'larguero-superior',
          label: `Larguero superior ${side === 'F' ? 'delantero' : 'trasero'}${legXs.length > 2 ? ` tramo ${i + 1}` : ''}`,
          profileId: pR.id,
          axis: 'x',
          start: [xa, side === 'F' ? y0 + bR / 2 : y0 + Df - bR / 2, zc(hR)],
          length: xb - xa,
          widthAxis: railWA,
          optional: false,
          group: 'Bastidor superior',
        });
        const legY = side === 'F' ? legYFront : legYBack;
        joints.push({ key: `j-${key}-a`, group: 'pata-larguero', label: `Larguero → pata`, a: legKey(side, i), b: key, bEnd: 0, direction: [-1, 0, 0], point: [xa, legY, zc(hR)], spec: { ...legRailSpec } });
        joints.push({ key: `j-${key}-b`, group: 'pata-larguero', label: `Larguero → pata`, a: legKey(side, i + 1), b: key, bEnd: 1, direction: [1, 0, 0], point: [xb, legY, zc(hR)], spec: { ...legRailSpec } });
      }
    }
    if (p.legInset > 0) {
      warnings.push({ severity: 'info', code: 'b-retranqueo', message: `En configuración B el bastidor termina en las patas: la tabla queda en voladizo ${p.legInset + p.overhangSides} mm a cada lado.`, refs: [] });
    }
  }

  // ------------------------------------------------ travesaños superiores
  const crossXs: { x: number; kind: 'extremo' | 'intermedio' }[] = [];
  if (A) {
    const xl = x0 + p.crossEndInset + bC / 2;
    const xr = x0 + Wf - p.crossEndInset - bC / 2;
    crossXs.push({ x: xl, kind: 'extremo' });
    for (let k = 1; k <= p.crossIntermediate; k++) crossXs.push({ x: xl + ((xr - xl) * k) / (p.crossIntermediate + 1), kind: 'intermedio' });
    crossXs.push({ x: xr, kind: 'extremo' });
  } else {
    // B: travesaños laterales entre patas + intermedios entre largueros
    for (const lx of [legXs[0], legXs[legXs.length - 1]]) crossXs.push({ x: lx, kind: 'extremo' });
    const xl = legXs[0];
    const xr = legXs[legXs.length - 1];
    for (let k = 1; k <= p.crossIntermediate; k++) crossXs.push({ x: xl + ((xr - xl) * k) / (p.crossIntermediate + 1), kind: 'intermedio' });
    crossXs.sort((a, b) => a.x - b.x);
  }

  {
    const xsSorted = crossXs.map((c) => c.x).sort((u, v) => u - v);
    let maxBay = 0;
    for (let i = 0; i < xsSorted.length - 1; i++) maxBay = Math.max(maxBay, xsSorted[i + 1] - xsSorted[i]);
    if (p.topEnabled && maxBay > 800) {
      const need = Math.ceil((xsSorted[xsSorted.length - 1] - xsSorted[0]) / 750) - 1;
      warnings.push({ severity: 'info', code: 'vano-largo', message: `Hay un vano de ${Math.round(maxBay)} mm entre travesaños superiores: se recomienda${need > p.crossIntermediate ? ` usar ${need} travesaño(s) intermedio(s)` : ' agregar un travesaño intermedio'} para que la tabla no flexe (Refuerzos).`, refs: [] });
    }
  }
  crossXs.forEach((c, i) => {
    const key = `travesano-sup-${i + 1}`;
    const legIdx = !A ? legXs.findIndex((lx) => Math.abs(lx - c.x) < 0.5) : -1;
    const betweenLegs = legIdx >= 0;
    const ya = betweenLegs ? y0 + ey : y0 + bR;
    const yb = betweenLegs ? y0 + Df - ey : y0 + Df - bR;
    const label = c.kind === 'extremo' ? `Travesaño superior ${c.x < x0 + Wf / 2 ? 'izquierdo' : 'derecho'}` : `Travesaño superior intermedio${crossXs.filter((q) => q.kind === 'intermedio').length > 1 ? ` ${i}` : ''}`;
    add({
      key,
      role: 'travesano-superior',
      label,
      profileId: pC.id,
      axis: 'y',
      start: [c.x, ya, zc(hC)],
      length: yb - ya,
      widthAxis: crossWA,
      optional: false,
      group: 'Bastidor superior',
    });
    if (betweenLegs) {
      joints.push({ key: `j-${key}-a`, group: 'travesano-pata', label: 'Travesaño → pata', a: legKey('F', legIdx), b: key, bEnd: 0, direction: [0, -1, 0], point: [c.x, ya, zc(hC)], spec: { ...legRailSpec } });
      joints.push({ key: `j-${key}-b`, group: 'travesano-pata', label: 'Travesaño → pata', a: legKey('T', legIdx), b: key, bEnd: 1, direction: [0, 1, 0], point: [c.x, yb, zc(hC)], spec: { ...legRailSpec } });
    } else {
      const railAt = (side: 'F' | 'T') => {
        if (A) return `larguero-sup-${side}`;
        const seg = legXs.findIndex((lx, k) => k < legXs.length - 1 && c.x > lx && c.x < legXs[k + 1]);
        return `larguero-sup-${side}${legXs.length > 2 ? seg + 1 : ''}`;
      };
      // justo sobre una pata, el tornillo del travesaño cruzaría al de la pata dentro del larguero:
      // ahí el travesaño va con escuadras (como se arma de verdad)
      const overLeg = A && crossSpec.method === 'tornillo-axial' && legRailSpec.method === 'tornillo-axial' && legXs.some((lx) => Math.abs(lx - c.x) < 12);
      const cs: JointSpec = overLeg ? { ...crossSpec, method: 'solo-escuadras', bracketType: crossSpec.bracketType === 'ninguna' ? 'interna' : crossSpec.bracketType, bracketCount: Math.max(1, crossSpec.bracketCount) } : { ...crossSpec };
      joints.push({ key: `j-${key}-a`, group: 'travesano-larguero', label: 'Travesaño → larguero del.', a: railAt('F'), b: key, bEnd: 0, direction: [0, -1, 0], point: [c.x, ya, zc(hC)], spec: { ...cs } });
      joints.push({ key: `j-${key}-b`, group: 'travesano-larguero', label: 'Travesaño → larguero tras.', a: railAt('T'), b: key, bEnd: 1, direction: [0, 1, 0], point: [c.x, yb, zc(hC)], spec: { ...cs } });
    }
  });

  // ------------------------------------------------------ refuerzos inferiores
  const lowerZ = (h: number, ext: number) => zFloor > h ? zFloor + ext / 2 : h + ext / 2;
  const checkLowerHeight = (name: string, h: number, ext: number) => {
    if (h < zFloor) warnings.push({ severity: 'advertencia', code: 'altura-inferior', message: `${name}: la altura (${h} mm) es menor que la base de la pata (${zFloor} mm).`, refs: [] });
    if (h + ext > legTop) warnings.push({ severity: 'error', code: 'altura-inferior', message: `${name}: la altura (${h} mm) + sección (${ext} mm) supera el extremo superior de la pata.`, refs: [] });
  };
  // dos tornillos axiales que entran a la misma pata a la misma altura (por caras distintas) se
  // cruzan o se tapan: el segundo va con escuadras (el primero, la pieza que se arma antes, sigue atornillado)
  const lowerSpecAt = (leg: string, z: number): JointSpec => {
    const clash = lowerSpec.method === 'tornillo-axial' && joints.some((j) => j.a === leg && j.group === 'refuerzo-pata' && j.spec.method === 'tornillo-axial' && Math.abs(j.point[2] - z) < 12);
    return clash ? { ...lowerSpec, method: 'solo-escuadras', bracketType: lowerSpec.bracketType === 'ninguna' ? 'interna' : lowerSpec.bracketType, bracketCount: Math.max(1, lowerSpec.bracketCount) } : { ...lowerSpec };
  };
  const addLowerX = (side: 'F' | 'T', enabled: boolean, h: number) => {
    if (!enabled) return;
    const ext = lowerExtX.z;
    checkLowerHeight(`Larguero inferior ${side === 'F' ? 'delantero' : 'trasero'}`, h, ext);
    for (let i = 0; i < legXs.length - 1; i++) {
      const xa = legXs[i] + ex / 2;
      const xb = legXs[i + 1] - ex / 2;
      const key = `larguero-inf-${side}${legXs.length > 2 ? i + 1 : ''}`;
      const legY = side === 'F' ? legYFront : legYBack;
      const z = lowerZ(h, ext);
      add({
        key,
        role: 'larguero-inferior',
        label: `Larguero inferior ${side === 'F' ? 'delantero' : 'trasero'}${legXs.length > 2 ? ` tramo ${i + 1}` : ''}`,
        profileId: pB.id,
        axis: 'x',
        start: [xa, legY, z],
        length: xb - xa,
        widthAxis: lowerWAx,
        optional: true,
        group: 'Refuerzos inferiores',
      });
      joints.push({ key: `j-${key}-a`, group: 'refuerzo-pata', label: 'Refuerzo → pata', a: legKey(side, i), b: key, bEnd: 0, direction: [-1, 0, 0], point: [xa, legY, z], spec: lowerSpecAt(legKey(side, i), z) });
      joints.push({ key: `j-${key}-b`, group: 'refuerzo-pata', label: 'Refuerzo → pata', a: legKey(side, i + 1), b: key, bEnd: 1, direction: [1, 0, 0], point: [xb, legY, z], spec: lowerSpecAt(legKey(side, i + 1), z) });
    }
  };
  addLowerX('T', p.lower.rear, p.lower.rearHeight);
  addLowerX('F', p.lower.front, p.lower.frontHeight);

  if (p.lower.sides) {
    const ext = lowerExtY.z;
    checkLowerHeight('Travesaños inferiores laterales', p.lower.sidesHeight, ext);
    const idxs = [0, legXs.length - 1];
    idxs.forEach((li, n) => {
      const key = `travesano-inf-${n === 0 ? 'I' : 'D'}`;
      const ya = y0 + ey;
      const yb = y0 + Df - ey;
      const z = lowerZ(p.lower.sidesHeight, ext);
      add({
        key,
        role: 'travesano-inferior',
        label: `Travesaño inferior ${n === 0 ? 'izquierdo' : 'derecho'}`,
        profileId: pB.id,
        axis: 'y',
        start: [legXs[li], ya, z],
        length: yb - ya,
        widthAxis: lowerWAy,
        optional: true,
        group: 'Refuerzos inferiores',
      });
      joints.push({ key: `j-${key}-a`, group: 'refuerzo-pata', label: 'Refuerzo lateral → pata del.', a: legKey('F', li), b: key, bEnd: 0, direction: [0, -1, 0], point: [legXs[li], ya, z], spec: lowerSpecAt(legKey('F', li), z) });
      joints.push({ key: `j-${key}-b`, group: 'refuerzo-pata', label: 'Refuerzo lateral → pata tras.', a: legKey('T', li), b: key, bEnd: 1, direction: [0, 1, 0], point: [legXs[li], yb, z], spec: lowerSpecAt(legKey('T', li), z) });
    });
  }

  if (p.diagonals) {
    warnings.push({ severity: 'info', code: 'diagonales-pendiente', message: 'Refuerzos diagonales: pendiente de implementación (requiere cortes a inglete y uniones angulares).', refs: [] });
  }

  // ----------------------------------------------------- validaciones básicas
  if (legLen <= 0) warnings.push({ severity: 'error', code: 'pata-negativa', message: `La altura total no alcanza para la tabla + bastidor + niveladores (longitud de pata = ${legLen.toFixed(1)} mm).`, refs: [] });
  if (Wf <= 2 * ex || Df <= 2 * ey) warnings.push({ severity: 'error', code: 'bastidor-chico', message: 'El bastidor es demasiado chico para la sección de las patas.', refs: [] });
  if (p.overhangSides < 0 || p.overhangFront < 0 || p.overhangBack < 0) warnings.push({ severity: 'advertencia', code: 'voladizo-negativo', message: 'Voladizo negativo: la estructura sobresale de la tabla.', refs: [] });
  if (A && p.crossEndInset === 0 && p.legInset === 0 && Math.abs(bC - ex) < 0.01) {
    notes.push('Los travesaños superiores extremos quedan alineados sobre las patas.');
  }

  const panels: GeneratedStructure['panels'] = [];
  if (p.topEnabled) {
    const mat = catalog.surfaces.find((x) => x.id === p.topMaterial);
    const look = panelLook(p, catalog);
    const T = p.topThickness;
    if (!inset) {
      panels.push({
        id: 'T01',
        key: 'tabla',
        label: `Tabla ${mat?.name ?? ''} ${T} mm`.trim(),
        materialId: p.topMaterial,
        min: [0, 0, zTop + padH] as Vec3,
        size: [p.width, p.depth, T] as Vec3,
        color: look.face.color,
        look,
        inset: null,
        edgeRadius: glass ? 1 : Math.max(0, Math.min(p.topEdgeRadius ?? 2, T / 2 - 0.5)),
      });
    } else {
      // ------------------------------------------------ tabla calada en ranuras
      const g = Math.max(0, p.tongueClearance);
      const slotOf = (prof: ProfileModel, h: number) => {
        // ranura más alta de la cara lateral (cara interior del bastidor)
        const n = Math.max(1, Math.round(h / prof.module));
        return zTop - h + prof.module / 2 + (n - 1) * prof.module;
      };
      const slotZ = slotOf(pR, hR);
      const slotZc = slotOf(pC, hC);
      if (Math.abs(slotZ - slotZc) > 0.5) {
        warnings.push({ severity: 'error', code: 'calado-ranuras-desalineadas', message: `Tabla calada: la ranura de los largueros (z=${slotZ.toFixed(1)}) y la de los travesaños (z=${slotZc.toFixed(1)}) no están a la misma altura. Usar perfiles de igual alto u orientación.`, refs: [] });
      }
      const opening = Math.min(pR.slot.opening, pC.slot.opening);
      // vidrio/acrílico: no se rebaja; entra entero en la ranura (con burlete, 1 mm por lado)
      const glassMax = opening - (p.glassGasket ? 2 : g);
      if (glass && T > glassMax + 0.01) {
        warnings.push({ severity: 'error', code: 'vidrio-no-entra', message: `${mat?.name ?? 'El vidrio'} de ${T} mm no entra en la ranura de ${opening} mm${p.glassGasket ? ' con burlete' : ''}: máximo ${glassMax.toFixed(1)} mm. El vidrio no se puede rebajar; usar menor espesor o apoyarlo sobre el bastidor.`, refs: [] });
      }
      const t = glass ? T : Math.max(0, opening - g);
      const maxDepth = Math.min(pR.slot.innerDepth, pC.slot.innerDepth) - 1;
      const e = Math.min(Math.max(1, p.tongueDepth), maxDepth);
      if (p.tongueDepth > maxDepth) warnings.push({ severity: 'advertencia', code: 'calado-profundidad', message: `Tabla calada: la lengüeta de ${p.tongueDepth} mm supera la profundidad útil de la ranura; se limita a ${e.toFixed(1)} mm.`, refs: [] });
      if (pR.unconfirmed.includes('slot.opening') || pR.unconfirmed.includes('slot.innerDepth')) {
        warnings.push({ severity: 'advertencia', code: 'calado-ranura-sin-confirmar', message: `Tabla calada: el ancho (${opening} mm) y la profundidad de ranura de ${pR.name} no están confirmados por el fabricante. Medir la ranura real antes de calar la tabla.`, refs: [] });
      }
      // la lengüeta SIEMPRE va en la ranura; la tabla se acomoda a eso. Si con su espesor no
      // llega al ras de arriba, queda más abajo (se avisa cuánto espesor haría falta).
      const tb = slotZ - t / 2;
      const want = glass || p.insetAlign === 'centrada' ? slotZ - T / 2 : zTop - Math.max(0, p.insetTopOffset) - T;
      const zb = Math.min(tb, Math.max(tb + t - T, want));
      const rebateBottom = tb - zb;
      const rebateTop = zb + T - (slotZ + t / 2);
      if (!glass && p.insetAlign !== 'centrada' && zb < want - 0.05) {
        const need = zTop - Math.max(0, p.insetTopOffset) - tb;
        warnings.push({
          severity: 'advertencia',
          code: 'calado-no-llega-al-ras',
          message: `Tabla calada: espesor insuficiente para quedar ${p.insetTopOffset > 0 ? `${p.insetTopOffset} mm bajo el ras` : 'al ras'} con la lengüeta en la ranura. Con ${T} mm queda ${(want - zb + Math.max(0, p.insetTopOffset)).toFixed(1)} mm por debajo del ras; hace falta una tabla de ${Math.ceil(need)} mm o más.`,
          refs: [],
        });
      }
      if (!glass && t < 4) warnings.push({ severity: 'advertencia', code: 'calado-lengueta-fina', message: `Tabla calada: la lengüeta queda de ${t.toFixed(1)} mm; es frágil en tableros.`, refs: [] });
      if (p.topEdge !== 'visible') notes.push('Tabla calada: el tapacanto sólo queda a la vista en el borde superior del rebaje; se aplica antes de calar.');

      // vanos entre travesaños superiores
      // divisiones reales: travesaños que siguen existiendo + perfiles agregados entre largueros
      // cada división con su ancho real (un 4080 acostado ocupa 80 mm)
      const xs = [...crossXs.filter((_c, i) => !ctx.removed?.has(`travesano-sup-${i + 1}`)).map((c) => ({ x: c.x, w: bC })), ...(ctx.dividers ?? []).map((d) => (typeof d === 'number' ? { x: d, w: bC } : d))]
        .sort((u, v) => u.x - v.x)
        .filter((d, i, arr) => i === 0 || d.x - arr[i - 1].x > (d.w + arr[i - 1].w) / 2);
      const ya = y0 + bR;
      const yb = y0 + Df - bR;
      const bays: [number, number][] = [];
      for (let i = 0; i < xs.length - 1; i++) bays.push([xs[i].x + xs[i].w / 2, xs[i + 1].x - xs[i + 1].w / 2]);
      if (bays.length > 1) notes.push(`Tabla calada dividida en ${bays.length} piezas por los travesaños intermedios (cada pieza encastra en sus cuatro lados). Con 0 travesaños intermedios queda una sola pieza.`);
      bays.forEach(([xa, xb], i) => {
        const body = { min: [xa + g, ya + g, zb] as Vec3, size: [xb - xa - 2 * g, yb - ya - 2 * g, T] as Vec3 };
        if (body.size[0] <= 0 || body.size[1] <= 0) return;
        const ext = e + g;
        const zt = tb;
        const strips = [
          { min: [body.min[0], ya - e, zt] as Vec3, size: [body.size[0], ext, t] as Vec3 },
          { min: [body.min[0], yb - g, zt] as Vec3, size: [body.size[0], ext, t] as Vec3 },
          // las de los costados llegan hasta las esquinas: lengüeta continua en todo el perímetro
          { min: [xa - e, ya - e, zt] as Vec3, size: [ext, body.size[1] + 2 * ext, t] as Vec3 },
          { min: [xb - g, ya - e, zt] as Vec3, size: [ext, body.size[1] + 2 * ext, t] as Vec3 },
        ];
        const panel: Panel = {
          id: `T${String(i + 1).padStart(2, '0')}`,
          key: bays.length > 1 ? `tabla-${i + 1}` : 'tabla',
          label: `Tabla calada${bays.length > 1 ? ` ${i + 1}/${bays.length}` : ''} ${mat?.name ?? ''} ${T} mm`.trim(),
          materialId: p.topMaterial,
          min: body.min,
          size: body.size,
          color: look.face.color,
          look,
          edgeRadius: Math.max(0, Math.min(p.topEdgeRadius ?? 2, T / 2 - 0.5)),
          inset: { tongueThickness: t, tongueDepth: e, tongueBottom: tb - zb, rebateTop: Math.max(0, rebateTop), rebateBottom: Math.max(0, rebateBottom), cutSize: [body.size[0] + 2 * ext, body.size[1] + 2 * ext], strips },
        };
        panels.push(panel);
      });
      if (p.joints.crossRail.bracketType === 'interna' && p.joints.crossRail.bracketCount > 0) {
        warnings.push({ severity: 'info', code: 'calado-escuadras', message: 'Tabla calada: las escuadras internas travesaño–larguero no pueden ir en la ranura que ocupa la tabla; deben ir en la ranura inferior.', refs: [] });
      }
      notes.push(`Tabla calada: lengüeta perimetral de ${t.toFixed(1)} × ${e.toFixed(1)} mm (rebaje ${Math.max(0, rebateTop).toFixed(1)} mm arriba y ${Math.max(0, rebateBottom).toFixed(1)} mm abajo). Se inserta antes de cerrar el último lado del bastidor.`);
    }
  }

  notes.push(
    A
      ? 'Configuración A: largueros apoyados sobre las patas. La carga vertical se transmite por contacto directo larguero → pata.'
      : 'Configuración B: largueros entre patas. La carga vertical se transmite a través de las uniones mecánicas.',
  );

  return {
    members,
    joints,
    panels,
    warnings,
    notes,
    finishing: { glass: glass ? { mount: inset ? 'calada' : 'apoyada', support: p.glassSupport, mid: p.glassMidSupports, gap: padH, gasket: p.glassGasket } : undefined, endCaps: p.endCaps, slotCovers: p.slotCovers, tabletopFixings: p.tabletopFixings && p.topEnabled && !inset && !glass, levelers: foot !== 'ninguno', levelerHeight: zFloor, finish: p.finish, capColor: p.capColor },
  };
}

// ------------------------------------------------------------ apariencia de la tabla

export const SPECIES: { value: string; label: string; color: string }[] = [
  { value: 'roble', label: 'Roble', color: '#c49a6c' },
  { value: 'nogal', label: 'Nogal', color: '#6b4a32' },
  { value: 'fresno', label: 'Fresno', color: '#d8c3a0' },
  { value: 'pino', label: 'Pino', color: '#e2c08d' },
  { value: 'paraiso', label: 'Paraíso', color: '#a8794e' },
  { value: 'guatambu', label: 'Guatambú', color: '#e6d3ad' },
  { value: 'eucalipto', label: 'Eucalipto', color: '#b9855f' },
  { value: 'cerejeira', label: 'Cerejeira', color: '#b8774b' },
  { value: 'wengue', label: 'Wengue', color: '#2e1f17' },
  { value: 'roble-negro', label: 'Roble teñido negro', color: '#1c1b1a' },
  { value: 'fresno-negro', label: 'Fresno teñido negro', color: '#1a1a1a' },
];
/** Maderas de tablero con la cara de madera a la vista (para ofrecer el acabado). */
const WOOD_FACE_MATERIALS = ['pino', 'paraiso', 'multilaminado-natural'];
export const speciesColor = (s: string | null | undefined) => SPECIES.find((x) => x.value === s)?.color ?? '#c49a6c';

export function panelLook(p: RectParams, catalog: Catalog): PanelLook {
  const mat = catalog.surfaces.find((x) => x.id === p.topMaterial);
  const core = mat?.core ?? 'mdf';
  if (core === 'vidrio' || core === 'acrilico') {
    const c = mat?.color ?? '#dff2ee';
    return { core, coreSpecies: mat?.species ?? null, coreColor: c, plyThickness: 1.5, face: { type: 'natural', species: null, color: c }, edge: { type: 'visible', species: null, color: c } };
  }
  const coreSpecies = mat?.species ?? null;
  const coreColor = mat?.color ?? '#c9b79c';
  let face: PanelLook['face'];
  if (p.topFace === 'chapa') face = { type: 'chapa', species: p.topFaceSpecies, color: speciesColor(p.topFaceSpecies) };
  else if (p.topFace === 'melamina') face = { type: 'melamina', species: null, color: p.topColor };
  else if (mat?.factoryFace === 'fenolico') face = { type: 'fenolico', species: null, color: '#5b3a24' };
  else if (mat?.factoryFace === 'melamina') face = { type: 'melamina', species: null, color: p.topColor || coreColor };
  else face = { type: 'natural', species: coreSpecies, color: core === 'macizo' || core === 'multilaminado' ? speciesColor(coreSpecies) : coreColor };
  const edge: PanelLook['edge'] =
    p.topEdge === 'tapacanto-madera'
      ? { type: 'tapacanto-madera', species: p.topEdgeSpecies, color: speciesColor(p.topEdgeSpecies) }
      : p.topEdge === 'tapacanto-melamina'
        ? { type: 'tapacanto-melamina', species: null, color: p.topEdgeColor }
        : { type: 'visible', species: coreSpecies, color: coreColor };
  // acabado: sólo donde se ve madera (enchapado, madera maciza, multilaminado sin film, tapacanto de madera)
  const woodVisible = face.type === 'chapa' || (face.type === 'natural' && (core === 'macizo' || core === 'multilaminado')) || edge.type === 'tapacanto-madera';
  const coat = woodVisible && p.topCoat && p.topCoat !== 'ninguno' ? p.topCoat : undefined;
  return { core, coreSpecies, coreColor, plyThickness: mat?.plyThickness ?? 1.5, face, edge, ...(coat ? { coat } : {}) };
}

// ------------------------------------------------------------ esquema de UI

const jointFields = (path: string, title: string) => [
  {
    path: `${path}.method`,
    label: `${title}: método`,
    type: 'select' as const,
    options: [
      { value: 'tornillo-axial', label: 'Tornillo pasante → orificio axial' },
      { value: 'solo-escuadras', label: 'Sólo escuadras' },
      { value: 'anclaje-oculto', label: 'Conector de anclaje oculto (pendiente)', disabled: true },
    ],
  },
  {
    path: `${path}.bracketType`,
    label: `${title}: escuadras`,
    type: 'select' as const,
    options: [
      { value: 'interna', label: 'Internas ocultas' },
      { value: 'exterior', label: 'Exteriores reforzadas' },
      { value: 'ninguna', label: 'Sin escuadras' },
    ],
  },
  { path: `${path}.bracketCount`, label: `${title}: escuadras por unión`, type: 'number' as const, min: 0, max: 4, step: 1, unit: 'u', visible: (p: Record<string, unknown>) => (p as unknown as RectParams).joints[path.split('.')[1] as keyof RectParams['joints']].bracketType !== 'ninguna' },
];

const orientationOptions = [
  { value: 'canto', label: 'De canto (altura vertical)' },
  { value: 'plano', label: 'Plano (ancho vertical)' },
];

export const RECT_SCHEMA: ParamGroup[] = [
  {
    id: 'dim',
    title: 'Dimensiones generales',
    fields: [
      { path: 'width', label: 'Ancho', type: 'number', unit: 'mm', min: 200, max: 4000, step: 10 },
      { path: 'depth', label: 'Profundidad', type: 'number', unit: 'mm', min: 150, max: 2000, step: 10 },
      { path: 'height', label: 'Altura total', type: 'number', unit: 'mm', min: 150, max: 1500, step: 5 },
      { path: 'topEnabled', label: 'Superficie de apoyo', type: 'bool' },
      { path: 'topThickness', label: 'Espesor de tabla', type: 'number', unit: 'mm', min: 3, max: 80, step: 1, visible: (p) => !!p.topEnabled },
      {
        path: 'topMount',
        label: 'Montaje de la tabla',
        type: 'select',
        options: [
          { value: 'apoyada', label: 'Apoyada sobre el bastidor' },
          { value: 'calada', label: 'Calada (encastrada en las ranuras)' },
        ],
        visible: (p) => !!p.topEnabled,
      },
      {
        path: 'insetAlign',
        label: 'Posición de la tabla calada',
        type: 'select',
        options: [
          { value: 'enrasada', label: 'Desde el borde superior del perfil' },
          { value: 'centrada', label: 'Centrada en la ranura' },
        ],
        visible: (p) => (!!p.topEnabled && p.topMount === 'calada') && !isGlassMaterial(p.topMaterial),
      },
      { path: 'insetTopOffset', label: 'Hundida respecto del perfil', type: 'number', unit: 'mm', min: 0, max: 40, step: 0.5, visible: (p) => (!!p.topEnabled && p.topMount === 'calada' && p.insetAlign !== 'centrada') && !isGlassMaterial(p.topMaterial), help: '0 = cara superior de la tabla al ras del perfil.' },
      { path: 'tongueDepth', label: 'Penetración en la ranura', type: 'number', unit: 'mm', min: 2, max: 20, step: 0.5, visible: (p) => !!p.topEnabled && p.topMount === 'calada' },
      { path: 'tongueClearance', label: 'Juego de encastre', type: 'number', unit: 'mm', min: 0, max: 3, step: 0.1, visible: (p) => (!!p.topEnabled && p.topMount === 'calada') && !isGlassMaterial(p.topMaterial), help: 'Lengüeta = ancho de ranura − juego.' },
      { visible: (p) => p.topMount !== 'calada', path: 'overhangSides', label: 'Voladizo lateral (c/lado)', type: 'number', unit: 'mm', min: 0, max: 400, step: 5 },
      { visible: (p) => p.topMount !== 'calada', path: 'overhangFront', label: 'Voladizo frontal', type: 'number', unit: 'mm', min: 0, max: 400, step: 5 },
      { visible: (p) => p.topMount !== 'calada', path: 'overhangBack', label: 'Voladizo trasero', type: 'number', unit: 'mm', min: 0, max: 400, step: 5 },
      {
        path: 'footType',
        label: 'Pie de las patas',
        type: 'select',
        options: [
          { value: 'nivelador', label: 'Nivelador roscado (regulable)' },
          { value: 'tapon', label: 'Tapón plástico encastrado' },
          { value: 'ninguno', label: 'Sin pie (perfil al piso)' },
        ],
      },
      { path: 'levelerHeight', label: 'Altura efectiva nivelador', type: 'number', unit: 'mm', min: 0, max: 60, step: 1, visible: (p) => (p.footType ?? (p.levelers ? 'nivelador' : 'ninguno')) === 'nivelador', help: 'Separación de la estructura respecto del suelo.' },
      { path: 'footCapHeight', label: 'Espesor del tapón', type: 'number', unit: 'mm', min: 1, max: 15, step: 0.5, visible: (p) => p.footType === 'tapon', help: 'Lo que el tapón separa al perfil del piso.' },
    ],
  },
  {
    id: 'struct',
    title: 'Estructura',
    fields: [
      {
        path: 'assembly',
        label: 'Configuración',
        type: 'select',
        options: [
          { value: 'A', label: 'A · Largueros apoyados sobre patas' },
          { value: 'B', label: 'B · Largueros entre patas' },
          { value: 'C', label: 'C · Personalizada (pendiente)', disabled: true },
        ],
      },
      { path: 'profiles.legs', label: 'Perfil patas', type: 'profile' },
      { path: 'profiles.rails', label: 'Perfil largueros', type: 'profile' },
      { path: 'orientation.rails', label: 'Orientación largueros', type: 'select', options: orientationOptions },
      { path: 'profiles.cross', label: 'Perfil travesaños', type: 'profile' },
      { path: 'orientation.cross', label: 'Orientación travesaños', type: 'select', options: orientationOptions },
      {
        path: 'legCount',
        label: 'Cantidad de patas',
        type: 'select',
        options: [
          { value: 4, label: '4 patas' },
          { value: 6, label: '6 patas (apoyo central)' },
        ],
      },
      { path: 'legInset', label: 'Retranqueo de patas (desde el extremo)', type: 'number', unit: 'mm', min: 0, max: 600, step: 5 },
      { path: 'crossEndInset', label: 'Retranqueo travesaños extremos', type: 'number', unit: 'mm', min: 0, max: 600, step: 5, visible: (p) => p.assembly !== 'B', help: 'Desplaza los travesaños extremos hacia el centro (evita interferencias con la unión pata-larguero).' },
    ],
  },
  {
    id: 'lower',
    title: 'Refuerzos',
    fields: [
      { path: 'crossIntermediate', label: 'Travesaños superiores intermedios', type: 'number', unit: 'u', min: 0, max: 8, step: 1, help: 'Soporte de la tabla. Recomendado: que ningún vano supere ~750 mm. Si borraste uno a mano, cambiá este valor y vuelve.' },
      { path: 'lower.rear', label: 'Larguero inferior trasero', type: 'bool' },
      { path: 'lower.rearHeight', label: 'Altura (cara inferior)', type: 'number', unit: 'mm', min: 0, max: 1200, step: 5, visible: (p) => !!(p as unknown as RectParams).lower.rear },
      { path: 'lower.sides', label: 'Travesaños inferiores laterales', type: 'bool' },
      { path: 'lower.sidesHeight', label: 'Altura (cara inferior)', type: 'number', unit: 'mm', min: 0, max: 1200, step: 5, visible: (p) => !!(p as unknown as RectParams).lower.sides },
      { path: 'lower.front', label: 'Larguero inferior delantero', type: 'bool', help: 'Desactivado por defecto: frente libre.' },
      { path: 'lower.frontHeight', label: 'Altura (cara inferior)', type: 'number', unit: 'mm', min: 0, max: 1200, step: 5, visible: (p) => !!(p as unknown as RectParams).lower.front },
      { path: 'profiles.lower', label: 'Perfil refuerzos', type: 'profile' },
      { path: 'orientation.lower', label: 'Orientación refuerzos', type: 'select', options: orientationOptions },
      { path: 'diagonals', label: 'Refuerzos diagonales', type: 'bool', pending: 'Pendiente: requiere cortes a inglete y uniones angulares.' },
    ],
  },
  {
    id: 'joints',
    title: 'Uniones (por grupo)',
    fields: [...jointFields('joints.legRail', 'Pata–larguero'), ...jointFields('joints.crossRail', 'Travesaño–larguero'), ...jointFields('joints.lowerLeg', 'Refuerzo–pata')],
  },
  {
    id: 'aesthetic',
    title: 'Terminación',
    fields: [
      {
        path: 'finish',
        label: 'Acabado aluminio',
        type: 'select',
        options: [
          { value: 'natural', label: 'Aluminio natural' },
          { value: 'anodizado', label: 'Anodizado natural' },
          { value: 'anodizado-negro', label: 'Anodizado negro' },
          { value: 'pintado', label: 'Pintado (color a elección)' },
        ],
      },
      { path: 'profileColor', label: 'Color de los perfiles', type: 'color', visible: (p) => p.finish === 'pintado', help: 'Pintura no incluida en el presupuesto: se usa el precio del perfil natural.' },
      { path: 'cutEndsFinished', label: 'Extremos cortados con el mismo acabado', type: 'bool', visible: (p) => !!p.finish && p.finish !== 'natural', help: 'Apagado: en los cortes se ve el aluminio (pintado o anodizado antes de cortar).' },
      { path: 'topMaterial', label: 'Tablero (material)', type: 'surface', visible: (p) => !!p.topEnabled },
      {
        path: 'topFace',
        label: 'Cara de la tabla',
        type: 'select',
        options: [
          { value: 'fabrica', label: 'Como viene (madera / film / melamina)' },
          { value: 'chapa', label: 'Enchapado de madera' },
          { value: 'melamina', label: 'Melamina lisa (color)' },
        ],
        visible: (p) => (!!p.topEnabled) && !isGlassMaterial(p.topMaterial),
      },
      { path: 'topFaceSpecies', label: 'Especie del enchapado', type: 'select', options: SPECIES.map((x) => ({ value: x.value, label: x.label })), visible: (p) => (!!p.topEnabled && p.topFace === 'chapa') && !isGlassMaterial(p.topMaterial) },
      { path: 'topColor', label: 'Color de melamina', type: 'color', visible: (p) => (!!p.topEnabled && p.topFace !== 'chapa') && !isGlassMaterial(p.topMaterial) },
      {
        path: 'topEdge',
        label: 'Cantos',
        type: 'select',
        options: [
          { value: 'visible', label: 'A la vista (se ve el alma / capas)' },
          { value: 'tapacanto-madera', label: 'Tapacanto de madera' },
          { value: 'tapacanto-melamina', label: 'Tapacanto melamínico (color)' },
        ],
        visible: (p) => (!!p.topEnabled) && !isGlassMaterial(p.topMaterial),
      },
      { path: 'topEdgeSpecies', label: 'Especie del tapacanto', type: 'select', options: SPECIES.map((x) => ({ value: x.value, label: x.label })), visible: (p) => (!!p.topEnabled && p.topEdge === 'tapacanto-madera') && !isGlassMaterial(p.topMaterial) },
      { path: 'topEdgeColor', label: 'Color del tapacanto', type: 'color', visible: (p) => (!!p.topEnabled && p.topEdge === 'tapacanto-melamina') && !isGlassMaterial(p.topMaterial) },
      {
        path: 'topCoat',
        label: 'Acabado de la madera',
        type: 'select',
        options: [
          { value: 'ninguno', label: 'Sin acabado (madera cruda)' },
          { value: 'mate', label: 'Laca / barniz mate' },
          { value: 'satinado', label: 'Laca / barniz satinado' },
          { value: 'brillante', label: 'Laca / barniz brillante' },
        ],
        visible: (p) => !!p.topEnabled && !isGlassMaterial(p.topMaterial) && (p.topFace === 'chapa' || p.topEdge === 'tapacanto-madera' || (p.topFace === 'fabrica' && WOOD_FACE_MATERIALS.includes(String(p.topMaterial)))),
        help: 'Terminación superficial sobre la madera (enchapado, maciza o tapacanto de madera). No cambia en melamina ni fenólico.',
      },
      {
        path: 'glassSupport',
        label: 'Apoyo del vidrio',
        type: 'select',
        options: [
          { value: 'acceso', label: 'Tope de goma encastrado en el agujero del tornillo' },
          { value: 'ranura', label: 'Tope de goma roscado en la ranura (tuerca en T)' },
          { value: 'adhesivo', label: 'Almohadilla autoadhesiva transparente' },
        ],
        visible: (p) => !!p.topEnabled && p.topMount !== 'calada' && isGlassMaterial(p.topMaterial),
        help: 'El vidrio no puede apoyar directo sobre el aluminio.',
      },
      { path: 'glassGap', label: 'Altura del tope sobre el perfil', type: 'number', unit: 'mm', min: 1, max: 10, step: 0.5, visible: (p) => !!p.topEnabled && p.topMount !== 'calada' && isGlassMaterial(p.topMaterial) && (p.glassSupport ?? 'acceso') === 'acceso' },
      { path: 'glassMidSupports', label: 'Apoyos también en el medio de los largueros', type: 'bool', visible: (p) => !!p.topEnabled && p.topMount !== 'calada' && isGlassMaterial(p.topMaterial) },
      { path: 'glassGasket', label: 'Burlete en la ranura', type: 'bool', visible: (p) => !!p.topEnabled && p.topMount === 'calada' && isGlassMaterial(p.topMaterial), help: 'Burlete de goma entre el vidrio y la ranura (1 mm por lado).' },
      { path: 'topEdgeRadius', label: 'Redondeo de aristas de la tabla', type: 'number', unit: 'mm', min: 0, max: 10, step: 0.5, visible: (p) => (!!p.topEnabled) && !isGlassMaterial(p.topMaterial), help: '0 = canto vivo (habitual en tabla calada). 1–3 mm = canto lijado.' },
      { path: 'endCaps', label: 'Tapas terminales en extremos visibles', type: 'bool' },
      { path: 'capColor', label: 'Color de tapas y tapones', type: 'color' },
      { path: 'slotCovers', label: 'Cubreranuras en caras visibles', type: 'bool' },
      { path: 'tabletopFixings', label: 'Fijaciones de tablero', type: 'bool', visible: (p) => !!p.topEnabled && p.topMount !== 'calada' },
    ],
  },
];

// ------------------------------------------------------------ tipologías

type Preset = { id: string; name: string; description: string; params: Partial<RectParams>; loads?: Typology['defaultLoads'] };

const PRESETS: Preset[] = [
  {
    id: 'escritorio',
    name: 'Escritorio',
    description: 'Bastidor 4040, largueros sobre patas, frente libre.',
    params: {},
    loads: () => ({ distributedKg: 40, pointKg: 30, persons: 0 }),
  },
  {
    id: 'mesa-comedor',
    name: 'Mesa de comedor',
    description: 'Mesa 1800×900 con voladizo perimetral.',
    params: { width: 1800, depth: 900, height: 760, topThickness: 30, overhangSides: 60, overhangFront: 60, overhangBack: 60, topMaterial: 'paraiso', topColor: '#a8794e' },
    loads: () => ({ distributedKg: 60, pointKg: 50 }),
  },
  {
    id: 'mesa-ratona',
    name: 'Mesa ratona',
    description: 'Mesa baja de living, perfil 2020.',
    params: { ...LIGHT, width: 1000, depth: 550, height: 420, topThickness: 25, crossIntermediate: 0, lower: { rear: false, rearHeight: 80, front: false, frontHeight: 80, sides: false, sidesHeight: 80 } },
    loads: () => ({ distributedKg: 20, pointKg: 20 }),
  },
  {
    id: 'mesa-auxiliar',
    name: 'Mesa auxiliar',
    description: 'Mesa auxiliar pequeña, perfil 2020.',
    params: { ...LIGHT, width: 500, depth: 450, height: 550, topThickness: 18, crossIntermediate: 0 },
    loads: () => ({ distributedKg: 10, pointKg: 10 }),
  },
  {
    id: 'mesa-trabajo',
    name: 'Mesa de trabajo',
    description: 'Banco de trabajo con refuerzos inferiores perimetrales.',
    params: { width: 1800, depth: 800, height: 900, topThickness: 30, topMaterial: 'multilaminado', topColor: '#cfa978', crossIntermediate: 2, lower: { rear: true, rearHeight: 150, front: true, frontHeight: 150, sides: true, sidesHeight: 200 } },
    loads: () => ({ distributedKg: 120, pointKg: 80 }),
  },
  {
    id: 'mesada',
    name: 'Mesada',
    description: 'Mesada de cocina con 6 patas.',
    params: { width: 2000, depth: 600, height: 900, topThickness: 30, legCount: 6, crossIntermediate: 3, overhangFront: 20, lower: { rear: true, rearHeight: 120, front: false, frontHeight: 120, sides: true, sidesHeight: 120 } },
    loads: () => ({ distributedKg: 80, pointKg: 40 }),
  },
  {
    id: 'banco',
    name: 'Banco',
    description: 'Banco para sentarse.',
    params: { width: 1200, depth: 350, height: 450, topThickness: 30, topMaterial: 'pino', topColor: '#d8b98a', crossIntermediate: 1, lower: { rear: false, rearHeight: 100, front: false, frontHeight: 100, sides: true, sidesHeight: 100 } },
    loads: () => ({ distributedKg: 0, pointKg: 0, persons: 2 }),
  },
];

export const RECT_TOGGLE_MEMBERS: Record<string, string[]> = {
  crossIntermediate: ['travesano-sup-'],
  'lower.rear': ['larguero-inf-T'],
  'lower.front': ['larguero-inf-F'],
  'lower.sides': ['travesano-inf-'],
};

export const RECT_TYPOLOGIES: Typology[] = PRESETS.map((pr) => ({
  id: pr.id,
  name: pr.name,
  category: 'Bastidor rectangular',
  status: 'disponible',
  description: pr.description,
  defaults: () => rectDefaults(pr.params) as unknown as Record<string, unknown>,
  defaultLoads: pr.loads,
  schema: RECT_SCHEMA,
  toggleMembers: RECT_TOGGLE_MEMBERS,
  generate: generateRectFrame,
}));

export const ROLE_ORDER: MemberRole[] = ['larguero-superior', 'travesano-superior', 'pata', 'larguero-inferior', 'travesano-inferior', 'refuerzo'];
