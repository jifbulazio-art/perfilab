import type { Catalog, ComponentItem, ProfileModel, Supplier } from '../domain/types';

// ============================================================================
// Catálogo inicial. TODO valor marcado en `unconfirmed` es un valor típico de
// la industria usado sólo para dibujar la geometría y NO se usa para cálculos
// estructurales. Las propiedades mecánicas que no informó el fabricante quedan
// en null: la aplicación no las inventa.
// ============================================================================

const TODAY = '2026-12-01';

const genericNote =
  'Modelo genérico: geometría de ranura típica sólo para visualización. Cargar datos del fabricante antes de usar en cálculos.';

function profile(p: Partial<ProfileModel> & Pick<ProfileModel, 'id' | 'name' | 'nominal' | 'series' | 'width' | 'height' | 'module'>): ProfileModel {
  return {
    manufacturer: null,
    slot: { opening: 8, neckDepth: 4.3, innerWidth: 16, innerDepth: 12.2 },
    wallThickness: null,
    axial: { centerBore: true, cornerBores: false, totalFixingPoints: null, diameter: null, threaded: 'desconocido', thread: null },
    alloy: null,
    temper: null,
    weightPerM: null,
    area: null,
    Ix: null,
    Iy: null,
    Wx: null,
    Wy: null,
    youngModulus: null,
    yieldStrength: null,
    finishes: ['natural', 'anodizado', 'anodizado-negro'],
    slotSystem: 'ranura-8',
    stockLengths: [1000, 1500, 2000, 3000, 6000],
    unconfirmed: [],
    notes: '',
    ...p,
  };
}

export const DEFAULT_PROFILES: ProfileModel[] = [
  profile({
    id: '4040-aluar-cncshop',
    name: '4040 Aluar · 5 fijaciones axiales (CNC Insumos)',
    nominal: '4040',
    series: '40',
    manufacturer: 'Aluar',
    width: 40,
    height: 40,
    module: 40,
    slot: { opening: 8, neckDepth: 4.3, innerWidth: 16, innerDepth: 12.2 },
    axial: { centerBore: true, cornerBores: true, totalFixingPoints: 5, diameter: null, threaded: 'desconocido', thread: null },
    slotSystem: 'ranura-8',
    unconfirmed: ['slot.opening', 'slot.neckDepth', 'slot.innerWidth', 'slot.innerDepth', 'axial.diameter', 'axial.threaded'],
    notes:
      'Comercializado por CNC Insumos. 5 puntos de fijación axial (central + 4 esquinas). Pendiente confirmar: Ø de los orificios axiales, si vienen roscados, ancho de ranura, aleación/temple, peso por metro e inercias. Corte a medida: mínimo 160 mm, tolerancia ±0,5 mm (informado por el proveedor).',
  }),
  profile({
    id: '4080-generico',
    name: '4080 genérico (ranura 8)',
    nominal: '4080',
    series: '40',
    width: 40,
    height: 80,
    module: 40,
    slot: { opening: 8, neckDepth: 4.3, innerWidth: 16, innerDepth: 12.2 },
    axial: { centerBore: true, cornerBores: true, totalFixingPoints: null, diameter: null, threaded: 'desconocido', thread: null },
    unconfirmed: ['slot.opening', 'slot.neckDepth', 'slot.innerWidth', 'slot.innerDepth'],
    notes: genericNote,
  }),
  profile({
    id: '3030-generico',
    name: '3030 genérico (ranura 8)',
    nominal: '3030',
    series: '30',
    width: 30,
    height: 30,
    module: 30,
    slot: { opening: 8, neckDepth: 2.2, innerWidth: 16.5, innerDepth: 9 },
    unconfirmed: ['slot.opening', 'slot.neckDepth', 'slot.innerWidth', 'slot.innerDepth'],
    notes: genericNote,
  }),
  profile({
    id: '2020-generico',
    name: '2020 genérico (ranura 6)',
    nominal: '2020',
    series: '20',
    width: 20,
    height: 20,
    module: 20,
    slot: { opening: 6, neckDepth: 1.8, innerWidth: 11, innerDepth: 6.1 },
    slotSystem: 'ranura-6',
    unconfirmed: ['slot.opening', 'slot.neckDepth', 'slot.innerWidth', 'slot.innerDepth'],
    notes: genericNote,
  }),
  profile({
    id: '2040-generico',
    name: '2040 genérico (ranura 6)',
    nominal: '2040',
    series: '20',
    width: 20,
    height: 40,
    module: 20,
    slot: { opening: 6, neckDepth: 1.8, innerWidth: 11, innerDepth: 6.1 },
    slotSystem: 'ranura-6',
    unconfirmed: ['slot.opening', 'slot.neckDepth', 'slot.innerWidth', 'slot.innerDepth'],
    notes: genericNote,
  }),
];

function comp(c: Partial<ComponentItem> & Pick<ComponentItem, 'id' | 'name' | 'category'>): ComponentItem {
  return {
    description: '',
    series: [],
    slotSystem: null,
    thread: null,
    length: null,
    headDiameter: null,
    headHeight: null,
    standard: null,
    material: 'Acero',
    kit: [],
    unit: 'unidad',
    notes: '',
    ...c,
  };
}

/** Dimensiones normalizadas de cabeza DIN 912 / ISO 4762 (valores de norma). */
const DIN912: Record<string, { dk: number; k: number; lengths: number[] }> = {
  M5: { dk: 8.5, k: 5, lengths: [10, 12, 16, 20, 25, 30, 35, 40, 45, 50] },
  M6: { dk: 10, k: 6, lengths: [12, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60] },
  M8: { dk: 13, k: 8, lengths: [16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100] },
};

const screws: ComponentItem[] = Object.entries(DIN912).flatMap(([thread, d]) =>
  d.lengths.map((L) =>
    comp({
      id: `din912-${thread.toLowerCase()}x${L}`,
      name: `Tornillo Allen cabeza cilíndrica ${thread}×${L}`,
      category: 'tornillo',
      standard: 'DIN 912',
      thread,
      length: L,
      headDiameter: d.dk,
      headHeight: d.k,
      material: 'Acero 8.8 zincado',
    }),
  ),
);

export const DEFAULT_COMPONENTS: ComponentItem[] = [
  ...screws,
  comp({ id: 'iso7380-m8x16', name: 'Tornillo Allen cabeza botón M8×16', category: 'tornillo', standard: 'ISO 7380', thread: 'M8', length: 16, headDiameter: 14, headHeight: 4.4 }),
  comp({ id: 'iso7380-m5x10', name: 'Tornillo Allen cabeza botón M5×10', category: 'tornillo', standard: 'ISO 7380', thread: 'M5', length: 10, headDiameter: 9.5, headHeight: 2.75 }),
  comp({ id: 'tornillo-madera-4x25', name: 'Tornillo para madera 4×25', category: 'tornillo', thread: null, length: 25 }),
  comp({ id: 'tuerca-martillo-m8', name: 'Tuerca martillo M8 (ranura 8)', category: 'tuerca', series: ['40', '30'], slotSystem: 'ranura-8', thread: 'M8' }),
  comp({ id: 'tuerca-deslizante-m8', name: 'Tuerca deslizante M8 (ranura 8)', category: 'tuerca', series: ['40', '30'], slotSystem: 'ranura-8', thread: 'M8' }),
  comp({ id: 'tuerca-martillo-m5', name: 'Tuerca martillo M5 (ranura 6)', category: 'tuerca', series: ['20'], slotSystem: 'ranura-6', thread: 'M5' }),
  comp({
    id: 'escuadra-interna-4040',
    name: 'Escuadra interna oculta 4040',
    category: 'escuadra',
    series: ['40'],
    slotSystem: 'ranura-8',
    material: 'Aluminio / zamak',
    notes: 'Habitualmente incluye prisioneros de fijación. Verificar con el proveedor.',
  }),
  comp({
    id: 'escuadra-exterior-4040',
    name: 'Escuadra exterior reforzada 4040',
    category: 'escuadra',
    series: ['40'],
    slotSystem: 'ranura-8',
    material: 'Aluminio fundido',
    kit: [
      { itemId: 'iso7380-m8x16', qty: 2 },
      { itemId: 'tuerca-martillo-m8', qty: 2 },
    ],
    notes: 'Cantidad de orificios por ala a confirmar (se asumen 2 fijaciones en total).',
  }),
  comp({
    id: 'escuadra-interna-2020',
    name: 'Escuadra interna oculta 2020',
    category: 'escuadra',
    series: ['20'],
    slotSystem: 'ranura-6',
    material: 'Aluminio / zamak',
  }),
  comp({
    id: 'escuadra-exterior-2020',
    name: 'Escuadra exterior 2020',
    category: 'escuadra',
    series: ['20'],
    slotSystem: 'ranura-6',
    material: 'Aluminio fundido',
    kit: [
      { itemId: 'iso7380-m5x10', qty: 2 },
      { itemId: 'tuerca-martillo-m5', qty: 2 },
    ],
  }),
  comp({ id: 'nivelador-m8', name: 'Pata niveladora M8 (base Ø40)', category: 'nivelador', thread: 'M8', series: ['40', '30'] }),
  comp({ id: 'nivelador-m5', name: 'Pata niveladora M5', category: 'nivelador', thread: 'M5', series: ['20'] }),
  comp({ id: 'tapa-4040', name: 'Tapa terminal 4040', category: 'tapa', series: ['40'], material: 'Polímero' }),
  comp({ id: 'tapa-4080', name: 'Tapa terminal 4080', category: 'tapa', series: ['40'], material: 'Polímero' }),
  comp({ id: 'tapa-3030', name: 'Tapa terminal 3030', category: 'tapa', series: ['30'], material: 'Polímero' }),
  comp({ id: 'tapa-2020', name: 'Tapa terminal 2020', category: 'tapa', series: ['20'], material: 'Polímero' }),
  comp({ id: 'tapa-2040', name: 'Tapa terminal 2040', category: 'tapa', series: ['20'], material: 'Polímero' }),
  comp({ id: 'cubreranura-8', name: 'Cubreranura ranura 8', category: 'cubreranura', unit: 'm', series: ['40', '30'], slotSystem: 'ranura-8', material: 'PVC' }),
  comp({ id: 'cubreranura-6', name: 'Cubreranura ranura 6', category: 'cubreranura', unit: 'm', series: ['20'], slotSystem: 'ranura-6', material: 'PVC' }),
  comp({
    id: 'fijacion-tablero-40',
    name: 'Fijación de tablero (ángulo + tuerca martillo)',
    category: 'fijacion-tablero',
    series: ['40', '30'],
    kit: [
      { itemId: 'iso7380-m8x16', qty: 1 },
      { itemId: 'tuerca-martillo-m8', qty: 1 },
      { itemId: 'tornillo-madera-4x25', qty: 2 },
    ],
    notes: 'Ángulo de chapa o escuadra pequeña fijada a la ranura superior.',
  }),
  comp({
    id: 'fijacion-tablero-20',
    name: 'Fijación de tablero serie 20',
    category: 'fijacion-tablero',
    series: ['20'],
    kit: [
      { itemId: 'iso7380-m5x10', qty: 1 },
      { itemId: 'tuerca-martillo-m5', qty: 1 },
      { itemId: 'tornillo-madera-4x25', qty: 2 },
    ],
  }),
];

function supplier(id: string, name: string, url: string, notes = ''): Supplier {
  return {
    id,
    name,
    url,
    notes,
    cutService: { available: null, minLength: null, tolerance: null, costPerCut: null },
    machiningCostPerHole: null,
    tappingCostPerThread: null,
    shipping: null,
  };
}

export const DEFAULT_SUPPLIERS: Supplier[] = [
  {
    ...supplier('cncshop', 'CNC Insumos / CNC Shop', 'https://cncshop.ar/', 'Perfiles Aluar 4040 (5 fijaciones), escuadras, tuercas y conectores. Disponibilidad y precio de tramos de 1.500 mm a confirmar.'),
    cutService: { available: true, minLength: 160, tolerance: 0.5, costPerCut: null },
  },
  supplier('perfilesaluminio-net', 'Perfiles Aluminio', 'https://perfilesaluminio.net/'),
  supplier('perfilesdealuminio-com', 'Perfiles de Aluminio', 'https://www.perfilesdealuminio.com/'),
  supplier('profiteam', 'Profi-Team', 'https://profiteam.ar/'),
  supplier('circuitosyservicios', 'Circuitos y Servicios', 'https://circuitosyservicios.com.ar/'),
  supplier('acmeteam', 'Acme Team', 'https://acmeteam.com.ar/'),
  supplier('merkatronix', 'Merkatronix', 'https://merkatronix.com/'),
  supplier('ingia', 'INGIA Automatización', 'https://ingia.com.ar/'),
];

export function createDefaultCatalog(): Catalog {
  return {
    version: 1,
    profiles: structuredClone(DEFAULT_PROFILES),
    components: structuredClone(DEFAULT_COMPONENTS),
    surfaces: [
      { id: 'mdf', name: 'MDF', density: 750, color: '#c9b79c', thicknesses: [15, 18, 25, 30], notes: 'Densidad típica (kg/m³), confirmar con el fabricante.' },
      { id: 'pino', name: 'Pino macizo / alistonado', density: 500, color: '#d8b98a', thicknesses: [18, 25, 30, 36], notes: 'Densidad típica, varía según humedad y especie.' },
      { id: 'paraiso', name: 'Paraíso macizo', density: 550, color: '#a8794e', thicknesses: [25, 30, 36], notes: 'Densidad típica.' },
      { id: 'multilaminado', name: 'Multilaminado fenólico', density: 600, color: '#cfa978', thicknesses: [18, 25, 30], notes: 'Densidad típica.' },
      { id: 'melamina-negra', name: 'Melamina negra (aglomerado)', density: 650, color: '#26282b', thicknesses: [18, 25], notes: 'Densidad típica del aglomerado.' },
    ],
    suppliers: structuredClone(DEFAULT_SUPPLIERS),
    prices: [
      p('4040-aluar-cncshop', 'cncshop', 56383.45, 'm', 'transferencia', 'Precio orientativo por metro (transferencia).'),
      p('escuadra-interna-4040', 'cncshop', 4449, 'unidad', 'transferencia', 'Aproximado.'),
      p('escuadra-exterior-4040', 'cncshop', 7984, 'unidad', 'transferencia', 'Aproximado.'),
      p('tuerca-martillo-m8', 'cncshop', 617, 'unidad', 'transferencia', 'Aproximado.'),
      p('tuerca-deslizante-m8', 'cncshop', 841, 'unidad', 'transferencia', 'Aproximado.'),
    ],
    usdRate: null,
  };
}

let seq = 0;
function p(itemId: string, supplierId: string, price: number, unit: 'm' | 'unidad', paymentMethod: string, notes: string) {
  return {
    id: `precio-${++seq}`,
    itemId,
    supplierId,
    price,
    currency: 'ARS' as const,
    unit,
    barLength: null,
    date: TODAY,
    paymentMethod,
    minQty: 1,
    status: 'estimado' as const,
    url: 'https://cncshop.ar/',
    notes,
  };
}

/** Rosca axial por defecto según serie (convención de la industria). */
export const DEFAULT_AXIAL_THREAD: Record<string, string> = { '20': 'M5', '30': 'M6', '40': 'M8' };
/** Diámetro de broca para roscar (norma ISO, paso grueso). */
export const TAP_DRILL: Record<string, number> = { M4: 3.3, M5: 4.2, M6: 5.0, M8: 6.8, M10: 8.5 };
export const NOMINAL_D: Record<string, number> = { M4: 4, M5: 5, M6: 6, M8: 8, M10: 10 };
/** Agujero de paso (serie media ISO 273). */
export const CLEARANCE: Record<string, number> = { M4: 4.5, M5: 5.5, M6: 6.6, M8: 9, M10: 11 };
