import type { Catalog, ExtraMember, ExtraPanel, FreeScrew, JointSpec, Member, Project } from '../domain/types';
import { buildAssembly } from './assembly';
import { extraGlassGap, isRectOutline } from './extraMembers';

// ============================================================================
// "Comenzar": el diseño base pasa a ser piezas sueltas. Cada perfil (de la
// tipología o agregado) queda con su posición y largo propios; las uniones se
// vuelven a encontrar por contacto; las tablas pasan a ser tablas agregadas.
// Lo que estaba asociado a una pieza (colores, tapas, uniones elegidas, vetas,
// tornillos a mano, piezas ocultas) se traslada a la pieza nueva.
// ============================================================================

export interface FreezeResult {
  patch: Partial<Project>;
  /** clave vieja → clave nueva (piezas y tablas) */
  keyMap: Map<string, string>;
}

/** Definición de pieza suelta a partir de una pieza ya resuelta (conserva id y rol). */
export function memberToFixed(m: Pick<Member, 'axis' | 'start' | 'length' | 'profileId' | 'widthAxis' | 'role' | 'label' | 'group' | 'ends'>, id: string, toFloor = false): ExtraMember {
  return {
    id,
    kind: 'fijo',
    a: '',
    b: '',
    dir: m.axis,
    pos: 0,
    offset: 0,
    profileId: m.profileId,
    orientation: 'canto',
    start: [...m.start],
    length: m.length,
    widthAxis: m.widthAxis,
    role: m.role,
    label: m.label,
    group: m.group,
    ends: [{ ...m.ends[0] }, { ...m.ends[1] }],
    ...(toFloor ? { to: '@piso' } : {}),
  };
}

export function freezeProject(project: Project, catalog: Catalog): FreezeResult {
  const asm = buildAssembly(project, catalog);
  const keyMap = new Map<string, string>();
  const used = new Set<string>();
  const newId = (base: string) => {
    let id = base.replace(/[^a-zA-Z0-9-]/g, '-');
    while (used.has(id)) id += 'x';
    used.add(id);
    return id;
  };
  const oldDefs = new Map((project.extraMembers ?? []).map((d) => [`extra-${d.id}`, d]));
  const legs = asm.members.filter((m) => m.role === 'pata' && m.axis === 'z');
  const floorZ = legs.length ? Math.min(...legs.map((m) => m.start[2])) : 0;

  const members: ExtraMember[] = asm.members.map((m) => {
    const id = newId(m.key.startsWith('extra-') ? m.key.slice(6) : `b-${m.key}`);
    keyMap.set(m.key, `extra-${id}`);
    const old = oldDefs.get(m.key);
    // patas que llegan al piso: lo siguen haciendo (y llevan el pie que se elija)
    const toFloor = m.axis === 'z' && Math.abs(m.start[2] - floorZ) < 0.5 && (m.role === 'pata' || old?.to === '@piso');
    return memberToFixed(m, id, toFloor);
  });
  const mk = (k: string) => keyMap.get(k) ?? k;

  // ------------------------------------------------------------------ tablas
  const panels: ExtraPanel[] = [];
  // las tablas con el material general lo siguen (Terminación, panel izquierdo)
  const matOf = (id: string) => (id === project.params.topMaterial ? undefined : id);
  const oldPanels = new Map((project.extraPanels ?? []).map((d) => [`tabla-extra-${d.id}`, d]));
  const donePanelDefs = new Set<string>();
  for (const pn of asm.panels) {
    const baseKey = pn.key.split('~')[0];
    const old = oldPanels.get(baseKey);
    if (old) {
      // tabla agregada: se conserva (una sola vez aunque esté dividida en partes)
      if (donePanelDefs.has(baseKey)) continue;
      donePanelDefs.add(baseKey);
      panels.push({ ...structuredClone(old), a: mk(old.a), bounds: old.bounds?.map(mk) });
      keyMap.set(baseKey, baseKey);
      continue;
    }
    const id = newId(`b-${pn.key.replace('~', '-')}`);
    keyMap.set(pn.key, `tabla-extra-${id}`);
    const name = asm.panels.filter((x) => !oldPanels.has(x.key.split('~')[0])).length > 1 ? `Tabla principal ${pn.id}` : 'Tabla principal';
    if (pn.inset) {
      // calada: los perfiles que la limitan son los que reciben sus lengüetas
      const bounds: string[] = [];
      for (const st of pn.inset.strips) {
        const c = [st.min[0] + st.size[0] / 2, st.min[1] + st.size[1] / 2, st.min[2] + st.size[2] / 2];
        const m = asm.members.find((x) => {
          const p = catalog.profiles.find((q) => q.id === x.profileId);
          if (!p || x.axis === 'z') return false;
          const i = x.axis === 'x' ? 0 : 1;
          const o = 1 - i;
          const w = (o === 0 ? (x.widthAxis === 'x' ? p.width : p.height) : x.widthAxis === 'y' ? p.width : p.height) / 2;
          return c[i] >= x.start[i] - 1 && c[i] <= x.start[i] + x.length + 1 && Math.abs(c[o] - x.start[o]) <= w + 1 && Math.abs(c[2] - x.start[2]) <= 40;
        });
        if (m && !bounds.includes(mk(m.key))) bounds.push(mk(m.key));
      }
      if (bounds.length) {
        const ip = project.params as { insetAlign?: string; insetTopOffset?: number };
        const align = ip.insetAlign === 'centrada' ? 'centrada' : (ip.insetTopOffset ?? 0) > 0 ? 'libre' : 'ras';
        panels.push({ id, name, a: bounds[0], thickness: pn.size[2], overhang: 0, materialId: matOf(pn.materialId), mount: 'calada', bounds, hint: [pn.min[0] + pn.size[0] / 2, pn.min[1] + pn.size[1] / 2], insetAlign: align, ...(align === 'libre' ? { insetDrop: ip.insetTopOffset } : {}) });
        continue;
      }
    }
    const outline: [number, number][] = pn.outline ?? [
      [pn.min[0], pn.min[1]],
      [pn.min[0] + pn.size[0], pn.min[1]],
      [pn.min[0] + pn.size[0], pn.min[1] + pn.size[1]],
      [pn.min[0], pn.min[1] + pn.size[1]],
    ];
    void isRectOutline;
    // vidrio apoyado: mismo tipo de apoyo que tenía; z es la cara del perfil (la separación se suma al resolver)
    const isGlass = pn.look.core === 'vidrio' || pn.look.core === 'acrilico';
    const pp = project.params as { glassSupport?: 'acceso' | 'ranura' | 'adhesivo'; glassGap?: number; glassMidSupports?: boolean };
    const glass = isGlass ? { support: pp.glassSupport ?? 'acceso', gap: pp.glassGap ?? 3, mid: !!pp.glassMidSupports } : undefined;
    const z = isGlass ? pn.min[2] - extraGlassGap({ glass }) : pn.min[2];
    panels.push({ id, name, a: '', thickness: pn.size[2], overhang: 0, materialId: matOf(pn.materialId), mount: 'apoyada', outline, z, ...(glass ? { glass } : {}) });
  }

  // ----------------------------------------------------- datos por pieza
  const remapRec = <T,>(r: Record<string, T> | undefined, keyOf: (k: string) => string) => Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [keyOf(k), v]));
  const memberColors = remapRec(project.memberColors, mk);
  const endCaps = remapRec(project.endCaps, (k) => {
    const i = k.lastIndexOf(':');
    return `${mk(k.slice(0, i))}${k.slice(i)}`;
  });
  const panelGrain = remapRec(project.panelGrain, mk);
  const freeScrews: FreeScrew[] = (project.freeScrews ?? []).map((f) => ({ ...f, a: mk(f.a) }));
  const pk = (k: string) => mk(k.split('~')[0]);
  const groups = (project.groups ?? []).map((g) => ({ ...g, keys: g.keys.map(pk) }));
  const rotations = (project.rotations ?? []).map((r) => ({ ...r, keys: r.keys.map(pk) }));
  const labels = remapRec(project.labels, pk);
  const leds = (project.leds ?? []).map((l) => ({ ...l, member: pk(l.member) }));
  // esquinas: la clave lleva las tres piezas
  const cornerModes = Object.fromEntries(Object.entries(project.cornerModes ?? {}).map(([k, v]) => [`esq3:${k.slice(5).split('|').map(pk).join('|')}`, v]));
  const budgets = (project.budgets ?? []).map((b) => ({ ...b, keys: [...new Set(b.keys.map((k) => (k.startsWith('cajon-') ? k : pk(k))))] }));
  // uniones elegidas a mano: la unión nueva es la del mismo extremo de la misma pieza
  const jointOverrides: Project['jointOverrides'] = {};
  for (const j of asm.joints) {
    const ov = project.jointOverrides[j.key];
    if (ov) jointOverrides[`j-${mk(j.b)}-${j.bEnd}`] = structuredClone(ov);
    else {
      // uniones que el diseño base resolvió distinto que su grupo (p. ej. escuadras donde dos tornillos se cruzarían)
      const js = (project.params.joints ?? {}) as Record<string, JointSpec | undefined>;
      const grp = j.group === 'pata-larguero' ? js.legRail : j.group === 'travesano-larguero' ? js.crossRail : j.group === 'refuerzo-pata' ? js.lowerLeg : undefined;
      if (grp && grp.method !== j.spec.method) jointOverrides[`j-${mk(j.b)}-${j.bEnd}`] = { method: j.spec.method, bracketType: j.spec.bracketType, bracketCount: j.spec.bracketCount };
    }
  }
  return {
    patch: { frozen: true, extraMembers: members, extraPanels: panels, removed: [], memberTrim: {}, memberColors, endCaps, panelGrain, freeScrews, jointOverrides, groups, rotations, labels, budgets, leds, cornerModes },
    keyMap,
  };
}
