// ============================================================================
// Modelo de dominio. Unidades: milímetros (mm), kilogramos (kg), moneda ARS/USD.
// Sistema de coordenadas del mueble: X = ancho (izq → der), Y = profundidad
// (frente → fondo), Z = altura (suelo → arriba). Origen en la esquina
// frontal-izquierda-inferior del volumen envolvente del mueble.
// ============================================================================

export type Axis = 'x' | 'y' | 'z';
export type Vec3 = [number, number, number];
export type Currency = 'ARS' | 'USD';
/** publicado = precio de lista publicado en la web del proveedor (no es una cotización). */
export type DataStatus = 'confirmado' | 'publicado' | 'estimado' | 'a-confirmar';

// ---------------------------------------------------------------- Catálogo --

/** Modelo específico de perfil (no el tamaño nominal). Dos "4040" de distintos
 *  fabricantes son modelos distintos. */
export interface ProfileModel {
  id: string;
  name: string;
  nominal: string; // '4040', '2040', ...
  series: string; // familia estética / modular: '20', '30', '40'
  manufacturer: string | null;
  width: number; // mm (dimensión menor o igual)
  height: number; // mm
  module: number; // tamaño de celda: 20, 30, 40
  slot: {
    opening: number; // ancho de ranura en la cara (mm)
    neckDepth: number; // espesor del labio
    innerWidth: number; // ancho interior de la cámara en T
    innerDepth: number; // profundidad total de la cámara desde la cara
  };
  wallThickness: number | null;
  /** radio del empalme de las esquinas exteriores (mm) */
  cornerRadius?: number;
  axial: {
    /** orificios axiales por celda (central) */
    centerBore: boolean;
    /** orificios axiales en las esquinas de cada celda */
    cornerBores: boolean;
    totalFixingPoints: number | null; // dato del fabricante (p.ej. 5 en Aluar 4040)
    diameter: number | null; // Ø del orificio central (mm)
    threaded: 'si' | 'no' | 'desconocido';
    thread: string | null; // rosca si viene roscado, p.ej. 'M8'
  };
  alloy: string | null;
  temper: string | null;
  weightPerM: number | null; // kg/m
  area: number | null; // mm²
  /** Inercia respecto del eje paralelo al ANCHO (flexión con la ALTURA vertical). mm⁴ */
  Ix: number | null;
  /** Inercia respecto del eje paralelo a la ALTURA (flexión con el ANCHO vertical). mm⁴ */
  Iy: number | null;
  Wx: number | null; // mm³
  Wy: number | null; // mm³
  youngModulus: number | null; // MPa
  yieldStrength: number | null; // MPa (Rp0.2)
  finishes: string[];
  slotSystem: string; // p.ej. 'ranura-8' — compatibilidad de accesorios
  stockLengths: number[];
  unconfirmed: string[]; // campos cuyo valor es típico / no confirmado por el fabricante
  notes: string;
}

export type ComponentCategory =
  | 'escuadra'
  | 'tornillo'
  | 'tuerca'
  | 'conector'
  | 'nivelador'
  | 'tapa'
  | 'cubreranura'
  | 'fijacion-tablero'
  | 'apoyo-vidrio'
  | 'burlete'
  | 'riel-cajon'
  | 'otro';

export interface ComponentItem {
  id: string;
  name: string;
  category: ComponentCategory;
  description: string;
  series: string[]; // series de perfil compatibles ('40', '20', ...)
  slotSystem: string | null;
  thread: string | null; // 'M8'
  length: number | null; // mm (tornillos)
  headDiameter: number | null;
  headHeight: number | null;
  standard: string | null; // 'DIN 912', 'ISO 7380', ...
  material: string;
  /** componentes adicionales necesarios por unidad (p.ej. escuadra → 2 tornillos + 2 tuercas) */
  kit: { itemId: string; qty: number }[];
  /** precio por unidad de 'unit' */
  unit: 'unidad' | 'm';
  notes: string;
}

export type PanelCore = 'mdf' | 'multilaminado' | 'macizo' | 'aglomerado' | 'vidrio' | 'acrilico';

export interface SurfaceMaterial {
  id: string;
  name: string;
  density: number | null; // kg/m³
  color: string;
  /** tipo de alma: define cómo se ven los cantos */
  core?: PanelCore;
  /** especie de madera (macizos) */
  species?: string | null;
  /** cara de fábrica: 'fenolico' = film fenólico marrón, 'melamina', o sin recubrimiento */
  factoryFace?: 'natural' | 'fenolico' | 'melamina';
  plyThickness?: number | null; // mm por chapa (multilaminados)
  thicknesses: number[];
  notes: string;
}

export interface Supplier {
  id: string;
  name: string;
  url: string;
  notes: string;
  cutService: {
    available: boolean | null;
    minLength: number | null;
    tolerance: number | null;
    costPerCut: number | null; // ARS
    /** costo por serie de perfil (reemplaza a costPerCut para esas series): cobra `cost` por pieza menor a underLength (null = siempre) */
    rules?: { nominals: string[]; underLength: number | null; cost: number }[];
  };
  machiningCostPerHole: number | null;
  tappingCostPerThread: number | null;
  shipping: number | null;
  /** largo máximo de pieza que el proveedor despacha por envío estándar (mm) */
  maxShipLength: number | null;
}

export interface PriceEntry {
  id: string;
  itemId: string; // profile id, component id o surface id
  supplierId: string;
  price: number;
  currency: Currency;
  unit: 'm' | 'unidad' | 'm2' | 'barra';
  barLength: number | null; // si unit = 'barra'
  /** se vende sólo en packs de N unidades (precio expresado por unidad) */
  packSize: number | null;
  /** acabado al que corresponde el precio (perfiles): 'natural', 'anodizado', 'anodizado-negro' */
  finish: string | null;
  date: string; // ISO
  paymentMethod: string; // 'transferencia', 'tarjeta', 'efectivo', ...
  minQty: number;
  status: DataStatus;
  url: string;
  notes: string;
  /** nombre del producto en la web del proveedor */
  supplierName?: string;
  /** imagen del producto (se carga directo del link) */
  imageUrl?: string;
  /** stock que mostraba la web a la fecha (unidades de venta) */
  stock?: number | null;
  /** elegido por el usuario ('si') o equivalente sugerido */
  inUse?: 'si' | 'sugerido' | null;
}

export interface Catalog {
  version: number;
  profiles: ProfileModel[];
  components: ComponentItem[];
  surfaces: SurfaceMaterial[];
  suppliers: Supplier[];
  prices: PriceEntry[];
  usdRate: number | null; // ARS por USD
}

// ---------------------------------------------------------------- Ensamble --

export type MemberRole =
  | 'pata'
  | 'larguero-superior'
  | 'travesano-superior'
  | 'larguero-inferior'
  | 'travesano-inferior'
  | 'refuerzo';

export type EndKind = 'libre' | 'tope' | 'nivelador' | 'tapon' | 'oculto';

export interface MemberEnd {
  kind: EndKind; // libre = extremo visible; tope = apoya contra otra pieza
  cap: boolean; // lleva tapa terminal
  covered: boolean; // tapado por otra pieza (p.ej. pata bajo larguero)
}

export type MachiningKind =
  | 'perforacion-pasante'
  | 'perforacion-acceso'
  | 'roscado-extremo'
  | 'alojamiento-cabeza';

export interface Machining {
  kind: MachiningKind;
  /** posición a lo largo del eje de la pieza, desde el extremo A (mm) */
  position: number;
  /** cara de entrada expresada en dirección mundial: '+x','-y', etc. Para roscado de extremo: 'A' | 'B'. */
  face: string;
  /** eje mundial de la perforación (para pasantes) */
  axis: Axis | null;
  /** desplazamiento transversal respecto del eje de la pieza, medido sobre el
   *  tercer eje (ni el de la pieza ni el de la perforación). mm */
  offset: number;
  diameter: number;
  depth: number | 'pasante';
  thread: string | null;
  jointId: string;
  note: string;
}

export interface Member {
  id: string; // P01...
  key: string; // clave semántica estable (para overrides)
  role: MemberRole;
  label: string;
  profileId: string;
  axis: Axis;
  /** centro de la sección en el extremo A */
  start: Vec3;
  length: number;
  /** eje mundial sobre el que se ubica el ANCHO del perfil */
  widthAxis: Axis;
  optional: boolean;
  group: string;
  ends: [MemberEnd, MemberEnd];
  machining: Machining[];
}

export type JointMethod = 'tornillo-axial' | 'solo-escuadras' | 'anclaje-oculto';
export type BracketType = 'interna' | 'exterior' | 'ninguna';

export interface JointSpec {
  method: JointMethod;
  bracketType: BracketType;
  bracketCount: number;
  /** lados elegidos a mano para las escuadras (+1 / −1 sobre el eje de la pieza continua). Sin definir = automático. */
  bracketSides?: number[];
  /** orificios axiales usados por los tornillos (coordenadas u,v de la sección de la pieza a tope). Sin definir = centros. */
  screwPoints?: [number, number][];
}

/** Escuadra ubicada en una unión (posición válida dentro del mueble). */
export interface BracketPlacement {
  jointId: string;
  jointKey: string;
  side: number;
  type: 'interna' | 'exterior';
  itemId: string;
  used: boolean; // false = posición posible pero sin escuadra (para la herramienta de ubicación)
  /** geometría del rincón: a = pieza a lo largo de la cual va un ala; b = pieza cuyo extremo forma el rincón */
  a: string;
  b: string;
  point: Vec3;
  direction: Vec3;
  label: string;
}

export interface Joint {
  id: string; // U01...
  key: string;
  group: string; // 'pata-larguero', 'travesano-larguero', 'refuerzo-pata'
  label: string;
  /** pieza continua que recibe la perforación transversal */
  a: string; // member key
  /** pieza que apoya con su extremo */
  b: string; // member key
  bEnd: 0 | 1;
  /** dirección mundial desde b hacia a */
  direction: Vec3;
  point: Vec3; // centro del contacto
  spec: JointSpec;
}

export interface PanelLook {
  core: PanelCore;
  coreSpecies: string | null;
  coreColor: string;
  plyThickness: number;
  face: { type: 'natural' | 'fenolico' | 'chapa' | 'melamina'; species: string | null; color: string };
  edge: { type: 'visible' | 'tapacanto-madera' | 'tapacanto-melamina'; species: string | null; color: string };
  /** laca / barniz sobre la madera a la vista */
  coat?: 'mate' | 'satinado' | 'brillante';
}

/** Tabla calada: encastrada en las ranuras con una lengüeta perimetral. */
export interface PanelInset {
  tongueThickness: number; // mm
  tongueDepth: number; // penetración en la ranura (mm)
  tongueBottom: number; // distancia de la cara inferior de la tabla a la cara inferior de la lengüeta
  rebateTop: number; // material a rebajar desde la cara superior
  rebateBottom: number; // material a rebajar desde la cara inferior
  cutSize: [number, number]; // medida de corte del tablero (con lengüetas)
  strips: { min: Vec3; size: Vec3; edge?: EdgeKey }[]; // lengüetas (las de los costados cubren las esquinas)
}

export type EdgeKey = 'u0' | 'u1' | 'v0' | 'v1';
/** calado de un borde, a mano: on = siempre (también sin perfil, p. ej. galce para apoyar un vidrio), off = nunca */
export interface EdgeTongue {
  on?: boolean;
  /** cuánto sobresale la lengüeta del cuerpo (mm) */
  depth?: number;
  /** espesor de la lengüeta (mm) */
  t?: number;
  /** altura de la cara de abajo de la lengüeta, medida desde la cara de abajo de la tabla (mm) */
  at?: number;
}

export interface Panel {
  id: string;
  key: string;
  label: string;
  materialId: string;
  /** cuerpo visible de la tabla */
  min: Vec3;
  size: Vec3;
  color: string;
  look: PanelLook;
  inset: PanelInset | null;
  /** radio de redondeo de las aristas visibles (mm) */
  edgeRadius?: number;
  /** recortes rectangulares (en planta, coordenadas absolutas) para que pasen perfiles verticales */
  notches?: { min: [number, number]; max: [number, number] }[];
  /** forma libre: contorno en planta (coordenadas absolutas); min/size es su caja */
  outline?: [number, number][];
  /** perfil del canto arriba / abajo (si falta: edgeRadius en todas las aristas) */
  edgeProfile?: { top: EdgeProfile; bottom: EdgeProfile };
  /** forma para listas y planos: 'circular Ø600', 'esquinas R30'… */
  shapeNote?: string;
  /** dirección de la veta en la cara (eje del mueble); sin dato: a lo largo del lado más largo */
  grain?: 'x' | 'y';
  /** tabla parada: eje perpendicular a sus caras (sin dato = z, acostada) */
  normal?: 'x' | 'y';
  /** conjunto al que pertenece (p. ej. "Cajón 1"): se lista agrupado */
  group?: string;
  /** trabajos además del corte (ranuras, agujeros, ruteado) para planos y lista de materiales */
  works?: string[];
  /** agujeros pasantes de arriba abajo (tornillos a través de la tabla), con cajeado para la cabeza */
  holes?: { at: [number, number]; d: number; cb?: { d: number; depth: number }; tag?: string }[];
  /** vidrio/acrílico: piezas que tiene debajo al alcance de los apoyos (para elegir en cuáles van) */
  supports?: { key: string; name: string; top: number; used: boolean; why?: 'bajo' | 'quitado' }[];
  /** medida de corte si no es la cara visible (p. ej. fondo de cajón que entra en ranuras) */
  cut?: [number, number];
}

/**
 * Cajón automático: se arma solo (frente, costados, contrafrente, trasera, fondo,
 * rieles y tornillos) dentro del hueco `min`–`max` (coordenadas del mueble, mm).
 */
export interface DrawerDef {
  id: string;
  /** terminación propia del frente y de la caja (cara, enchapado, color, cantos, laca) */
  frontFinish?: PanelFinish;
  boxFinish?: PanelFinish;
  name?: string;
  /** hueco disponible (caja libre entre costados, piso, techo y fondo) */
  min: Vec3;
  max: Vec3;
  /** cara por donde se abre */
  front: 'y-' | 'y+' | 'x-' | 'x+';
  /** frente dentro del hueco (al ras) o por delante, tapándolo */
  mount?: 'embutido' | 'superpuesto';
  /** luz entre el frente embutido y el hueco (mm por lado) */
  gap?: number;
  /** superpuesto: cuánto pasa el frente más allá del hueco en cada lado (mm) */
  overlap?: number;
  frontT?: number;
  frontMaterialId?: string | null;
  boxT?: number;
  boxMaterialId?: string | null;
  bottomT?: number;
  bottomMaterialId?: string | null;
  /** riel (componente del catálogo, categoría riel-cajon) */
  slide?: string;
  /** largo del riel; sin dato = el mayor que entra */
  slideLen?: number;
}

export interface DrawerSlide {
  id: string;
  drawer: string;
  itemId: string;
  min: Vec3;
  max: Vec3;
  length: number;
}

export interface HardwareUse {
  itemId: string;
  qty: number;
  jointId: string | null;
  reason: string;
}

export type Severity = 'error' | 'advertencia' | 'info';
export interface Warning {
  severity: Severity;
  code: string;
  message: string;
  refs: string[]; // ids de piezas / uniones
}

export interface Screw {
  jointId: string;
  itemId: string | null;
  from: Vec3; // asiento de la cabeza
  to: Vec3; // punta
  diameter: number;
  headDiameter: number;
  headHeight: number;
  /** cabeza escondida dentro de la ranura de la cara opuesta */
  hidden: boolean;
  jointKey: string;
  /** orificio axial usado (coordenadas de la sección de la pieza a tope) */
  uv: [number, number];
}

export interface Assembly {
  typologyId: string;
  /** nivel del piso (donde apoyan las patas) */
  floorZ?: number;
  members: Member[];
  joints: Joint[];
  panels: Panel[];
  hardware: HardwareUse[];
  screws: Screw[];
  brackets: BracketPlacement[];
  warnings: Warning[];
  bbox: { min: Vec3; max: Vec3 };
  notes: string[];
  /** apoyos de goma de una tabla de vidrio/acrílico */
  pads?: GlassPad[];
  slides?: DrawerSlide[];
  /** esquinas de 3 perfiles (uno por eje) y la unión que lleva cada una */
  corners?: CornerNode[];
}

export type CornerMode = 'normal' | 'bloque' | 'triple';

/** Esquina donde llegan 3 perfiles, uno por eje (uno parado y dos acostados). */
export interface CornerNode {
  key: string;
  /** claves de los perfiles: [parado (z), acostado en x, acostado en y] */
  members: [string, string, string];
  /** cruce de los ejes de los tres perfiles */
  center: Vec3;
  /** hacia dónde sigue cada perfil desde el nudo, por eje [x, y, z] (+1 / −1) */
  dirs: Vec3;
  mode: CornerMode;
  /** medida nominal de los perfiles (vacía si son distintos) */
  nominal: string;
  module: number;
  /** pieza del catálogo para cada tipo (null = no hay para esta medida) */
  blockItem: string | null;
  tripleItem: string | null;
}

export interface GlassPad {
  id: string;
  kind: 'acceso' | 'ranura' | 'adhesivo';
  itemId: string;
  /** centro de la base inferior del tope (dentro del agujero para 'acceso') */
  base: Vec3;
  /** altura total hasta donde apoya el vidrio */
  top: number;
  d: number;
  /** tabla agregada a la que pertenece (los de la tapa principal no lo llevan) */
  panel?: string;
}

// ---------------------------------------------------------------- Proyecto --

export interface Project {
  id: string;
  name: string;
  typologyId: string;
  params: Record<string, unknown>;
  /** overrides por unión: key → spec */
  jointOverrides: Record<string, Partial<JointSpec>>;
  /** piezas eliminadas manualmente (claves semánticas) */
  removed: string[];
  /** perfiles agregados a mano, definidos entre dos perfiles existentes */
  extraMembers?: ExtraMember[];
  extraPanels?: ExtraPanel[];
  /** cajones automáticos */
  drawers?: DrawerDef[];
  /** color individual por pieza (clave → color); tiene prioridad sobre el acabado general */
  memberColors?: Record<string, string>;
  /** tornillos ubicados a mano */
  freeScrews?: FreeScrew[];
  /** piezas agrupadas: un clic en cualquiera selecciona todas */
  groups?: PieceGroup[];
  /** giros sólo de vista (alrededor de un eje vertical): no cambian medidas ni planos */
  rotations?: ViewRotation[];
  /** nombres puestos a mano a las piezas del diseño base (perfiles y tablas), por clave */
  labels?: Record<string, string>;
  /** presupuestos separados dentro del mismo archivo (varios muebles en el mismo modelo) */
  budgets?: BudgetPart[];
  /** tiras LED dentro de las canaletas de los perfiles */
  leds?: LedStrip[];
  /** unión elegida en cada esquina de 3 perfiles (clave esq3:…); sin dato = normal */
  cornerModes?: Record<string, CornerMode>;
  /** tapas terminales a gusto: "claveDePieza:0|1" → con/sin tapa (sólo extremos visibles) */
  endCaps?: Record<string, boolean>;
  /** dirección de la veta elegida por tabla (clave de la tabla → eje) */
  panelGrain?: Record<string, 'x' | 'y'>;
  /** piezas base estiradas/acortadas una por una: key → [mm en el extremo 0, mm en el extremo 1] (+ alarga) */
  memberTrim?: Record<string, [number, number]>;
  /** diseño base aceptado: todas las piezas son sueltas y el panel izquierdo ya no las genera */
  frozen?: boolean;
  /** última versión guardada a mano (Guardar); lo demás es el borrador en curso */
  saved?: ProjectSnapshot;
  /** diseño base de una tipología (se abre siempre limpio; Guardar crea un diseño propio) */
  baseOf?: string;
  purchase: PurchaseSettings;
  loads: LoadSettings;
  variantGroup: string;
  variantName: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseSettings {
  preferredSupplierId: string | null;
  paymentMethod: string | null;
  profileMode: 'cortes' | 'barras';
  stockLengths: number[];
  kerf: number;
  endTrim: number;
  tolerance: number;
  minReusable: number;
  useInventory: boolean;
  shipping: number;
  discountPct: number;
  currency: Currency;
  /** costo por corte si el proveedor no informa (null = desconocido) */
  costPerCutOverride: number | null;
  costPerHoleOverride: number | null;
  costPerThreadOverride: number | null;
}

export interface LoadSettings {
  distributedKg: number; // objetos repartidos sobre la tabla
  pointKg: number; // carga puntual
  pointPosX: number; // 0..1 a lo largo del larguero
  persons: number;
  personKg: number;
  deflectionLimit: number; // L/n
}

export interface Template {
  id: string;
  name: string;
  /** lugar en "Mis diseños" cuando el usuario los reordena (arrastrando) */
  order?: number;
  typologyId: string;
  params: Record<string, unknown>;
  /** grupo de variantes (las del mismo mueble se muestran juntas) */
  group?: string;
  groups?: PieceGroup[];
  rotations?: ViewRotation[];
  labels?: Record<string, string>;
  budgets?: BudgetPart[];
  leds?: LedStrip[];
  /** unión elegida en cada esquina de 3 perfiles (clave esq3:…); sin dato = normal */
  cornerModes?: Record<string, CornerMode>;
  createdAt: string;
  extraMembers?: ExtraMember[];
  extraPanels?: ExtraPanel[];
  /** cajones automáticos */
  drawers?: DrawerDef[];
  endCaps?: Record<string, boolean>;
  panelGrain?: Record<string, 'x' | 'y'>;
  /** piezas base estiradas/acortadas una por una: key → [mm en el extremo 0, mm en el extremo 1] (+ alarga) */
  memberTrim?: Record<string, [number, number]>;
  /** diseño base aceptado: todas las piezas son sueltas y el panel izquierdo ya no las genera */
  frozen?: boolean;
  removed?: string[];
  jointOverrides?: Record<string, Partial<JointSpec>>;
  memberColors?: Record<string, string>;
  /** miniatura (jpeg dataURL) tomada al guardar */
  thumb?: string;
  updatedAt?: string;
}

export interface RemnantPiece {
  id: string;
  profileId: string;
  length: number;
  source: string;
  createdAt: string;
}

/**
 * Perfil agregado por el usuario como "puente" entre dos perfiles paralelos
 * existentes. Se guarda en forma relativa (claves + posición), así sigue a la
 * estructura cuando cambian las medidas.
 */
export interface ExtraMember {
  id: string;
  a: string; // clave de la pieza de origen
  b: string; // clave de la pieza de enfrente (paralela a la de origen)
  dir: Axis; // eje del perfil nuevo
  pos: number; // posición a lo largo de la pieza A, desde su extremo A (mm)
  offset: number; // corrimiento sobre el tercer eje respecto del centro de A (mm)
  profileId: string | null; // null = mismo perfil que A
  orientation: 'canto' | 'plano';
  /** 'puente' (por defecto): va hasta la pieza paralela de enfrente. 'libre': sale de la cara con un largo fijo.
   *  'fijo': pieza suelta con posición propia (start, dir, length): no depende de ninguna otra; sus uniones salen de lo que toca. */
  kind?: 'puente' | 'libre' | 'extremo' | 'fijo';
  /** 'fijo': centro de la sección en el extremo A */
  start?: Vec3;
  /** 'fijo': eje sobre el que va el ancho del perfil */
  widthAxis?: Axis;
  role?: MemberRole;
  label?: string;
  group?: string;
  /** 'fijo': extremos guardados (pie de pata, tapas); los que tocan otra pieza pasan a "a tope" solos */
  ends?: [MemberEnd, MemberEnd];
  /** 'extremo': extremo de la pieza A contra el que se apoya el perfil nuevo (0 = A, 1 = B) */
  end?: 0 | 1;
  /** sentido de salida desde la cara (sólo 'libre') */
  sign?: 1 | -1;
  /** largo (sólo 'libre'), mm */
  length?: number;
  /** perfiles libres: el extremo libre llega hasta la cara de esta pieza (y la sigue si cambian las medidas) */
  to?: string;
  /** pie propio de esta pata (si llega al piso); sin definir = el pie general del diseño */
  foot?: 'nivelador' | 'tapon' | 'ninguno';
  /** origen: una pieza (a = clave de pieza) o una tabla (a = clave de tabla; pos/offset = x/y desde su esquina) */
  base?: 'pieza' | 'tabla';
}

/** Lo que se guarda con "Guardar" (el diseño, sin datos de compra). */
export interface PieceGroup {
  id: string;
  keys: string[];
}
export interface ViewRotation {
  id: string;
  keys: string[];
  /** grados, antihorario visto desde arriba */
  angle: number;
  /** eje vertical por (x, y) */
  pivot: [number, number];
}

export interface BudgetPart {
  id: string;
  name: string;
  /** piezas del mueble (claves de perfiles, tablas y cajones) */
  keys: string[];
}

export interface ProjectSnapshot {
  budgets?: BudgetPart[];
  leds?: LedStrip[];
  /** unión elegida en cada esquina de 3 perfiles (clave esq3:…); sin dato = normal */
  cornerModes?: Record<string, CornerMode>;
  groups?: PieceGroup[];
  rotations?: ViewRotation[];
  labels?: Record<string, string>;
  name: string;
  typologyId: string;
  params: Project['params'];
  removed: string[];
  jointOverrides: Project['jointOverrides'];
  extraMembers: ExtraMember[];
  extraPanels: ExtraPanel[];
  drawers?: DrawerDef[];
  memberColors: Record<string, string>;
  freeScrews: FreeScrew[];
  endCaps: Record<string, boolean>;
  panelGrain?: Record<string, 'x' | 'y'>;
  /** piezas base estiradas/acortadas una por una: key → [mm en el extremo 0, mm en el extremo 1] (+ alarga) */
  memberTrim?: Record<string, [number, number]>;
  /** diseño base aceptado: todas las piezas son sueltas y el panel izquierdo ya no las genera */
  frozen?: boolean;
}

/** Tabla agregada: apoya sobre el grupo de perfiles horizontales conectados a la pieza `a`. */
export interface ExtraPanel {
  id: string;
  /** nombre en listas y planos (si no, "Tabla agregada N") */
  name?: string;
  /** redondeo de aristas propio (mm); sin definir = el general de Terminación */
  edgeRadius?: number;
  a: string;
  thickness: number;
  overhang: number;
  materialId?: string | null;
  /** apoyada sobre los perfiles (por defecto) o calada en sus ranuras */
  mount?: 'apoyada' | 'calada';
  /** calada: lado hacia el que está el vano (respecto de la pieza a) y posición del clic a lo largo de ella */
  side?: 1 | -1;
  at?: number;
  /** perfiles que limitan la tabla (elegidos a mano o calculados al agregarla) */
  bounds?: string[];
  /** punto (x, y) dentro de la zona buscada, para desempatar lados abiertos */
  hint?: [number, number];
  /** forma libre: contorno en planta marcado punto por punto (siempre apoyada) */
  outline?: [number, number][];
  /** altura de apoyo de la forma libre si la pieza `a` ya no existe */
  z?: number;
  /**
   * Tabla entre dos perfiles paralelos, en cualquier plano (también parada sobre
   * su canto). Medidas propias en coordenadas del mueble (no sigue a los perfiles).
   */
  plane?: PanelPlane;
  /** terminación propia (mismas claves que las opciones generales); lo que falta sigue a la general */
  finish?: PanelFinish;
  /** vidrio / espejo / acrílico apoyado: cómo y dónde apoya sobre los perfiles */
  glass?: ExtraGlassSupport;
  /**
   * calada: qué bordes se calan solos al quedar contra un perfil (al estirarla o moverla).
   * auto = acostada todos, parada sólo los laterales; todos; manual = sólo los que tenía.
   */
  tongueEdges?: 'auto' | 'todos' | 'manual';
  /**
   * calada (madera): altura de la tabla. La lengüeta queda siempre en la ranura; lo que se mueve es la tabla.
   * ras = cara de arriba al ras del perfil (si el espesor alcanza); centrada = lengüeta en el medio del espesor;
   * libre = `insetDrop` mm por debajo del ras (negativo = sobresale).
   */
  insetAlign?: 'ras' | 'centrada' | 'libre';
  insetDrop?: number;
  /** apoyada sobre otra tabla (su cara de arriba o la de una de sus lengüetas): sigue su altura */
  restOn?: { panel: string; edge?: EdgeKey };
  /** forma en planta (tablas acostadas no caladas): rectángulo (por defecto) o círculo inscripto */
  shape?: 'rect' | 'circulo';
  /** esquinas del rectángulo en planta: [x0y0, x1y0, x1y1, x0y1] */
  corners?: CornerCut[];
  /** perfil del canto en la arista de arriba y en la de abajo (sin definir = redondeo de aristas) */
  edgeTop?: EdgeProfile;
  edgeBottom?: EdgeProfile;
}

/** Esquina de una tabla en planta: viva, redondeada (radio) o con chaflán (cateto). */
export interface CornerCut {
  type: 'recta' | 'radio' | 'chaflan';
  size: number;
}

/** Perfil de una arista del canto (arriba o abajo). */
export interface EdgeProfile {
  type: 'recto' | 'redondeado' | 'chaflan';
  size: number;
}

export interface ExtraGlassSupport {
  /** almohadilla autoadhesiva (2 mm, por defecto), tope roscado en la ranura (5 mm) o tope en agujero Ø14 */
  support?: 'adhesivo' | 'ranura' | 'acceso' | 'ninguno';
  /** altura del tope sobre el perfil (sólo 'acceso') */
  gap?: number;
  /** distancia de los apoyos a las puntas del tramo de perfil que queda bajo la tabla (mm) */
  inset?: number;
  /** apoyos también en el medio de los tramos largos */
  mid?: boolean;
  /** piezas debajo (perfiles o tablas) donde NO van apoyos aunque estén al alcance */
  exclude?: string[];
}

/** Terminación de una tabla en particular: cara, enchapado, color, cantos. */
export interface PanelFinish {
  topFace?: 'fabrica' | 'chapa' | 'melamina';
  topFaceSpecies?: string;
  topColor?: string;
  topEdge?: 'visible' | 'tapacanto-madera' | 'tapacanto-melamina';
  topEdgeSpecies?: string;
  topEdgeColor?: string;
  topCoat?: 'ninguno' | 'mate' | 'satinado' | 'brillante';
}

/** Tabla ubicada en un plano: u y v son los dos ejes del plano (ver planeAxes). */
export interface PanelPlane {
  /** eje perpendicular a la tabla (z = acostada, x / y = parada) */
  normal: Axis;
  /** rango sobre el primer eje del plano (x; o y si normal = x) */
  u: [number, number];
  /** rango sobre el segundo eje del plano (z; o y si normal = z) */
  v: [number, number];
  /** cara de menor coordenada sobre el eje normal */
  n0: number;
  /** apoyada contra la cara de los perfiles: de qué lado queda (para cambiar el espesor sin meterse en el perfil) */
  side?: 1 | -1;
  /** calada: lengüeta que entra en la ranura en cada borde (profundidad en mm) */
  tongues?: { u0?: number; u1?: number; v0?: number; v1?: number };
  /** espesor de la lengüeta (si la tabla es más gruesa que la ranura) */
  tongueT?: number;
  /** calada: espesor máximo que entra en la ranura (para recalcular la lengüeta al cambiar el espesor) */
  tongueMax?: number;
  /** altura (coordenada sobre la normal) de la cara inferior de la lengüeta; sin definir = centrada en el espesor */
  tongueAt?: number;
  /** ajustes a mano de cada borde (sin definir = automático) */
  edges?: Partial<Record<EdgeKey, EdgeTongue>>;
}

/** Tornillo ubicado a mano: atraviesa la pieza A entrando por la cara (dir, sign). */
export interface FreeScrew {
  id: string;
  a: string; // clave de la pieza que atraviesa
  dir: Axis; // eje del tornillo
  sign: number; // +1 / −1: cara de entrada (lado de la cabeza)
  pos: number; // a lo largo de A desde su extremo A (mm)
  offset: number; // sobre el tercer eje, respecto del centro de A (mm)
  /** desde arriba, atravesando la tabla apoyada sobre A (cabeza cajeada al ras); x, y absolutos */
  through?: boolean;
  x?: number;
  y?: number;
  /** lugar respecto del inicio del perfil (x, y): el tornillo sigue al perfil si se mueve o se copia */
  rel?: [number, number];
}

/** Cara de un perfil (normal hacia afuera) */
export type FaceDir = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

/** Color de la luz: temperatura de blanco (K) o un color RGB */
export type LedColor = { kind: 'temp'; kelvin: number } | { kind: 'rgb'; hex: string };

/** Tira LED pegada al fondo de una canaleta del perfil, con difusor opcional en la boca. */
export interface LedStrip {
  id: string;
  /** pieza (clave) */
  member: string;
  /** cara hacia la que abre la canaleta */
  face: FaceDir;
  /** canaleta de esa cara (perfiles de 2 o más celdas: 0 = la de menor coordenada) */
  slot?: number;
  /** desde / hasta: mm desde el extremo A de la pieza */
  from: number;
  to: number;
  /** ancho de la tira (mm) */
  width: number;
  color: LedColor;
  /** brillo 0..1 */
  brightness: number;
  /** false = esta tira apagada (las demás siguen prendidas) */
  on?: boolean;
  /** de punta a punta: sigue al largo de la pieza si se estira o se acorta */
  full?: boolean;
  /** difusor en la boca de la canaleta (por dentro) */
  diffuser: boolean;
  diffuserType?: 'opal' | 'satinado' | 'transparente';
  /** el difusor puede ir más corto o más largo que la tira; sin definir = igual a la tira */
  diffFrom?: number;
  diffTo?: number;
}
