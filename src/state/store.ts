import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import { baseDesignName } from './designGroups';
import type { Catalog, CornerMode, DrawerDef, ExtraMember, ExtraPanel, FaceDir, FreeScrew, LedStrip, ProjectSnapshot, JointSpec, Project, RemnantPiece, Template, Vec3 } from '../domain/types';
import { createDefaultCatalog, ledPrices } from '../catalog/defaults';
import { estimated3030Prices } from '../catalog/cncshop';
import { newProjectFromTypology } from '../engine/model';
import { getTypology } from '../typologies/registry';
import { buildAssembly } from '../engine/assembly';
import { freezeProject, memberToFixed } from '../engine/freeze';
import { getPath, setPath } from '../typologies/types';
import { faceAxis, faceTangent, slotsOnFace } from '../engine/leds';

export type MainView = 'diseno' | 'planos' | 'catalogo' | 'proyectos';
export type BottomTab = 'piezas' | 'bom' | 'presupuesto' | 'barras' | 'estructura' | 'comparar' | 'advertencias';
export type Selection = { kind: 'member' | 'joint' | 'panel' | 'accessory'; key: string } | null;

export interface ViewFlags {
  showTop: boolean;
  showJoints: boolean;
  showScrews: boolean;
  showDims: boolean;
  technical: boolean;
  ortho: boolean;
  explode: number;
  clip: boolean;
  clipPos: number; // 0..1 a lo largo de X
  hidden: string[]; // keys
  colorByMark: boolean;
  textures: boolean;
  showHoles: boolean;
  xray: boolean;
  showHardware: boolean;
  /** luz del entorno: 1 = día (normal) … 0 = oscuridad total */
  ambient: number;
  /** tiras LED encendidas */
  ledsOn: boolean;
}

type CatalogCollection = 'profiles' | 'components' | 'surfaces' | 'suppliers' | 'prices';

export interface Layout {
  left: number;
  right: number;
  bottom: number;
}

interface State {
  catalog: Catalog;
  layout: Layout;
  setLayout: (l: Partial<Layout>) => void;
  recentColors: string[];
  pushRecentColor: (c: string) => void;
  projects: Project[];
  currentId: string;
  templates: Template[];
  inventory: RemnantPiece[];
  // UI (no persistido)
  view: MainView;
  bottomTab: BottomTab;
  bottomOpen: boolean;
  selection: Selection;
  /** selección múltiple de piezas (Ctrl/Shift+clic); la `selection` es la última tocada */
  multi: string[];
  /** suma o saca una pieza (con todo su grupo, salvo single) */
  toggleMulti: (key: string, single?: boolean) => void;
  /** suma varias piezas a la selección (recuadro) */
  addMulti: (keys: string[]) => void;
  flags: ViewFlags;
  cameraPreset: { name: string; n: number } | null;
  /** tira LED que se está editando (con manijas en el 3D) */
  ledEdit: string | null;
  setLedEdit: (id: string | null) => void;
  /** enfocar la cámara en un punto (coordenadas del mueble) */
  focus: { center: [number, number, number]; radius: number; n: number } | null;
  focusOn: (center: [number, number, number], radius: number) => void;

  current: () => Project;
  setView: (v: MainView) => void;
  setBottomTab: (t: BottomTab) => void;
  toggleBottom: (open?: boolean) => void;
  select: (s: Selection) => void;
  setFlags: (f: Partial<ViewFlags>) => void;
  setCameraPreset: (name: string) => void;

  updateProject: (patch: Partial<Project>) => void;
  setParam: (path: string, value: unknown) => void;
  setJointOverride: (key: string, spec: Partial<JointSpec> | null) => void;
  removeMember: (key: string) => void;
  addExtraMember: (def: Omit<ExtraMember, 'id'>) => string;
  /** convierte un perfil agregado anclado en pieza suelta (con su posición actual) */
  detachExtraMember: (id: string) => void;
  /** varias de una vez (un solo paso de deshacer): pasan a piezas sueltas para moverlas juntas */
  detachExtraMembers: (ids: string[]) => void;
  /** largo propio de una pieza base (los perfiles que salen de ella quedan donde están) */
  setMemberTrim: (key: string, trim: [number, number]) => void;
  /** "Comenzar": el diseño base pasa a piezas sueltas */
  freeze: () => void;
  /** aislar: sólo quedan a la vista estas piezas (lo oculto antes se guarda para volver) */
  isolated: string[] | null;
  /** piezas que quedaron a la vista al aislar (para marcar el botón activo) */
  isoKeys: string[] | null;
  isolate: (keys: string[]) => void;
  unisolate: () => void;
  updateExtraMember: (id: string, patch: Partial<ExtraMember>) => void;
  /** varios cambios de una vez (un solo paso de deshacer) */
  updateExtraMembers: (patches: Record<string, Partial<ExtraMember>>) => void;
  /** copia de perfiles como piezas sueltas (en el mismo lugar, o espejadas respecto del centro del mueble); devuelve las claves nuevas */
  duplicateMembers: (keys: string[], mirror?: 'x' | 'y') => string[];
  /** portapapeles de piezas (Ctrl+C / Ctrl+V) */
  clipboard: string[];
  setClipboard: (keys: string[]) => void;
  addExtraPanel: (def: Omit<ExtraPanel, 'id'>) => string;
  /** varias tablas de una vez (un solo paso de deshacer) */
  addExtraPanels: (defs: Omit<ExtraPanel, 'id'>[]) => string[];
  /** clic en una pieza: si está en un grupo, se selecciona el grupo entero */
  pickPiece: (key: string) => void;
  groupKeys: (keys: string[]) => void;
  ungroupKeys: (keys: string[]) => void;
  /** gira (sólo la vista) las piezas alrededor de un eje vertical por `pivot` */
  rotateKeys: (keys: string[], deg: number, pivot: [number, number]) => void;
  resetRotation: (keys: string[]) => void;
  updateExtraPanel: (id: string, patch: Partial<ExtraPanel>) => void;
  /** varias piezas y tablas a la vez (un solo paso de deshacer) */
  updateExtras: (members: Record<string, Partial<ExtraMember>>, panels: Record<string, Partial<ExtraPanel>>) => void;
  addDrawer: (def: Omit<DrawerDef, 'id'>) => string;
  /** sólo vista: cajones abiertos en el 3D */
  drawersOpen: Record<string, boolean>;
  toggleDrawerOpen: (id: string) => void;
  updateDrawer: (id: string, patch: Partial<DrawerDef>) => void;
  removeDrawer: (id: string) => void;
  setMemberColor: (key: string, color: string | null) => void;
  /** unión de una o varias esquinas de 3 perfiles */
  setCornerMode: (keys: string[], mode: CornerMode) => void;
  addFreeScrew: (def: Omit<FreeScrew, 'id'>) => string;
  updateFreeScrew: (id: string, def: Partial<FreeScrew>) => void;
  removeFreeScrew: (id: string) => void;
  /** tornillo que se está moviendo con la herramienta (de una unión o libre) */
  moving: { jointKey: string; uv: [number, number] } | { freeId: string } | null;
  setMoving: (m: State['moving']) => void;
  tool: 'seleccionar' | 'agregar' | 'escuadras' | 'tornillo' | 'tabla' | 'medir' | 'cajon';
  /** copiar de otra pieza: se espera el clic sobre la pieza origen */
  copyPick: { target: string | string[]; what: 'largo' | 'todo' | 'hasta' | 'tabla' } | null;
  setCopyPick: (c: { target: string | string[]; what: 'largo' | 'todo' | 'hasta' | 'tabla' } | null) => void;
  /** largo con el que se crean los perfiles libres; null = automático, como un cubo (largo = medida del perfil) */
  freeLength: number | null;
  /** ＋ Perfil: dirección del perfil nuevo ('auto' = como siempre: sale de la cara o va al de enfrente) */
  addDir: 'auto' | 'x' | 'y' | 'z';
  addFlip: boolean;
  /** línea guía mientras se arrastra (imán de alineación) */
  snapGuide: [Vec3, Vec3] | null;
  setSnapGuide: (g: [Vec3, Vec3] | null) => void;
  setAddDir: (d: State['addDir']) => void;
  /** ＋ Perfil: perfil elegido para lo que se agrega (null = el predeterminado del diseño) */
  addProfileId: string | null;
  /** perfil recién colocado: se ofrece escribir su largo exacto */
  lengthPrompt: { id: string; length: number; endAt?: number } | null;
  setLengthPrompt: (p: { id: string; length: number; endAt?: number } | null) => void;
  setAddProfileId: (id: string | null) => void;
  setAddFlip: (f: boolean) => void;
  /** herramienta tabla: automática (clic en un perfil) o forma libre por puntos */
  tablaMode: 'auto' | 'puntos' | 'entre';
  /** tabla entre 2 perfiles: calada en las ranuras o apoyada contra la cara */
  entreMount: 'calada' | 'apoyada';
  setEntreMount: (m: 'calada' | 'apoyada') => void;
  /** advertencia marcada en el modelo (clic en la lista) y "marcar todas" */
  warnMark: { id: string; refs: string[] } | null;
  setWarnMark: (w: State['warnMark']) => void;
  markAll: boolean;
  /** flechas para mover la pieza seleccionada (tecla M) */
  moveMode: boolean;
  /** mediciones hechas con la herramienta Medir (coordenadas del mueble) */
  measures: { a: [number, number, number]; b: [number, number, number] }[];
  setMeasures: (m: State['measures']) => void;
  setMoveMode: (on: boolean) => void;
  setMarkAll: (on: boolean) => void;
  setTablaMode: (m: 'auto' | 'puntos' | 'entre') => void;
  setFreeLength: (n: number | null) => void;
  addHint: string | null;
  /** vista previa pasajera (al pasar el mouse por una opción): no se guarda ni entra en el historial */
  preview: ((p: Project) => Project) | null;
  setPreview: (f: ((p: Project) => Project) | null) => void;
  /** vista previa de otro diseño (pasando el mouse en la lista): la cámara lo encuadra entero */
  previewFit: string | null;
  setPreviewFit: (k: string | null) => void;
  /** hay una lista de opciones con vista previa abierta (no se tiñe lo seleccionado) */
  pickOpen: boolean;
  setPickOpen: (on: boolean) => void;
  setAddHint: (h: string | null) => void;
  setTool: (t: State['tool']) => void;
  restoreMembers: () => void;

  newProject: (typologyId: string) => void;
  openProject: (id: string) => void;
  duplicateProject: (id: string, asVariant: boolean) => void;
  deleteProject: (id: string) => void;
  importProject: (p: Project) => void;
  changeTypology: (typologyId: string) => void;
  /** abre el diseño base (limpio) de una tipología, sin tocar el diseño actual */
  openBase: (typologyId: string) => void;

  saveTemplate: (name: string) => void;
  /** Guardar: el borrador pasa a ser la versión guardada (y actualiza "Mis diseños") */
  saveCurrent: () => void;
  /** Guardar como: copia con otro nombre; el original vuelve a su última versión guardada */
  saveCurrentAs: (name: string, keepGroup?: boolean) => void;
  /** cambia el nombre del diseño abierto (y de su copia en Mis diseños); sigue en su grupo de variantes */
  renameCurrent: (name: string) => void;
  discardChanges: () => void;
  newFromTemplate: (id: string) => void;
  deleteTemplate: (id: string) => void;
  /** pone el diseño en el grupo de otro (null = suelto) */
  setTemplateGroup: (id: string, withId: string | null) => void;
  /** orden de "Mis diseños" (ids en el orden nuevo) */
  setTemplateOrder: (ids: string[]) => void;
  /** aplica lo que se decidió al soltar (unir/separar de un grupo y orden) */
  applyDrop: (plan: { order: string[]; join?: { ids: string[]; with: string | null } }) => void;
  /** grupos de variantes plegados en "Mis diseños" */
  collapsedGroups: string[];
  /** presupuesto separado que se está viendo (null = todo junto) */
  budgetView: string | null;
  setBudgetView: (id: string | null) => void;
  toggleGroupCollapsed: (key: string) => void;
  /** borra un diseño de "Mis diseños" y el proyecto abierto con ese nombre */
  deleteDesign: (templateId: string) => void;
  /** borra los proyectos que no están en "Mis diseños" (menos el abierto) */
  purgeDrafts: () => number;

  upsertCatalog: <K extends CatalogCollection>(col: K, item: Catalog[K][number]) => void;
  deleteCatalog: (col: CatalogCollection, id: string) => void;
  setCatalog: (c: Catalog) => void;
  setUsdRate: (r: number | null) => void;

  addRemnants: (r: RemnantPiece[]) => void;
  removeRemnant: (id: string) => void;
}

/**
 * Guardado en el navegador sin trabar: mientras se arrastra o se escribe, cada cambio
 * pisaba todo el almacenamiento (diseños, miniaturas, catálogo) en cada cuadro. Ahora se
 * escribe una vez, un instante después del último cambio (y siempre al cerrar la página).
 */
function lazyStorage<S>(): PersistStorage<S> | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  let pending: { name: string; value: unknown } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!pending) return;
    const { name, value } = pending;
    pending = null;
    try {
      localStorage.setItem(name, JSON.stringify(value));
    } catch (e) {
      console.error('PerfiLab: no se pudo guardar en el navegador', e);
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
  }
  return {
    getItem: (name) => {
      const raw = localStorage.getItem(name);
      return raw ? JSON.parse(raw) : null;
    },
    setItem: (name, value) => {
      pending = { name, value };
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, 400);
    },
    removeItem: (name) => {
      pending = null;
      localStorage.removeItem(name);
    },
  };
}

const first = newProjectFromTypology('escritorio', 'Escritorio de referencia 1500×700');
first.saved = snapshotOf(first);

/** las claves de tablas empiezan con "tabla"; el resto de lo multi-seleccionable son perfiles */
/** clave sin la parte (~N) de una tabla dividida */
export const pieceBase = (k: string) => k.split('~')[0];
export function groupOf(p: Project, key: string) {
  return (p.groups ?? []).find((g) => g.keys.some((k) => pieceBase(k) === pieceBase(key)));
}
export function rotationOf(p: Project, key: string) {
  return (p.rotations ?? []).find((r) => r.keys.some((k) => pieceBase(k) === pieceBase(key)));
}
export const kindOfKey = (k: string): 'member' | 'panel' => (k.startsWith('tabla') || k.startsWith('cajon-') ? 'panel' : 'member');

const stamp = (p: Project): Project => ({ ...p, updatedAt: new Date().toISOString() });

/** nombre sin el sufijo de variante/copia */
function baseName(n: string) {
  return n.replace(/\s+—\s+Variante [A-Z]+$/, '').trim();
}
/** si el nombre ya existe (proyecto o diseño guardado), le agrega 2, 3… */
function uniqueName(n: string, s: { projects: Project[]; templates: Template[] }) {
  const used = new Set([...s.projects.map((p) => p.name), ...s.templates.map((t) => t.name)].map((x) => x.trim().toLowerCase()));
  if (!used.has(n.toLowerCase())) return n;
  for (let k = 2; ; k++) if (!used.has(`${n} ${k}`.toLowerCase())) return `${n} ${k}`;
}
/** miniatura del visor 3D (para reconocer los diseños por imagen) */
function captureThumb(): string | undefined {
  try {
    const c = document.querySelector('.viewport canvas') as HTMLCanvasElement | null;
    if (!c || !c.width) return undefined;
    const w = 240, h = Math.round((240 * c.height) / c.width);
    const o = document.createElement('canvas');
    o.width = w; o.height = h;
    const g = o.getContext('2d')!;
    g.fillStyle = '#171b23'; g.fillRect(0, 0, w, h);
    g.drawImage(c, 0, 0, w, h);
    return o.toDataURL('image/jpeg', 0.7);
  } catch {
    return undefined;
  }
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      catalog: createDefaultCatalog(),
      layout: { left: 300, right: 300, bottom: 330 },
      recentColors: [],
      pushRecentColor: (c) => set((s) => ({ recentColors: [c, ...s.recentColors.filter((x) => x.toLowerCase() !== c.toLowerCase())].slice(0, 10) })),
      setLayout: (l) => set((s) => ({ layout: { ...s.layout, ...l } })),
      projects: [first],
      currentId: first.id,
      templates: [],
      inventory: [],
      view: 'diseno',
      bottomTab: 'piezas',
      bottomOpen: true,
      selection: null,
      multi: [],
      addMulti: (keys) =>
        set((s) => {
          const base = s.multi.length ? s.multi : s.selection?.kind === 'member' || s.selection?.kind === 'panel' ? [s.selection.key] : [];
          // una pieza de un grupo trae al grupo entero
          const cur = s.projects.find((p) => p.id === s.currentId);
          const ext = cur ? keys.flatMap((k) => groupOf(cur, k)?.keys ?? [k]) : keys;
          const multi = [...base, ...ext.filter((k, i) => !base.includes(k) && ext.indexOf(k) === i)];
          const last = multi[multi.length - 1];
          return { multi: multi.length > 1 ? multi : [], selection: last ? { kind: kindOfKey(last), key: last } : null, moveMode: false };
        }),
      toggleMulti: (key, single) =>
        set((s) => {
          const cur = s.projects.find((p) => p.id === s.currentId);
          // Ctrl+clic con un grupo entero elegido: entra al grupo y queda sólo esa pieza
          const g0 = single && cur ? groupOf(cur, key) : undefined;
          if (g0 && s.multi.length === g0.keys.length && g0.keys.every((k) => s.multi.includes(k))) return { multi: [], selection: { kind: kindOfKey(key), key }, moveMode: false };
          const whole = (k: string) => (!single && cur && groupOf(cur, k)?.keys) || [k];
          const base = s.multi.length ? s.multi : s.selection?.kind === 'member' || s.selection?.kind === 'panel' ? whole(s.selection.key) : [];
          const ks = whole(key);
          const same = (a: string, b: string) => pieceBase(a) === pieceBase(b);
          const on = base.some((k) => same(k, key));
          const multi = on ? base.filter((k) => !ks.some((g) => same(g, k))) : [...base, ...ks.filter((k) => !base.some((b) => same(b, k)))];
          const last = multi.includes(key) ? key : multi[multi.length - 1];
          return { multi: multi.length > 1 ? multi : [], selection: last ? { kind: kindOfKey(last), key: last } : null, moveMode: false };
        }),
      flags: { showTop: true, showJoints: false, showScrews: true, showDims: false, technical: false, ortho: false, explode: 0, clip: false, clipPos: 0.5, hidden: [], colorByMark: false, textures: true, showHoles: false, showHardware: true, xray: false, ambient: 1, ledsOn: true },
      cameraPreset: null,
      ledEdit: null,
      setLedEdit: (ledEdit) => set({ ledEdit }),
      focus: null,
      focusOn: (center, radius) => set((s) => ({ focus: { center, radius, n: (s.focus?.n ?? 0) + 1 } })),

      current: () => get().projects.find((p) => p.id === get().currentId) ?? get().projects[0],
      setView: (view) => set({ view }),
      setBottomTab: (bottomTab) => set({ bottomTab, bottomOpen: true }),
      toggleBottom: (open) => set((s) => ({ bottomOpen: open ?? !s.bottomOpen })),
      select: (selection) => set((s) => ({ selection, ledEdit: null, multi: [], moveMode: s.moveMode && !!selection && selection.key === s.selection?.key })),
      setFlags: (f) => set((s) => ({ flags: { ...s.flags, ...f } })),
      setCameraPreset: (name) => set((s) => ({ cameraPreset: { name, n: (s.cameraPreset?.n ?? 0) + 1 } })),

      updateProject: (patch) => set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, ...patch }) : p)) })),
      setParam: (path, value) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== s.currentId) return p;
            // al (re)activar un interruptor de refuerzos se restauran sus piezas borradas a mano
            const prefixes = getTypology(p.typologyId).toggleMembers?.[path];
            const removed = prefixes ? p.removed.filter((k) => !prefixes.some((pre) => k.startsWith(pre))) : p.removed;
            return stamp({ ...p, params: setPath(p.params, path, value), removed });
          }),
        })),
      setJointOverride: (key, spec) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== s.currentId) return p;
            const o = { ...p.jointOverrides };
            if (spec === null) delete o[key];
            else o[key] = { ...(o[key] ?? {}), ...spec };
            return stamp({ ...p, jointOverrides: o });
          }),
        })),
      removeMember: (key) => {
        set((s) => ({
          selection: null,
          projects: s.projects.map((p) => {
            if (p.id !== s.currentId) return p;
            if (key.startsWith('extra-') || key.startsWith('tabla-extra-')) {
              // quitar el agregado y todo lo que depende de él (perfiles y tablas agregadas)
              const gone = new Set([key]);
              let extras = p.extraMembers ?? [];
              let tabs = p.extraPanels ?? [];
              let changed = true;
              while (changed) {
                const before = extras.length + tabs.length;
                extras = extras.filter((e) => !gone.has(`extra-${e.id}`) && !gone.has(e.a) && !gone.has(e.b));
                tabs = tabs.filter((t) => !gone.has(`tabla-extra-${t.id}`) && !gone.has(t.a));
                (p.extraMembers ?? []).forEach((e) => { if (!extras.includes(e)) gone.add(`extra-${e.id}`); });
                (p.extraPanels ?? []).forEach((t) => { if (!tabs.includes(t)) gone.add(`tabla-extra-${t.id}`); });
                changed = extras.length + tabs.length !== before;
              }
              return stamp({ ...p, extraMembers: extras, extraPanels: tabs, leds: (p.leds ?? []).filter((l) => !gone.has(l.member)) });
            }
            const removed = [...new Set([...p.removed, key])];
            p = { ...p, leds: (p.leds ?? []).filter((l) => l.member !== key) };
            // si se borraron todas las piezas de un refuerzo, se apaga su interruptor
            const toggles = getTypology(p.typologyId).toggleMembers ?? {};
            for (const [path, prefixes] of Object.entries(toggles)) {
              if (!prefixes.some((pre) => key.startsWith(pre))) continue;
              if (typeof getPath(p.params, path) !== 'boolean') continue; // sólo interruptores sí/no
              const generated = buildAssembly({ ...p, removed: [] }, get().catalog).members.filter((m) => prefixes.some((pre) => m.key.startsWith(pre)));
              if (generated.every((m) => removed.includes(m.key))) {
                return stamp({ ...p, params: setPath(p.params, path, false), removed: removed.filter((k) => !prefixes.some((pre) => k.startsWith(pre))) });
              }
            }
            return stamp({ ...p, removed });
          }),
        }));
      },
      addExtraPanel: (def) => {
        const id = Math.random().toString(36).slice(2, 8);
        set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, extraPanels: [...(p.extraPanels ?? []), { ...def, id }] }) : p)) }));
        return id;
      },
      pickPiece: (key) => {
        const g = groupOf(get().current(), key);
        if (!g) return get().select({ kind: kindOfKey(key), key });
        // el grupo ya estaba elegido: el segundo clic entra al grupo y elige sólo esa pieza
        const m = get().multi;
        if (m.length > 1 && g.keys.every((k) => m.includes(k)) && m.some((k) => pieceBase(k) === pieceBase(key))) return get().select({ kind: kindOfKey(key), key });
        set({ selection: { kind: kindOfKey(key), key }, ledEdit: null, multi: g.keys.length > 1 ? [...g.keys] : [], moveMode: false });
      },
      groupKeys: (keys) => {
        const ks = [...new Set(keys)];
        if (ks.length < 2) return;
        const bs = new Set(ks.map(pieceBase));
        get().updateProject({
          groups: [...(get().current().groups ?? []).map((g) => ({ ...g, keys: g.keys.filter((k) => !bs.has(pieceBase(k))) })).filter((g) => g.keys.length > 1), { id: Math.random().toString(36).slice(2, 8), keys: ks }],
        });
      },
      ungroupKeys: (keys) => {
        const bs = new Set(keys.map(pieceBase));
        get().updateProject({ groups: (get().current().groups ?? []).filter((g) => !g.keys.some((k) => bs.has(pieceBase(k)))) });
      },
      rotateKeys: (keys, deg, pivot) => {
        const bs = new Set(keys.map(pieceBase));
        const rots = get().current().rotations ?? [];
        // ¿son exactamente las de un giro que ya existe? se suma a ése
        const same = rots.find((r) => r.keys.length === bs.size && r.keys.every((k) => bs.has(pieceBase(k))));
        const norm = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
        if (same) return get().updateProject({ rotations: rots.map((r) => (r === same ? { ...r, angle: norm(r.angle + deg) } : r)).filter((r) => Math.abs(r.angle) > 1e-6) });
        const prev = rots.find((r) => r.keys.some((k) => bs.has(pieceBase(k))));
        const rest = rots.map((r) => ({ ...r, keys: r.keys.filter((k) => !bs.has(pieceBase(k))) })).filter((r) => r.keys.length);
        get().updateProject({ rotations: [...rest, { id: Math.random().toString(36).slice(2, 8), keys: [...bs], angle: norm((prev?.angle ?? 0) + deg), pivot: prev?.pivot ?? pivot }] });
      },
      resetRotation: (keys) => {
        const bs = new Set(keys.map(pieceBase));
        get().updateProject({ rotations: (get().current().rotations ?? []).map((r) => ({ ...r, keys: r.keys.filter((k) => !bs.has(pieceBase(k))) })).filter((r) => r.keys.length) });
      },
      addExtraPanels: (defs) => {
        const withId = defs.map((d) => ({ ...d, id: Math.random().toString(36).slice(2, 8) }));
        set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, extraPanels: [...(p.extraPanels ?? []), ...withId] }) : p)) }));
        return withId.map((d) => d.id);
      },
      drawersOpen: {},
      toggleDrawerOpen: (id) => set((s) => ({ drawersOpen: { ...s.drawersOpen, [id]: !s.drawersOpen[id] } })),
      addDrawer: (def) => {
        const id = Math.random().toString(36).slice(2, 7);
        set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, drawers: [...(p.drawers ?? []), { ...def, id }] }) : p)) }));
        return id;
      },
      updateDrawer: (id, patch) => set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, drawers: (p.drawers ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e)) }) : p)) })),
      removeDrawer: (id) => set((s) => ({ selection: null, multi: [], projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, drawers: (p.drawers ?? []).filter((e) => e.id !== id) }) : p)) })),
      updateExtras: (mp, pp) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, extraMembers: (p.extraMembers ?? []).map((e) => (mp[e.id] ? { ...e, ...mp[e.id] } : e)), extraPanels: (p.extraPanels ?? []).map((e) => (pp[e.id] ? { ...e, ...pp[e.id] } : e)) }) : p)) })),
      updateExtraPanel: (id, patch) => set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, extraPanels: (p.extraPanels ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e)) }) : p)) })),
      addExtraMember: (def) => {
        const id = Math.random().toString(36).slice(2, 8);
        let full: ExtraMember = { ...def, id };
        const cur = get().current();
        // diseño aceptado: lo que se agrega nace suelto (queda donde se puso, sin anclarse a la pieza de origen)
        if (cur.frozen && def.kind !== 'fijo') {
          const m = buildAssembly({ ...cur, extraMembers: [...(cur.extraMembers ?? []), full] }, get().catalog).members.find((x) => x.key === `extra-${id}`);
          if (m) full = memberToFixed({ ...m, role: m.role, ends: m.ends }, id, def.to === '@piso');
        }
        set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, extraMembers: [...(p.extraMembers ?? []), full] }) : p)) }));
        return id;
      },
      setMemberTrim: (key, t) => {
        const cur = get().current();
        const old = cur.memberTrim?.[key] ?? [0, 0];
        const all = { ...(cur.memberTrim ?? {}) };
        const n: [number, number] = [Math.round(t[0] * 10) / 10, Math.round(t[1] * 10) / 10];
        if (!n[0] && !n[1]) delete all[key];
        else all[key] = n;
        // la posición de los agregados se mide desde el extremo A: si ese extremo se corre, se compensa
        const d0 = n[0] - old[0];
        const extraMembers = d0 ? (cur.extraMembers ?? []).map((e) => (e.a === key && e.kind !== 'fijo' && e.kind !== 'extremo' && e.base !== 'tabla' ? { ...e, pos: Math.round((e.pos + d0) * 10) / 10 } : e)) : cur.extraMembers;
        get().updateProject({ memberTrim: all, extraMembers });
      },
      detachExtraMembers: (ids) => {
        const cur = get().current();
        const defs = (cur.extraMembers ?? []).filter((e) => ids.includes(e.id) && e.kind !== 'fijo');
        if (!defs.length) return;
        const asm = buildAssembly(cur, get().catalog);
        const patches: Record<string, Partial<ExtraMember>> = {};
        for (const def of defs) {
          const m = asm.members.find((x) => x.key === `extra-${def.id}`);
          if (m) patches[def.id] = memberToFixed(m, def.id, def.to === '@piso');
        }
        get().updateExtraMembers(patches);
      },
      detachExtraMember: (id) => {
        const cur = get().current();
        const def = (cur.extraMembers ?? []).find((e) => e.id === id);
        if (!def || def.kind === 'fijo') return;
        const m = buildAssembly(cur, get().catalog).members.find((x) => x.key === `extra-${id}`);
        if (!m) return;
        get().updateExtraMember(id, memberToFixed(m, id, def.to === '@piso'));
      },
      isolated: null,
      isoKeys: null,
      isolate: (keys) => {
        const st = get();
        const asm = buildAssembly(st.current(), st.catalog);
        const keep = new Set(keys.map((k) => k.split('~')[0]));
        const others = [...asm.members.map((m) => m.key), ...asm.panels.map((p) => p.key)].filter((k) => !keep.has(k) && !keep.has(k.split('~')[0]));
        set({ isolated: st.isolated ?? st.flags.hidden, isoKeys: [...keys], flags: { ...st.flags, hidden: others } });
      },
      unisolate: () => {
        const st = get();
        if (!st.isolated) return;
        set({ flags: { ...st.flags, hidden: st.isolated }, isolated: null, isoKeys: null });
      },
      freeze: () => {
        const cur = get().current();
        const { patch, keyMap } = freezeProject(cur, get().catalog);
        const fl = get().flags;
        set({ selection: null, multi: [] });
        get().updateProject(patch);
        get().setFlags({ hidden: fl.hidden.map((k) => keyMap.get(k) ?? k) });
      },
      clipboard: [],
      setClipboard: (clipboard) => set({ clipboard }),
      duplicateMembers: (keys, mirror) => {
        const cur = get().current();
        const asm = buildAssembly(cur, get().catalog);
        const ms = keys.map((k) => asm.members.find((m) => m.key === k)).filter((m): m is NonNullable<typeof m> => !!m);
        if (!ms.length) return [];
        const ai = mirror === 'x' ? 0 : 1;
        const c = mirror ? (asm.bbox.min[ai] + asm.bbox.max[ai]) / 2 : 0;
        const news: ExtraMember[] = [];
        const colors = { ...(cur.memberColors ?? {}) };
        const newLeds: LedStrip[] = [];
        const caps = { ...(cur.endCaps ?? {}) };
        const newKey = new Map<string, string>();
        for (const m of ms) {
          const id = Math.random().toString(36).slice(2, 8);
          const def = (cur.extraMembers ?? []).find((e) => `extra-${e.id}` === m.key);
          const fx = memberToFixed(m, id, def?.to === '@piso' || (m.role === 'pata' && m.axis === 'z'));
          if (mirror) {
            const s = [...fx.start!] as Vec3;
            s[ai] = m.axis === mirror ? 2 * c - (m.start[ai] + m.length) : 2 * c - m.start[ai];
            fx.start = s;
            // ya hay una pieza igual en ese lugar (el mueble ya era simétrico): no se repite
            if (asm.members.some((o) => o.axis === m.axis && Math.abs(o.length - m.length) < 0.5 && o.start.every((v, i) => Math.abs(v - s[i]) < 0.5))) continue;
          }
          if (colors[m.key]) colors[`extra-${id}`] = colors[m.key];
          // las tiras LED de la pieza viajan con la copia (espejadas si la copia es espejo)
          const prof = get().catalog.profiles.find((x) => x.id === m.profileId);
          for (const l of (cur.leds ?? []).filter((x) => x.member === m.key)) {
            const nl: LedStrip = { ...structuredClone(l), id: `led-${Math.random().toString(36).slice(2, 9)}`, member: `extra-${id}` };
            if (mirror) {
              if (faceAxis(l.face) === mirror) nl.face = ((l.face[0] === '+' ? '-' : '+') + mirror) as FaceDir;
              if (m.axis === mirror) {
                nl.from = m.length - l.to;
                nl.to = m.length - l.from;
                if (l.diffFrom != null && l.diffTo != null) {
                  nl.diffFrom = m.length - l.diffTo;
                  nl.diffTo = m.length - l.diffFrom;
                }
              }
              if (prof && faceTangent(m, l.face) === mirror) nl.slot = slotsOnFace(m, prof, l.face) - 1 - (l.slot ?? 0);
            }
            newLeds.push(nl);
          }
          // tapas de los extremos (si es espejo en el eje de la pieza, A y B se cambian)
          for (const i of [0, 1] as const) {
            if (m.ends[i].kind !== 'libre') continue;
            const j = mirror && m.axis === mirror ? 1 - i : i;
            caps[`extra-${id}:${j}`] = m.ends[i].cap;
          }
          newKey.set(m.key, `extra-${id}`);
          news.push(fx);
        }
        if (!news.length) return [];
        // esquinas copiadas enteras (las tres piezas): la copia lleva la misma unión
        const cm = { ...(cur.cornerModes ?? {}) };
        for (const [k, v] of Object.entries(cur.cornerModes ?? {})) {
          const ks = k.slice(5).split('|').map((x) => newKey.get(x));
          if (ks.every((x) => !!x)) cm[`esq3:${ks.join('|')}`] = v;
        }
        set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, memberColors: colors, cornerModes: cm, endCaps: caps, extraMembers: [...(p.extraMembers ?? []), ...news], leds: newLeds.length ? [...(p.leds ?? []), ...newLeds] : p.leds }) : p)) }));
        return news.map((n) => `extra-${n.id}`);
      },
      updateExtraMembers: (patches) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, extraMembers: (p.extraMembers ?? []).map((e) => (patches[e.id] ? { ...e, ...patches[e.id] } : e)) }) : p)) })),
      updateExtraMember: (id, patch) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, extraMembers: (p.extraMembers ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e)) }) : p)) })),
      setCornerMode: (keys, mode) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== s.currentId) return p;
            const cm = { ...(p.cornerModes ?? {}) };
            for (const k of keys) {
              if (mode === 'normal') delete cm[k];
              else cm[k] = mode;
            }
            return stamp({ ...p, cornerModes: cm });
          }),
        })),
      setMemberColor: (key, color) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== s.currentId) return p;
            const mc = { ...(p.memberColors ?? {}) };
            if (color) mc[key] = color;
            else delete mc[key];
            return stamp({ ...p, memberColors: mc });
          }),
        })),
      addFreeScrew: (def) => {
        const id = Math.random().toString(36).slice(2, 8);
        set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, freeScrews: [...(p.freeScrews ?? []), { ...def, id }] }) : p)) }));
        return id;
      },
      updateFreeScrew: (id, d) => set((s) => ({ projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, freeScrews: (p.freeScrews ?? []).map((f) => (f.id === id ? { ...f, ...d } : f)) }) : p)) })),
      removeFreeScrew: (id) => set((s) => ({ selection: null, projects: s.projects.map((p) => (p.id === s.currentId ? stamp({ ...p, freeScrews: (p.freeScrews ?? []).filter((f) => f.id !== id) }) : p)) })),
      moving: null,
      setMoving: (moving) => set({ moving }),
      tool: 'seleccionar',
      freeLength: null,
      addDir: 'auto',
      addFlip: false,
      snapGuide: null,
      setSnapGuide: (snapGuide) => set({ snapGuide }),
      setAddDir: (addDir) => set({ addDir }),
      addProfileId: null,
      lengthPrompt: null,
      setLengthPrompt: (lengthPrompt) => set({ lengthPrompt }),
      setAddProfileId: (addProfileId) => set({ addProfileId }),
      setAddFlip: (addFlip) => set({ addFlip }),
      tablaMode: 'auto',
      entreMount: 'calada',
      setEntreMount: (entreMount) => set({ entreMount }),
      warnMark: null,
      setWarnMark: (warnMark) => set({ warnMark }),
      markAll: false,
      moveMode: false,
      measures: [],
      setMeasures: (measures) => set({ measures }),
      setMoveMode: (moveMode) => set({ moveMode }),
      setMarkAll: (markAll) => set({ markAll }),
      setTablaMode: (tablaMode) => set({ tablaMode }),
      copyPick: null,
      setCopyPick: (copyPick) => set({ copyPick }),
      setFreeLength: (freeLength) => set({ freeLength }),
      addHint: null,
      preview: null,
      setPreview: (preview) => set({ preview }),
      previewFit: null,
      setPreviewFit: (previewFit) => set({ previewFit }),
      pickOpen: false,
      setPickOpen: (pickOpen) => set({ pickOpen }),
      setAddHint: (addHint) => set({ addHint }),
      setTool: (tool) => set({ tool }),
      restoreMembers: () => get().updateProject({ removed: [] }),

      newProject: (typologyId) => {
        const p = newProjectFromTypology(typologyId);
        p.saved = snapshotOf(p);
        set((s) => ({ projects: [...s.projects, p], currentId: p.id, selection: null, view: 'diseno', ...(s.isolated ? { isolated: null, isoKeys: null, flags: { ...s.flags, hidden: s.isolated } } : {}), ...(getTypology(typologyId).blank ? { tool: 'agregar' as const, freeLength: null } : {}) }));
      },
      openProject: (id) => set((s) => ({ currentId: id, selection: null, view: 'diseno', ...(s.isolated ? { isolated: null, isoKeys: null, flags: { ...s.flags, hidden: s.isolated } } : {}) })),
      duplicateProject: (id, asVariant) => {
        const src = get().projects.find((p) => p.id === id);
        if (!src) return;
        const now = new Date().toISOString();
        const nid = `prj-${Math.random().toString(36).slice(2, 10)}`;
        // variantes ya hechas del mismo mueble (abiertas o sólo guardadas en Mis diseños)
        const sib = new Set([...get().projects.filter((p) => p.variantGroup === src.variantGroup).map((p) => p.name.trim().toLowerCase()), ...get().templates.filter((t) => t.group === src.variantGroup).map((t) => t.name.trim().toLowerCase())]);
        const siblings = Math.max(1, sib.size);
        const copy: Project = {
          ...structuredClone(src),
          id: nid,
          name: asVariant ? uniqueName(`${baseName(src.name)} — Variante ${String.fromCharCode(65 + siblings)}`, get()) : uniqueName(`${src.name} (copia)`, get()),
          variantGroup: asVariant ? src.variantGroup : nid,
          variantName: asVariant ? `Variante ${String.fromCharCode(65 + siblings)}` : 'Base',
          baseOf: undefined,
          createdAt: now,
          updatedAt: now,
        };
        copy.saved = snapshotOf(copy);
        set((s) => ({ projects: [...s.projects, copy], currentId: nid, selection: null }));
        // queda guardada en "Mis diseños" con su propio nombre: Guardar nunca pisa el original
        get().saveTemplate(copy.name);
      },
      deleteProject: (id) =>
        set((s) => {
          const rest = s.projects.filter((p) => p.id !== id);
          if (!rest.length) {
            const p = newProjectFromTypology('escritorio');
            p.saved = snapshotOf(p);
            return { projects: [p], currentId: p.id };
          }
          return { projects: rest, currentId: s.currentId === id ? rest[0].id : s.currentId };
        }),
      importProject: (p) => {
        const nid = get().projects.some((x) => x.id === p.id) ? `prj-${Math.random().toString(36).slice(2, 10)}` : p.id;
        const base = newProjectFromTypology(p.typologyId);
        const merged: Project = { ...base, ...p, id: nid, purchase: { ...base.purchase, ...p.purchase }, loads: { ...base.loads, ...p.loads } };
        merged.saved = snapshotOf(merged);
        set((s) => ({ projects: [...s.projects, merged], currentId: nid, view: 'diseno' }));
      },
      changeTypology: (typologyId) => {
        const t = getTypology(typologyId);
        get().updateProject({ typologyId, params: t.defaults(), jointOverrides: {}, removed: [], loads: { ...get().current().loads, ...(t.defaultLoads?.() ?? {}) } });
        set({ selection: null });
      },

      openBase: (typologyId) => {
        const t = getTypology(typologyId);
        const fresh = newProjectFromTypology(typologyId, `${t.name} (base)`);
        fresh.baseOf = typologyId;
        fresh.saved = snapshotOf(fresh);
        set((s) => {
          const prev = s.projects.find((p) => p.baseOf === typologyId);
          if (prev) {
            const p = { ...fresh, id: prev.id, variantGroup: prev.variantGroup ?? prev.id, createdAt: prev.createdAt };
            return { projects: s.projects.map((x) => (x.id === prev.id ? p : x)), currentId: prev.id, selection: null, view: 'diseno', ...(t.blank ? { tool: 'agregar' as const, freeLength: null } : {}) };
          }
          return { projects: [...s.projects, fresh], currentId: fresh.id, selection: null, view: 'diseno', ...(t.blank ? { tool: 'agregar' as const, freeLength: null } : {}) };
        });
      },
      saveCurrent: () => {
        const p = get().current();
        // le cambiaron el nombre (arriba, en el título): se renombra el mismo diseño, no se crea otro
        const norm = (x: string) => x.trim().toLowerCase();
        const old = p.saved?.name;
        if (old && norm(old) !== norm(p.name) && !get().templates.some((t) => norm(t.name) === norm(p.name)))
          set((s) => ({ templates: s.templates.map((t) => (norm(t.name) === norm(old) ? { ...t, name: p.name.trim() } : t)) }));
        const saved = snapshotOf(p);
        set((s) => ({ projects: s.projects.map((x) => (x.id === p.id ? { ...x, saved } : x)) }));
        get().saveTemplate(p.name);
      },
      saveCurrentAs: (name, keepGroup = false) => {
        const p = get().current();
        const now = new Date().toISOString();
        const nid = `prj-${Math.random().toString(36).slice(2, 10)}`;
        // una variante que se renombra sigue junto a las otras del mismo mueble
        const inGroup = keepGroup;
        const copy: Project = { ...structuredClone(p), id: nid, name: name.trim(), variantGroup: inGroup ? p.variantGroup : nid, variantName: inGroup ? p.variantName : 'Base', createdAt: now, updatedAt: now, baseOf: undefined };
        copy.saved = snapshotOf(copy);
        set((s) => ({ projects: [...s.projects.map((x) => (x.id === p.id && x.saved ? applySnapshot(x, x.saved) : x)), copy], currentId: nid, selection: null }));
        get().saveTemplate(copy.name);
      },
      renameCurrent: (name) => {
        const p = get().current();
        const n = (x: string) => x.trim().toLowerCase();
        const old = p.name;
        set((s) => ({
          projects: s.projects.map((x) => (x.id === p.id ? { ...x, name: name.trim(), saved: x.saved ? { ...x.saved, name: name.trim() } : x.saved } : x)),
          templates: s.templates.map((t) => (n(t.name) === n(old) ? { ...t, name: name.trim(), group: t.group ?? p.variantGroup } : t)),
        }));
      },
      discardChanges: () => {
        const p = get().current();
        if (!p.saved) return;
        set((s) => ({ selection: null, projects: s.projects.map((x) => (x.id === p.id ? applySnapshot(x, x.saved!) : x)) }));
      },
      saveTemplate: (name) => {
        const p = get().current();
        const norm = (x: string) => x.trim().toLowerCase();
        set((s) => {
          const prev = s.templates.find((t) => norm(t.name) === norm(name));
          const tpl: Template = { thumb: captureThumb() ?? prev?.thumb, updatedAt: new Date().toISOString(), id: prev?.id ?? `tpl-${Date.now()}`, name: name.trim(), group: p.variantGroup, typologyId: p.typologyId, params: structuredClone(p.params), createdAt: prev?.createdAt ?? new Date().toISOString(), extraMembers: structuredClone(p.extraMembers ?? []), extraPanels: structuredClone(p.extraPanels ?? []), drawers: structuredClone(p.drawers ?? []), removed: [...p.removed], jointOverrides: structuredClone(p.jointOverrides), memberColors: { ...(p.memberColors ?? {}) }, endCaps: { ...(p.endCaps ?? {}) }, panelGrain: { ...(p.panelGrain ?? {}) }, memberTrim: structuredClone(p.memberTrim ?? {}), frozen: p.frozen, groups: structuredClone(p.groups ?? []), rotations: structuredClone(p.rotations ?? []), labels: { ...(p.labels ?? {}) }, budgets: structuredClone(p.budgets ?? []), leds: structuredClone(p.leds ?? []), cornerModes: { ...(p.cornerModes ?? {}) }, order: prev?.order };
          // mismo nombre → se sobrescribe (y se limpian duplicados viejos)
          if (prev) return { templates: s.templates.filter((t) => t === prev || norm(t.name) !== norm(name)).map((t) => (t === prev ? tpl : t)) };
          return { templates: [...s.templates, tpl] };
        });
      },
      newFromTemplate: (id) => {
        const t = get().templates.find((x) => x.id === id);
        if (!t) return;
        // si ya hay un proyecto con ese nombre, se abre ése (no se crea otra copia)
        const same = get().projects.find((x) => x.name.trim().toLowerCase() === t.name.trim().toLowerCase());
        if (same) return set({ currentId: same.id, selection: null, view: 'diseno' });
        const p = projectFromTemplate(t);
        set((s) => ({ projects: [...s.projects, p], currentId: p.id, view: 'diseno' }));
      },
      applyDrop: (plan) => {
        if (plan.join) for (const id of plan.join.ids) get().setTemplateGroup(id, plan.join.with);
        get().setTemplateOrder(plan.order);
      },
      setTemplateOrder: (ids) => set((s) => ({ templates: s.templates.map((t) => (ids.includes(t.id) ? { ...t, order: ids.indexOf(t.id) } : t)) })),
      collapsedGroups: [],
      budgetView: null,
      setBudgetView: (budgetView) => set({ budgetView }),
      toggleGroupCollapsed: (key) => set((s) => ({ collapsedGroups: s.collapsedGroups.includes(key) ? s.collapsedGroups.filter((k) => k !== key) : [...s.collapsedGroups, key] })),
      setTemplateGroup: (id, withId) =>
        set((s) => {
          const t = s.templates.find((x) => x.id === id);
          if (!t) return {};
          const other = withId ? s.templates.find((x) => x.id === withId) : undefined;
          const g = other ? (other.group ?? `grupo-${other.id}`) : `grupo-${t.id}`;
          const n = (x: string) => x.trim().toLowerCase();
          return {
            templates: s.templates.map((x) => (x.id === id ? { ...x, group: g } : other && x.id === other.id && !other.group ? { ...x, group: g } : x)),
            projects: s.projects.map((p) => (n(p.name) === n(t.name) ? { ...p, variantGroup: g, variantName: other ? (p.variantName === 'Base' ? 'Variante' : p.variantName) : 'Base' } : other && !other.group && n(p.name) === n(other.name) ? { ...p, variantGroup: g } : p)),
          };
        }),
      deleteTemplate: (id) => set((s) => ({ templates: s.templates.filter((t) => t.id !== id) })),
      deleteDesign: (id) => {
        const t = get().templates.find((x) => x.id === id);
        if (!t) return;
        const n = t.name.trim().toLowerCase();
        set((s) => ({ templates: s.templates.filter((x) => x.id !== id) }));
        for (const p of get().projects.filter((x) => x.name.trim().toLowerCase() === n)) get().deleteProject(p.id);
      },
      purgeDrafts: () => {
        const names = new Set(get().templates.map((t) => t.name.trim().toLowerCase()));
        const cur = get().currentId;
        const gone = get().projects.filter((p) => p.id !== cur && !names.has(p.name.trim().toLowerCase()));
        set((s) => ({ projects: s.projects.filter((p) => !gone.includes(p)) }));
        return gone.length;
      },

      upsertCatalog: (col, item) =>
        set((s) => {
          const arr = s.catalog[col] as { id: string }[];
          const i = arr.findIndex((x) => x.id === (item as { id: string }).id);
          const next = i >= 0 ? arr.map((x, k) => (k === i ? item : x)) : [...arr, item];
          return { catalog: { ...s.catalog, [col]: next } };
        }),
      deleteCatalog: (col, id) => set((s) => ({ catalog: { ...s.catalog, [col]: (s.catalog[col] as { id: string }[]).filter((x) => x.id !== id) } })),
      setCatalog: (catalog) => set({ catalog }),
      setUsdRate: (usdRate) => set((s) => ({ catalog: { ...s.catalog, usdRate } })),

      addRemnants: (r) => set((s) => ({ inventory: [...s.inventory, ...r] })),
      removeRemnant: (id) => set((s) => ({ inventory: s.inventory.filter((x) => x.id !== id) })),
    }),
    {
      name: 'perfilab-v1',
      version: 20,
      storage: lazyStorage(),
      // v2: catálogo con precios relevados de cncshop.ar. Se reemplaza el
      // catálogo anterior (sólo tenía 5 precios orientativos); los proyectos se conservan.
      migrate: (persisted, version) => {
        const st = persisted as Partial<State>;
        if (version < 2) st.catalog = createDefaultCatalog();
        else if (version < 3 && st.catalog) {
          // v3: superficies con tipo de alma (cantos y texturas); se conservan precios y perfiles editados
          const fresh = createDefaultCatalog();
          st.catalog = { ...st.catalog, version: 3, surfaces: fresh.surfaces };
        }
        if (version < 6 && st.projects) {
          // v6: guardado manual → lo existente arranca como "guardado"
          st.projects = st.projects.map((p) => (p.saved ? p : { ...p, saved: snapshotOf(p) }));
        }
        if (version < 5 && st.catalog) {
          // v5: vidrio y acrílico, apoyos de vidrio y burletes (se agregan sin tocar lo editado)
          const fresh = createDefaultCatalog();
          const hasS = new Set(st.catalog.surfaces.map((x) => x.id));
          const hasC = new Set(st.catalog.components.map((x) => x.id));
          st.catalog = { ...st.catalog, version: 4, surfaces: [...st.catalog.surfaces, ...fresh.surfaces.filter((x) => !hasS.has(x.id))], components: [...st.catalog.components, ...fresh.components.filter((x) => !hasC.has(x.id))] };
        }
        if (version < 10 && st.catalog) {
          // v7–v10: más vidrios, espejos, fondo de cajón, rieles y tornillos para madera (se agregan sin tocar lo editado)
          const fresh = createDefaultCatalog();
          const hasS = new Set(st.catalog.surfaces.map((x) => x.id));
          const hasC = new Set(st.catalog.components.map((x) => x.id));
          st.catalog = { ...st.catalog, surfaces: [...st.catalog.surfaces, ...fresh.surfaces.filter((x) => !hasS.has(x.id))], components: [...st.catalog.components, ...fresh.components.filter((x) => !hasC.has(x.id))] };
        }
        if (version < 11 && st.catalog) {
          // v11: precios CNC Shop del 08/12/2026 (un solo precio = promedio lista/transferencia), ficha del
          // producto (nombre en la web, imagen, stock, en uso), costo de corte por serie y productos nuevos.
          // Se reemplazan sólo los precios y el proveedor que vinieron de fábrica; lo cargado a mano se conserva.
          const fresh = createDefaultCatalog();
          const hasC = new Set(st.catalog.components.map((x) => x.id));
          const freshSup = fresh.suppliers.find((x) => x.id === 'cncshop')!;
          st.catalog = {
            ...st.catalog,
            components: [...st.catalog.components, ...fresh.components.filter((x) => !hasC.has(x.id))],
            suppliers: st.catalog.suppliers.some((x) => x.id === 'cncshop') ? st.catalog.suppliers.map((x) => (x.id === 'cncshop' ? freshSup : x)) : [freshSup, ...st.catalog.suppliers],
            prices: [...fresh.prices, ...st.catalog.prices.filter((x) => !(x.supplierId === 'cncshop' && x.id.startsWith('cnc-')))],
          };
        }
        if (version < 13 && st.templates) {
          // v13: cada diseño guardado sabe a qué grupo de variantes pertenece (para mostrarlos juntos)
          const projs = (st.projects ?? []) as Project[];
          const n = (x: string) => x.trim().toLowerCase();
          for (const t of st.templates) if (!t.group) t.group = projs.find((p) => n(p.name) === n(t.name))?.variantGroup;
          for (const t of st.templates)
            if (!t.group) {
              const b = n(baseDesignName(t.name));
              t.group = st.templates.find((o) => o.group && n(baseDesignName(o.name)) === b)?.group ?? `nombre:${b}`;
            }
        }
        if (version < 12 && st.catalog) {
          // v12: tope de goma para vidrio apoyado sobre madera
          const fresh = createDefaultCatalog();
          const hasC = new Set(st.catalog.components.map((x) => x.id));
          st.catalog = { ...st.catalog, components: [...st.catalog.components, ...fresh.components.filter((x) => !hasC.has(x.id))] };
        }
        if (version < 20 && st.catalog) {
          // precio de la tira LED (lo que pagó el usuario) y su proveedor "Compra propia"
          const fresh = createDefaultCatalog();
          const hasS = new Set(st.catalog.suppliers.map((x) => x.id));
          const hasP = new Set(st.catalog.prices.map((x) => x.id));
          st.catalog = {
            ...st.catalog,
            suppliers: [...st.catalog.suppliers, ...fresh.suppliers.filter((x) => !hasS.has(x.id))],
            prices: [...st.catalog.prices, ...ledPrices().filter((x) => !hasP.has(x.id))],
          };
        }
        if (version < 19 && st.catalog) {
          // escuadra triple = esquinero con brazos en las ranuras de afuera: nombres y notas nuevas
          const fresh = createDefaultCatalog();
          const ids = new Set(['conector-triple-4040', 'conector-triple-3030', 'conector-triple-2020', 'prisionero-escuadra-triple']);
          st.catalog = { ...st.catalog, components: st.catalog.components.map((c) => (ids.has(c.id) ? { ...c, name: fresh.components.find((f) => f.id === c.id)?.name ?? c.name, notes: fresh.components.find((f) => f.id === c.id)?.notes ?? c.notes } : c)) };
        }
        if (version < 17 && st.catalog) {
          // precios ESTIMADOS para el perfil y las piezas 3030 (no hay proveedor todavía)
          const has = new Set(st.catalog.prices.map((x) => x.id));
          const hasItem = new Set(st.catalog.prices.map((x) => x.itemId));
          const est = estimated3030Prices(st.catalog.prices).filter((x) => !has.has(x.id) && !hasItem.has(x.itemId));
          if (est.length) st.catalog = { ...st.catalog, prices: [...st.catalog.prices, ...est] };
        }
        if (version < 16 && st.catalog) {
          // piezas 3030 que faltaban (cubo de esquina, articulada, panel, bisagras) y tornillos martillo para ranura 8 en 3030
          const fresh = createDefaultCatalog();
          const hasC = new Set(st.catalog.components.map((x) => x.id));
          const ser = new Set(['tornillo-martillo-m8x20', 'tornillo-martillo-m8x40']);
          st.catalog = {
            ...st.catalog,
            components: [...st.catalog.components.map((c) => (ser.has(c.id) && !c.series.includes('30') ? { ...c, series: [...c.series, '30'] } : c)), ...fresh.components.filter((x) => !hasC.has(x.id))],
          };
        }
        if (version < 15 && st.catalog) {
          // uniones de esquina modeladas: tornillos del bloque, prisioneros y descripciones nuevas
          const fresh = createDefaultCatalog();
          const hasC = new Set(st.catalog.components.map((x) => x.id));
          const upd = new Set(['union-triple-externa-4040', 'union-triple-externa-2020', 'conector-triple-4040']);
          st.catalog = {
            ...st.catalog,
            components: [...st.catalog.components.map((c) => (upd.has(c.id) ? { ...c, name: fresh.components.find((x) => x.id === c.id)?.name ?? c.name, notes: fresh.components.find((x) => x.id === c.id)?.notes ?? c.notes } : c)), ...fresh.components.filter((x) => !hasC.has(x.id))],
          };
        }
        if (version < 14 && st.catalog) {
          // escuadras 3030 (interna, exterior, triple)
          const fresh = createDefaultCatalog();
          const hasC = new Set(st.catalog.components.map((x) => x.id));
          st.catalog = { ...st.catalog, components: [...st.catalog.components, ...fresh.components.filter((x) => !hasC.has(x.id))] };
        }
        if (version < 4 && st.templates) {
          // v4: diseños con el mismo nombre se sobrescriben → quedarse con el más nuevo de cada nombre
          const byName = new Map<string, Template>();
          for (const t of st.templates) {
            const k = t.name.trim().toLowerCase();
            const prev = byName.get(k);
            if (!prev || t.createdAt > prev.createdAt) byName.set(k, t);
          }
          st.templates = st.templates.filter((t) => byName.get(t.name.trim().toLowerCase()) === t);
        }
        return st as State;
      },
      // los cambios sin guardar NO se escriben: al recargar, cada proyecto vuelve a su último "Guardar"
      partialize: (s) => ({ layout: s.layout, recentColors: s.recentColors, catalog: s.catalog, projects: s.projects.map((p) => (p.saved ? { ...p, panelGrain: undefined, memberTrim: undefined, frozen: undefined, drawers: undefined, ...p.saved } : p)), currentId: s.currentId, templates: s.templates, inventory: s.inventory, collapsedGroups: s.collapsedGroups }),
    },
  ),
);

/** proyecto armado desde un diseño guardado (sin tocar el estado) */
export function projectFromTemplate(t: Template): Project {
  const p = newProjectFromTypology(t.typologyId, t.name);
  p.params = structuredClone(t.params);
  p.extraMembers = structuredClone(t.extraMembers ?? []);
  p.extraPanels = structuredClone(t.extraPanels ?? []);
  p.drawers = structuredClone(t.drawers ?? []);
  p.removed = [...(t.removed ?? [])];
  p.jointOverrides = structuredClone(t.jointOverrides ?? {});
  p.memberColors = { ...(t.memberColors ?? {}) };
  p.endCaps = { ...(t.endCaps ?? {}) };
  p.panelGrain = { ...(t.panelGrain ?? {}) };
  p.memberTrim = structuredClone(t.memberTrim ?? {});
  p.frozen = t.frozen;
  p.groups = structuredClone(t.groups ?? []);
  p.rotations = structuredClone(t.rotations ?? []);
  p.labels = { ...(t.labels ?? {}) };
  p.budgets = structuredClone(t.budgets ?? []);
  p.leds = structuredClone(t.leds ?? []);
  p.cornerModes = { ...(t.cornerModes ?? {}) };
  if (t.group) p.variantGroup = t.group;
  p.saved = snapshotOf(p);
  return p;
}

export function snapshotOf(p: Project): ProjectSnapshot {
  return structuredClone({
    name: p.name,
    typologyId: p.typologyId,
    params: p.params,
    removed: p.removed,
    jointOverrides: p.jointOverrides,
    extraMembers: p.extraMembers ?? [],
    extraPanels: p.extraPanels ?? [],
    ...(p.drawers?.length ? { drawers: p.drawers } : {}),
    memberColors: p.memberColors ?? {},
    freeScrews: p.freeScrews ?? [],
    endCaps: p.endCaps ?? {},
    ...(p.panelGrain && Object.keys(p.panelGrain).length ? { panelGrain: p.panelGrain } : {}),
    ...(p.memberTrim && Object.keys(p.memberTrim).length ? { memberTrim: p.memberTrim } : {}),
    ...(p.frozen ? { frozen: true } : {}),
    ...(p.groups?.length ? { groups: p.groups } : {}),
    ...(p.rotations?.length ? { rotations: p.rotations } : {}),
    ...(p.labels && Object.keys(p.labels).length ? { labels: p.labels } : {}),
    ...(p.budgets?.length ? { budgets: p.budgets } : {}),
    ...(p.leds?.length ? { leds: p.leds } : {}),
    ...(p.cornerModes && Object.keys(p.cornerModes).length ? { cornerModes: p.cornerModes } : {}),
  });
}

export function applySnapshot(p: Project, s: ProjectSnapshot): Project {
  return { ...p, panelGrain: undefined, memberTrim: undefined, frozen: undefined, groups: undefined, rotations: undefined, labels: undefined, budgets: undefined, leds: undefined, cornerModes: undefined, ...structuredClone(s), saved: s, updatedAt: new Date().toISOString() };
}

/** ¿Hay cambios sin guardar? */
export function isDirty(p: Project): boolean {
  return !p.saved || JSON.stringify(snapshotOf(p)) !== JSON.stringify(p.saved);
}

/** perfil con el que se crean las piezas nuevas: el elegido en ＋ Perfil, o el predeterminado del diseño
 *  (undefined = como siempre: el mismo perfil de la pieza de la que sale) */
export function newProfileOf(p: Project, chosen: string | null): string | undefined {
  return chosen ?? ((p.params.newProfileId as string | undefined) || undefined);
}
