import type { Catalog, ComponentItem, PriceEntry, ProfileModel, Supplier } from '../domain/types';
import { cncshopPrices, estimated3030Prices } from './cncshop';

// ============================================================================
// Catálogo inicial. TODO valor marcado en `unconfirmed` es un valor típico de
// la industria usado sólo para dibujar la geometría y NO se usa para cálculos
// estructurales. Las propiedades mecánicas que no informó el fabricante quedan
// en null: la aplicación no las inventa.
// ============================================================================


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
    cornerRadius: 3,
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
      'Comercializado por CNC Insumos (cncshop.ar), marca Aluar. "Diseño exclusivo de 5 fijaciones" (central + 4 esquinas). Se vende por tramo de 1 m con fraccionamiento a medida SIN CARGO (mínimo 160 mm, tolerancia ±0,5 mm). Envío: Flex máx. 2 tramos de 1000 mm; MercadoEnvíos máx. largos de 1500 mm. La web NO informa: Ø de los orificios axiales, si vienen roscados, ancho de ranura, aleación/temple, peso por metro ni inercias.',
  }),
  profile({
    id: '4080-generico',
    name: '4080 Aluar (CNC Insumos)',
    manufacturer: 'Aluar',
    nominal: '4080',
    series: '40',
    width: 40,
    height: 80,
    module: 40,
    slot: { opening: 8, neckDepth: 4.3, innerWidth: 16, innerDepth: 12.2 },
    axial: { centerBore: true, cornerBores: true, totalFixingPoints: null, diameter: null, threaded: 'desconocido', thread: null },
    unconfirmed: ['slot.opening', 'slot.neckDepth', 'slot.innerWidth', 'slot.innerDepth', 'axial.diameter', 'axial.threaded'],
    notes: 'Vendido por CNC Insumos (tramo de 1 m, natural o anodizado). Geometría de ranura típica: confirmar. ' + genericNote,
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
    name: '2020 Aluar (CNC Insumos)',
    manufacturer: 'Aluar',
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
    name: '2040 Aluar (CNC Insumos)',
    manufacturer: 'Aluar',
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
  comp({ id: 'tornillo-madera-3.5x16', name: 'Tornillo para madera 3,5×16 (fijación de rieles)', category: 'tornillo', thread: null, length: 16 }),
  comp({ id: 'tornillo-madera-4x40', name: 'Tornillo para madera 4×40 (armado de cajón)', category: 'tornillo', thread: null, length: 40, notes: 'Con cola vinílica. Alternativa: confirmat 7×50 o tarugos 8×30.' }),
  comp({ id: 'tornillo-martillo-m5x10', name: 'Tornillo M5×10 cabeza fresada + tuerca martillo (riel a perfil)', category: 'tornillo', thread: 'M5', length: 10, notes: 'Para atornillar el riel del cajón directo a la ranura del perfil de aluminio.' }),
  comp({ id: 'tuerca-martillo-m8', name: 'Tuerca martillo M8 (ranura 8)', category: 'tuerca', series: ['40', '30'], slotSystem: 'ranura-8', thread: 'M8' }),
  comp({ id: 'tuerca-deslizante-m8', name: 'Tuerca deslizante M8 (ranura 8)', category: 'tuerca', series: ['40', '30'], slotSystem: 'ranura-8', thread: 'M8' }),
  comp({ id: 'tuerca-martillo-m5', name: 'Tuerca martillo M5 (ranura 6)', category: 'tuerca', series: ['20'], slotSystem: 'ranura-6', thread: 'M5' }),
  comp({
    id: 'escuadra-interna-4040',
    name: 'Escuadra interna oculta 4040',
    category: 'escuadra',
    series: ['40'],
    slotSystem: 'ranura-8',
    material: 'Acero',
    length: 31.5,
    notes: 'CNC Insumos: incluye 2 tornillos de fijación por escuadra. Largo 31,5 mm.',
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
    length: 79,
    notes: 'CNC Insumos: NO incluye tornillos. Largo 79 mm. Cantidad de orificios por ala a confirmar (se asumen 2 fijaciones en total).',
  }),
  comp({
    id: 'escuadra-interna-3030',
    name: 'Escuadra interna oculta 3030',
    category: 'escuadra',
    series: ['30'],
    slotSystem: 'ranura-8',
    material: 'Acero',
    length: 23.5,
    notes: 'Misma escuadra que la 4040 a escala del perfil 3030 (largo ≈ 23,5 mm). Medida estimada: confirmar con el proveedor.',
  }),
  comp({
    id: 'escuadra-exterior-3030',
    name: 'Escuadra exterior reforzada 3030',
    category: 'escuadra',
    series: ['30'],
    slotSystem: 'ranura-8',
    material: 'Aluminio fundido',
    kit: [
      { itemId: 'iso7380-m8x16', qty: 2 },
      { itemId: 'tuerca-martillo-m8', qty: 2 },
    ],
    length: 59,
    notes: 'Misma escuadra que la 4040 a escala del perfil 3030 (largo ≈ 59 mm). Medida estimada: confirmar con el proveedor.',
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
  comp({ id: 'tuerca-deslizante-m5', name: 'Tuerca deslizante (slider) M5 ranura 6', category: 'tuerca', series: ['20'], slotSystem: 'ranura-6', thread: 'M5' }),
  comp({ id: 'tornillo-martillo-m8x20', name: 'Tornillo cabeza martillo M8×20 (ranura 8)', category: 'tornillo', series: ['40', '30'], slotSystem: 'ranura-8', thread: 'M8', length: 20, notes: 'Requiere tuerca M8 por el otro lado.' }),
  comp({ id: 'tornillo-martillo-m8x40', name: 'Tornillo cabeza martillo M8×40 (ranura 8)', category: 'tornillo', series: ['40', '30'], slotSystem: 'ranura-8', thread: 'M8', length: 40 }),
  comp({ id: 'tornillo-martillo-m5x12', name: 'Tornillo cabeza martillo M5×12 (ranura 6)', category: 'tornillo', series: ['20'], slotSystem: 'ranura-6', thread: 'M5', length: 12 }),
  comp({ id: 'conector-triple-4040', name: 'Escuadra triple 4040 (esquinero de 3 perfiles)', category: 'conector', series: ['40'], slotSystem: 'ranura-8', notes: 'El parado llega hasta arriba y los acostados contra él; la tapa cubre la punta del parado y los brazos entran en las ranuras de las caras de afuera (1 en cada acostado + 2 pestañas en el parado). Se ajusta con 6 prisioneros (no incluidos).' }),
  comp({ id: 'conector-triple-3030', name: 'Escuadra triple 3030 (esquinero de 3 perfiles)', category: 'conector', series: ['30'], slotSystem: 'ranura-8', notes: 'Misma que la 4040 a escala 3030: tapa sobre el parado y brazos en las ranuras de afuera. 6 prisioneros (no incluidos).' }),
  comp({ id: 'conector-triple-2020', name: 'Escuadra triple 2020 (esquinero de 3 perfiles)', category: 'conector', series: ['20'], slotSystem: 'ranura-6', notes: 'Tapa sobre el parado y brazos en las ranuras de afuera. 6 prisioneros (vienen con la escuadra en la mayoría de los vendedores).' }),
  comp({ id: 'union-triple-externa-4040', name: 'Unión triple externa 4040 (bloque 40×40×40)', category: 'conector', series: ['40'], slotSystem: 'ranura-8', material: 'Aluminio', notes: 'Cubo de esquina para 3 perfiles (uno parado y dos acostados). Cada perfil llega de punta a una cara y se atornilla M8 al orificio central roscado; no ocupa las ranuras. Trae tapitas para los agujeros libres. No se sabe si trae los tornillos.' }),
  comp({ id: 'tornillo-bloque-m8', name: 'Tornillo M8 para bloque de unión (largo a definir)', category: 'tornillo', thread: 'M8', notes: 'Atraviesa la cara del cubo y entra en el orificio central roscado del perfil. Largo a confirmar con el cubo.' }),
  comp({ id: 'tornillo-bloque-m6', name: 'Tornillo M6 para bloque de unión 2020 (largo a definir)', category: 'tornillo', thread: 'M6', notes: 'Según las cotas de CNC Shop, el centro del cubo 2020 es para M6. Largo a confirmar.' }),
  comp({ id: 'prisionero-escuadra-triple', name: 'Prisionero (tornillo sin cabeza) para escuadra triple (medida a definir)', category: 'tornillo', notes: 'CNC Shop no los incluye con la escuadra triple. Se cuentan 6 por escuadra (2 por brazo largo, 1 por pestaña); medida a confirmar.' }),
  comp({ id: 'union-triple-externa-3030', name: 'Unión triple externa 3030 (bloque 30×30×30)', category: 'conector', series: ['30'], slotSystem: 'ranura-8', material: 'Aluminio', notes: 'Cubo de esquina para 3 perfiles 3030; cada perfil se atornilla M8 al orificio central roscado; no ocupa las ranuras. Inventada a escala de la 4040 hasta tener proveedor: medida y precio a confirmar.' }),
  comp({ id: 'union-articulada-3030', name: 'Unión articulada 3030 (ángulo variable)', category: 'conector', series: ['30'], slotSystem: 'ranura-8', notes: 'Inventada a escala de la 4040 hasta tener proveedor: medida y precio a confirmar.' }),
  comp({ id: 'escuadra-panel-3030', name: 'Escuadra para panel (acrílico / vidrio) 3030', category: 'otro', series: ['30'], slotSystem: 'ranura-8', notes: 'Inventada a escala de la 4040 hasta tener proveedor: medida y precio a confirmar.' }),
  comp({ id: 'bisagra-metal-3030', name: 'Bisagra metálica 3030', category: 'otro', series: ['30'], slotSystem: 'ranura-8', material: 'Zamak', notes: 'Inventada a escala de la 4040 hasta tener proveedor: medida y precio a confirmar.' }),
  comp({ id: 'bisagra-plastico-3030', name: 'Bisagra plástica 3030', category: 'otro', series: ['30'], slotSystem: 'ranura-8', material: 'Polímero', notes: 'Inventada a escala de la 4040 hasta tener proveedor: medida y precio a confirmar.' }),
  comp({ id: 'union-triple-externa-2020', name: 'Unión triple externa 2020 (bloque 20×20×20)', category: 'conector', series: ['20'], slotSystem: 'ranura-6', material: 'Aluminio', notes: 'Cubo de esquina para 3 perfiles 2020. Cada perfil se atornilla M6 al orificio central roscado; no ocupa las ranuras. Trae tapitas.' }),
  comp({ id: 'union-articulada-4040', name: 'Unión articulada 4040 (ángulo variable)', category: 'conector', series: ['40'], slotSystem: 'ranura-8', notes: 'Útil para diagonales o lámparas con ángulo.' }),
  comp({ id: 'union-articulada-2020', name: 'Unión articulada 2020 (ángulo variable)', category: 'conector', series: ['20'], slotSystem: 'ranura-6' }),
  comp({ id: 'escuadra-panel-4040', name: 'Escuadra para panel (acrílico / vidrio) 4040', category: 'otro', series: ['40'], slotSystem: 'ranura-8' }),
  comp({ id: 'escuadra-panel-2020', name: 'Escuadra para panel (acrílico / vidrio) 2020', category: 'otro', series: ['20'], slotSystem: 'ranura-6' }),
  comp({ id: 'bisagra-metal-4040', name: 'Bisagra metálica 4040', category: 'otro', series: ['40'], slotSystem: 'ranura-8', material: 'Zamak' }),
  comp({ id: 'bisagra-plastico-4040', name: 'Bisagra plástica 4040', category: 'otro', series: ['40'], slotSystem: 'ranura-8', material: 'Polímero' }),
  comp({ id: 'bisagra-metal-2020', name: 'Bisagra metálica 2020/2040', category: 'otro', series: ['20'], slotSystem: 'ranura-6', material: 'Zamak' }),
  comp({ id: 'bisagra-plastico-2020', name: 'Bisagra plástica 2020/2040', category: 'otro', series: ['20'], slotSystem: 'ranura-6', material: 'Polímero' }),
  comp({ id: 'tope-goma-acceso-14', name: 'Tope de goma encastrado en el agujero de acceso (Ø14 × 3 mm a la vista)', category: 'apoyo-vidrio', series: ['40', '30'], material: 'Silicona / EPDM 60 Sh A', notes: 'Pieza a medida: cilindro de goma que entra justo en el agujero de acceso del tornillo (Ø cabeza + 1) y sobresale para apoyar el vidrio. No encontrado como producto estándar: torneado o impreso en TPU, o tope de goma cortado de barra Ø14.' }),
  comp({ id: 'tope-goma-ranura-m6', name: 'Tope de goma con espárrago M6 (Ø15 × 5 mm) + tuerca en T', category: 'apoyo-vidrio', series: ['40', '30'], slotSystem: 'ranura-8', thread: 'M6', material: 'NBR / caucho natural', kit: [{ itemId: 'tuerca-martillo-m6', qty: 1 }], notes: 'Tipo "tope de goma roscado" (p. ej. Halder 25150, línea industrial): se enrosca en una tuerca en T de la ranura superior. Altura y dureza a confirmar.' }),
  comp({ id: 'tope-goma-madera', name: 'Tope de goma negro para madera, atornillado (Ø15, alto a medida)', category: 'apoyo-vidrio', series: ['40', '30', '20'], material: 'NBR / caucho natural', notes: 'Tope de goma con tornillo para madera (o encastrado en un agujero ciego Ø15): va sobre una tabla de madera/MDF, debajo del vidrio. Proveedor y alto exacto a confirmar.' }),
  comp({ id: 'almohadilla-vidrio', name: 'Almohadilla autoadhesiva transparente para vidrio (Ø12 × 2 mm)', category: 'apoyo-vidrio', series: ['40', '30', '20'], material: 'Poliuretano', notes: 'Se pega en la cara inferior del vidrio, sobre los perfiles. Barata y fácil de conseguir; no traba el vidrio.' }),
  comp({ id: 'burlete-ranura-8', name: 'Burlete para panel en ranura 8 (vidrio/acrílico 6 mm)', category: 'burlete', unit: 'm', series: ['40', '30'], slotSystem: 'ranura-8', material: 'TPE / EPDM', notes: 'Referencia: gasket de panel 40 series (80/20, McMaster) para paneles de 6 mm. Se coloca antes de cerrar el bastidor.' }),
  comp({ id: 'burlete-ranura-6', name: 'Burlete para panel en ranura 6 (vidrio/acrílico 3–4 mm)', category: 'burlete', unit: 'm', series: ['20'], slotSystem: 'ranura-6', material: 'TPE' }),
  comp({ id: 'tuerca-martillo-m6', name: 'Tuerca martillo M6 ranura 8', category: 'tuerca', series: ['40', '30'], slotSystem: 'ranura-8', thread: 'M6' }),
  comp({ id: 'riel-telescopico-45', name: 'Riel telescópico a bolillas 45 mm, extracción total (par)', category: 'riel-cajon', material: 'Acero zincado', notes: 'El más común. Va al costado del cajón: 12,7 mm de luz por lado. Largos de 250 a 550 mm cada 50. Carga ~35 kg.' }),
  comp({ id: 'riel-telescopico-cierre-suave', name: 'Riel telescópico 45 mm con cierre suave (par)', category: 'riel-cajon', material: 'Acero zincado', notes: 'Igual al telescópico común, con amortiguador al cerrar. 12,7 mm de luz por lado.' }),
  comp({ id: 'riel-telescopico-push', name: 'Riel telescópico 45 mm push-open (par)', category: 'riel-cajon', material: 'Acero zincado', notes: 'Se abre empujando el frente: permite cajón sin manija. 12,7 mm de luz por lado.' }),
  comp({ id: 'riel-epoxi', name: 'Riel Z / epoxi blanco, 3/4 de extracción (par)', category: 'riel-cajon', material: 'Acero pintado', notes: 'Económico; va en el canto de abajo del costado del cajón. 12,5 mm de luz por lado. Largos 250 a 500 mm.' }),
  comp({ id: 'riel-oculto', name: 'Riel oculto bajo cajón, cierre suave (par)', category: 'riel-cajon', material: 'Acero', notes: 'No se ve: va debajo del cajón. Costados de 15–16 mm, fondo hundido 13 mm. ~5 mm de luz por lado.' }),
  comp({ id: 'nivelador-m8', name: 'Pata niveladora M8 (base Ø40)', category: 'nivelador', thread: 'M8', series: ['40', '30'] }),
  comp({ id: 'nivelador-m5', name: 'Pata niveladora M5', category: 'nivelador', thread: 'M5', series: ['20'] }),
  comp({ id: 'tapa-4040', name: 'Tapa terminal 4040', category: 'tapa', series: ['40'], material: 'Polímero', notes: 'CNC Shop no la publica (revisado 08/12/2026): buscar otro proveedor. También hace de pata: evita que el perfil apoye en el piso.' }),
  comp({ id: 'tapa-4080', name: 'Tapa terminal 4080', category: 'tapa', series: ['40'], material: 'Polímero' }),
  comp({ id: 'tapa-3030', name: 'Tapa terminal 3030', category: 'tapa', series: ['30'], material: 'Polímero' }),
  comp({ id: 'tapa-2020', name: 'Tapa terminal 2020', category: 'tapa', series: ['20'], material: 'Polímero' }),
  comp({ id: 'tapa-2040', name: 'Tapa terminal 2040', category: 'tapa', series: ['20'], material: 'Polímero' }),
  comp({ id: 'cubreranura-8', name: 'Cubreranura ranura 8', category: 'cubreranura', unit: 'm', series: ['40', '30'], slotSystem: 'ranura-8', material: 'PVC' }),
  comp({ id: 'cubreranura-6', name: 'Cubreranura ranura 6', category: 'cubreranura', unit: 'm', series: ['20'], slotSystem: 'ranura-6', material: 'PVC' }),
  comp({ id: 'eje-lineal-d8', name: 'Eje lineal Ø8 (barra templada rectificada)', category: 'otro', unit: 'm', material: 'Acero SAE 1045 templado', notes: 'Por metro (barra de 1 m, corte sin cargo). Todavía no se modela: sólo catálogo y precio.' }),
  comp({ id: 'eje-lineal-d12', name: 'Eje lineal Ø12 (barra templada rectificada)', category: 'otro', unit: 'm', material: 'Acero SAE 1045 templado', notes: 'Por metro (barra de 1 m, corte sin cargo). Todavía no se modela: sólo catálogo y precio.' }),
  comp({ id: 'eje-lineal-d16', name: 'Eje lineal Ø16 (barra templada rectificada)', category: 'otro', unit: 'm', material: 'Acero SAE 1045 templado', notes: 'Por metro (barra de 1 m, corte sin cargo). Todavía no se modela: sólo catálogo y precio.' }),
  comp({ id: 'eje-lineal-d20', name: 'Eje lineal Ø20 (barra templada rectificada)', category: 'otro', unit: 'm', material: 'Acero SAE 1045 templado', notes: 'Por metro (barra de 1 m, corte sin cargo). Todavía no se modela: sólo catálogo y precio.' }),
  comp({ id: 'eje-lineal-d25', name: 'Eje lineal Ø25 (barra templada rectificada)', category: 'otro', unit: 'm', material: 'Acero SAE 1045 templado', notes: 'Por metro (barra de 1 m, corte sin cargo). Todavía no se modela: sólo catálogo y precio.' }),
  comp({ id: 'soporte-sk8', name: 'Soporte de eje SK8 (Ø8)', category: 'otro', material: 'Aluminio', notes: 'Soporte de extremo de eje lineal (2 por eje). Todavía no se modela: sólo catálogo y precio.' }),
  comp({ id: 'soporte-sk12', name: 'Soporte de eje SK12 (Ø12)', category: 'otro', material: 'Aluminio', notes: 'Soporte de extremo de eje lineal (2 por eje). Todavía no se modela: sólo catálogo y precio.' }),
  comp({ id: 'soporte-sk16', name: 'Soporte de eje SK16 (Ø16)', category: 'otro', material: 'Aluminio', notes: 'Soporte de extremo de eje lineal (2 por eje). Todavía no se modela: sólo catálogo y precio.' }),
  comp({ id: 'soporte-sk20', name: 'Soporte de eje SK20 (Ø20)', category: 'otro', material: 'Aluminio', notes: 'Soporte de extremo de eje lineal (2 por eje). Todavía no se modela: sólo catálogo y precio.' }),
  comp({ id: 'soporte-sk25', name: 'Soporte de eje SK25 (Ø25)', category: 'otro', material: 'Aluminio', notes: 'Soporte de extremo de eje lineal (2 por eje). Todavía no se modela: sólo catálogo y precio.' }),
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
    maxShipLength: null,
  };
}

export const DEFAULT_SUPPLIERS: Supplier[] = [
  {
    ...supplier('cncshop', 'CNC Insumos / CNC Shop', 'https://cncshop.ar/', 'Perfiles Aluar 2020/2040/4040/4080 y accesorios. Precios relevados de la web el 08/12/2026 (promedio entre precio de lista y transferencia). Corte a medida (mín. 160 mm, ±0,5 mm): 4040 y 4080 sin cargo; 2020 y 2040 $2.000 por tramo menor a 1000 mm. Envío: Flex máx. 2 tramos de 1000 mm; MercadoEnvíos máx. 1500 mm; retiro en Castelar. No publica: perfil 4040 negro, tapa 4040, patas niveladoras ni tornillos para el orificio central.'),
    cutService: {
      available: true,
      minLength: 160,
      tolerance: 0.5,
      costPerCut: 0,
      rules: [
        { nominals: ['2020', '2040'], underLength: 1000, cost: 2000 },
        { nominals: ['4040', '4080'], underLength: null, cost: 0 },
      ],
    },
    maxShipLength: 1500,
  },
  supplier('perfilesaluminio-net', 'Perfiles Aluminio', 'https://perfilesaluminio.net/'),
  supplier('perfilesdealuminio-com', 'Perfiles de Aluminio', 'https://www.perfilesdealuminio.com/'),
  supplier('profiteam', 'Profi-Team', 'https://profiteam.ar/'),
  supplier('circuitosyservicios', 'Circuitos y Servicios', 'https://circuitosyservicios.com.ar/'),
  supplier('acmeteam', 'Acme Team', 'https://acmeteam.com.ar/'),
  supplier('merkatronix', 'Merkatronix', 'https://merkatronix.com/'),
  supplier('ingia', 'INGIA Automatización', 'https://ingia.com.ar/'),
  supplier('compra-propia', 'Compra propia', '', 'Lo que pagaste vos (precios reales de compras hechas).'),
];

/** Tira LED: lo que pagó el usuario (rollo de 5 m a $24.000, cálida o fría) = $4.800 por metro. */
export function ledPrices(): PriceEntry[] {
  return [
    {
      id: 'propia-tira-led',
      itemId: 'tira-led',
      supplierId: 'compra-propia',
      price: 4800,
      currency: 'ARS',
      unit: 'm',
      barLength: null,
      packSize: null,
      finish: null,
      date: '2026-12-20',
      paymentMethod: '',
      minQty: 0,
      status: 'confirmado',
      url: '',
      notes: 'Rollo de 5 m a $24.000 (cálida o fría): $4.800 por metro. Tensión y W/m todavía sin confirmar. No incluye fuente ni cableado.',
      supplierName: 'Tira LED (rollo 5 m)',
    },
  ];
}

export function createDefaultCatalog(): Catalog {
  return {
    version: 4,
    profiles: structuredClone(DEFAULT_PROFILES),
    components: structuredClone(DEFAULT_COMPONENTS),
    surfaces: [
      { id: 'fibroplus', name: 'Fibroplus / MDF fino blanco (fondos de cajón)', density: 800, color: '#ecebe6', core: 'mdf', factoryFace: 'melamina', thicknesses: [3, 5.5], notes: 'Fondo de cajón: 3 mm hasta ~50 cm de ancho; 5,5 mm para cajones grandes o cargados. Va en ranura de 4 mm.' },
      { id: 'mdf', name: 'MDF', density: 750, color: '#c9b79c', core: 'mdf', factoryFace: 'natural', thicknesses: [15, 18, 25, 30], notes: 'Densidad típica (kg/m³), confirmar con el fabricante.' },
      { id: 'pino', name: 'Pino macizo / alistonado', density: 500, color: '#d8b98a', core: 'macizo', species: 'pino', factoryFace: 'natural', thicknesses: [18, 25, 30, 36], notes: 'Densidad típica, varía según humedad y especie.' },
      { id: 'paraiso', name: 'Paraíso macizo', density: 550, color: '#a8794e', core: 'macizo', species: 'paraiso', factoryFace: 'natural', thicknesses: [25, 30, 36], notes: 'Densidad típica.' },
      { id: 'multilaminado', name: 'Multilaminado fenólico (film)', density: 600, color: '#5b3a24', core: 'multilaminado', factoryFace: 'fenolico', plyThickness: 1.5, thicknesses: [18, 25, 30], notes: 'Caras con film fenólico marrón; cantos con capas a la vista. Densidad típica.' },
      { id: 'multilaminado-natural', name: 'Multilaminado (sin film, guatambú/eucalipto)', density: 600, color: '#d9c09a', core: 'multilaminado', species: 'guatambu', factoryFace: 'natural', plyThickness: 1.5, thicknesses: [15, 18, 25], notes: 'Cara de madera clara; cantos con capas a la vista. Densidad típica.' },
      { id: 'vidrio-templado', name: 'Vidrio templado incoloro', density: 2500, color: '#cfe6e1', core: 'vidrio', factoryFace: 'natural', thicknesses: [5, 6, 8, 10, 12], notes: 'Para tablas de mesa: 8–10 mm apoyado, 5–6 mm calado en ranura 8. Cantos pulidos. Se corta y perfora ANTES de templar.' },
      { id: 'vidrio-extraclaro', name: 'Vidrio templado extra claro (bajo hierro)', density: 2500, color: '#eef6f4', core: 'vidrio', species: 'extraclaro', factoryFace: 'natural', thicknesses: [6, 8, 10, 12], notes: 'Sin el tinte verde del vidrio común (se nota sobre todo en el canto). Más caro; ideal sobre madera clara o blanco.' },
      { id: 'vidrio-fume', name: 'Vidrio templado gris (fumé)', density: 2500, color: '#4a5055', core: 'vidrio', species: 'fume', factoryFace: 'natural', thicknesses: [6, 8, 10], notes: 'Teñido en masa gris: se ve a través pero más oscuro. Muy usado en mesas ratonas y estantes.' },
      { id: 'vidrio-bronce', name: 'Vidrio templado bronce', density: 2500, color: '#7a5a3c', core: 'vidrio', species: 'bronce', factoryFace: 'natural', thicknesses: [6, 8, 10], notes: 'Teñido en masa color bronce (marrón cálido), transparente.' },
      { id: 'vidrio-esmerilado', name: 'Vidrio templado esmerilado / satinado (al ácido)', density: 2500, color: '#eef3f2', core: 'vidrio', species: 'esmerilado', factoryFace: 'natural', thicknesses: [6, 8, 10], notes: 'Translúcido: deja pasar la luz pero no se ve a través. Las huellas se notan menos que en el incoloro.' },
      { id: 'vidrio-pintado-negro', name: 'Vidrio templado pintado negro (laqueado)', density: 2500, color: '#0e0f10', core: 'vidrio', species: 'pintado', factoryFace: 'natural', thicknesses: [6, 8, 10], notes: 'Pintado por la cara de abajo: opaco y brillante. El canto se ve verdoso. Hay otros colores a pedido.' },
      { id: 'espejo', name: 'Espejo (float plateado)', density: 2500, color: '#dfe5e6', core: 'vidrio', species: 'espejo', factoryFace: 'natural', thicknesses: [3, 4, 5, 6], notes: 'Espejo común de 4–5 mm (no templado: no se perfora después de cortado). Se pega con adhesivo neutro para espejos o se cala en la ranura. Para piso o mueble de chicos, pedirlo con lámina de seguridad atrás.' },
      { id: 'espejo-bronce', name: 'Espejo bronce', density: 2500, color: '#b59a7c', core: 'vidrio', species: 'espejo-bronce', factoryFace: 'natural', thicknesses: [4, 5, 6], notes: 'Reflejo cálido, dorado. Mismo montaje que el espejo común.' },
      { id: 'espejo-fume', name: 'Espejo fumé (gris)', density: 2500, color: '#6b7073', core: 'vidrio', species: 'espejo-fume', factoryFace: 'natural', thicknesses: [4, 5, 6], notes: 'Reflejo oscuro y suave, muy usado en muebles modernos. Mismo montaje que el espejo común.' },
      { id: 'vidrio-laminado', name: 'Vidrio laminado de seguridad', density: 2500, color: '#d6ebe6', core: 'vidrio', factoryFace: 'natural', thicknesses: [6, 8, 10], notes: '3+3, 4+4, 5+5 mm. Si se rompe queda pegado a la lámina.' },
      { id: 'acrilico', name: 'Acrílico (PMMA) transparente', density: 1190, color: '#eef6f8', core: 'acrilico', factoryFace: 'natural', thicknesses: [3, 4, 5, 6, 8, 10], notes: 'Más liviano, no se astilla; se raya con facilidad y flecha en luces largas.' },
      { id: 'melamina-negra', name: 'Aglomerado melamínico', density: 650, color: '#26282b', core: 'aglomerado', factoryFace: 'melamina', thicknesses: [18, 25], notes: 'Densidad típica del aglomerado.' },
    ],
    suppliers: structuredClone(DEFAULT_SUPPLIERS),
    prices: [...cncshopPrices(), ...estimated3030Prices(cncshopPrices()), ...ledPrices()],
    usdRate: null,
  };
}

/** Rosca axial por defecto según serie (convención de la industria). */
export const DEFAULT_AXIAL_THREAD: Record<string, string> = { '20': 'M5', '30': 'M6', '40': 'M8' };
/** Diámetro de broca para roscar (norma ISO, paso grueso). */
export const TAP_DRILL: Record<string, number> = { M4: 3.3, M5: 4.2, M6: 5.0, M8: 6.8, M10: 8.5 };
export const NOMINAL_D: Record<string, number> = { M4: 4, M5: 5, M6: 6, M8: 8, M10: 10 };
/** Agujero de paso (serie media ISO 273). */
export const CLEARANCE: Record<string, number> = { M4: 4.5, M5: 5.5, M6: 6.6, M8: 9, M10: 11 };
