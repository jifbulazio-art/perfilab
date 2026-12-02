import type { PriceEntry } from '../domain/types';

// ============================================================================
// Precios publicados en https://cncshop.ar/ (CNC Insumos SRL), relevados el
// 02/12/2026 desde las páginas de producto (datos de variantes de la tienda).
//  - "lista": precio publicado (tarjeta / Pago Nube en 1 pago).
//  - "transferencia": precio con el 5 % de descuento por transferencia que
//    muestra la tienda.
// Los productos vendidos en pack se expresan por UNIDAD con packSize = N.
// Estado "publicado": precio de web, no es una cotización confirmada.
// ============================================================================

export const CNCSHOP_DATE = '2026-12-02';

interface Row {
  itemId: string;
  url: string;
  list: number; // precio publicado del producto / pack
  transfer: number; // con descuento por transferencia
  unit: 'm' | 'unidad';
  pack?: number; // unidades por pack
  finish?: string;
  note?: string;
}

const U = (slug: string) => `https://cncshop.ar/productos/${slug}/`;

export const CNCSHOP_ROWS: Row[] = [
  // ------------------------------------------------------------------ perfiles (precio por metro: tramo de 1 m)
  { itemId: '4040-aluar-cncshop', url: U('perfil-aluminio-4040-1-mt-tipo-bosch-router-cnc-estructural'), list: 59351, transfer: 56383.45, unit: 'm', finish: 'natural', note: 'Publicado como tramo de 1 m. Corte a medida sin cargo (mín. 160 mm, ±0,5 mm): se toma como precio por metro.' },
  { itemId: '4080-generico', url: U('perfil-aluminio-4080-1-mt-tipo-bosch-router-cnc-estructural'), list: 107201, transfer: 101840.95, unit: 'm', finish: 'natural', note: 'Tramo de 1 m.' },
  { itemId: '4080-generico', url: U('perfil-aluminio-4080-anodizado-1-mt-tipo-bosch-router-cnc-3d'), list: 123701, transfer: 117515.95, unit: 'm', finish: 'anodizado', note: 'Tramo de 1 m, anodizado.' },
  { itemId: '2020-generico', url: U('perfil-aluminio-2020-1-mt-tipo-bosch-impresora-3d-cnc-v-slot'), list: 18381, transfer: 17461.95, unit: 'm', finish: 'natural', note: 'Tramo de 1 m (también hay tramo de 500 mm a $11.330).' },
  { itemId: '2020-generico', url: U('perfil-2020-anodizado-negro-1-mt-tipo-bosch-3d-cnc-v-slot'), list: 24701, transfer: 23465.95, unit: 'm', finish: 'anodizado-negro', note: 'Tramo de 1 m, anodizado negro.' },
  { itemId: '2040-generico', url: U('perfil-aluminio-2040-1-mt-tipo-bosch-impresora-3d-cnc-v-slot'), list: 31295, transfer: 29730.25, unit: 'm', finish: 'natural', note: 'Tramo de 1 m.' },
  { itemId: '2040-generico', url: U('perfil-aluminio-2040-anodizado-1-mt-tipo-bosch-3d-cnc-v-slot'), list: 32621, transfer: 30989.95, unit: 'm', finish: 'anodizado', note: 'Tramo de 1 m, anodizado.' },
  { itemId: '2040-generico', url: U('perfil-2040-anodizado-negro-1-mt-tipo-bosch-3d-cnc-v-slot'), list: 49451, transfer: 46978.45, unit: 'm', finish: 'anodizado-negro', note: 'Tramo de 1 m, anodizado negro.' },

  // ------------------------------------------------------------------ escuadras y uniones serie 40
  { itemId: 'escuadra-interna-4040', url: U('escuadra-interna-para-perfil-bosch-aluminio-4040-4080'), list: 5158, transfer: 4900.1, unit: 'unidad', note: 'Por unidad. Incluye 2 tornillos de fijación.' },
  { itemId: 'escuadra-interna-4040', url: U('pack-x10-escuadra-interna-perfil-bosch-aluminio-4040-4080'), list: 46828, transfer: 44486.6, unit: 'unidad', pack: 10, note: 'Pack ×10.' },
  { itemId: 'escuadra-exterior-4040', url: U('escuadra-externa-para-perfil-bosch-aluminio-4040-4080-3d'), list: 8404, transfer: 7983.8, unit: 'unidad', note: 'Por unidad. NO incluye tornillos.' },
  { itemId: 'conector-triple-4040', url: U('escuadra-triple-interna-union-perfil-aluminio-4040-bosch'), list: 11391, transfer: 10821.45, unit: 'unidad', note: 'No incluye tornillos.' },
  { itemId: 'union-articulada-4040', url: U('union-de-perfil-4040-movil-escuadra-angulo-articulada-3d'), list: 35466, transfer: 33692.7, unit: 'unidad' },
  { itemId: 'escuadra-panel-4040', url: U('escuadra-perfil-aluminio-acrilico-vidrio-perfil-4040-3d'), list: 4329, transfer: 4112.55, unit: 'unidad' },
  { itemId: 'bisagra-metal-4040', url: U('bisagra-metal-para-perfil-4040-impresora-3d-accesorios'), list: 13104, transfer: 12448.8, unit: 'unidad' },
  { itemId: 'bisagra-plastico-4040', url: U('bisagra-plastico-para-perfil-4040-impresora-3d-cnc'), list: 7802, transfer: 7411.9, unit: 'unidad' },

  // ------------------------------------------------------------------ tuercas y tornillos ranura 8
  { itemId: 'tuerca-martillo-m8', url: U('tuercas-martillo-m8-perfil-aluminio-4040-x10u-perfiles-bosch'), list: 6490, transfer: 6165.5, unit: 'unidad', pack: 10, note: 'Pack ×10.' },
  { itemId: 'tuerca-martillo-m8', url: U('tuercas-martillo-m8-perfil-aluminio-4040-x20u-perfiles-bosch'), list: 12925, transfer: 12278.75, unit: 'unidad', pack: 20, note: 'Pack ×20.' },
  { itemId: 'tuerca-deslizante-m8', url: U('tuerca-slider-m8-para-perfil-aluminio-4040-x-10u-bosch'), list: 8855, transfer: 8412.25, unit: 'unidad', pack: 10, note: 'Tuerca slider, pack ×10.' },
  { itemId: 'tuerca-deslizante-m8', url: U('tuerca-slider-m8-para-perfil-aluminio-4040-x-50u-bosch'), list: 44220, transfer: 42009, unit: 'unidad', pack: 50, note: 'Tuerca slider, pack ×50.' },
  { itemId: 'tornillo-martillo-m8x20', url: U('tornillo-martillo-m820-para-perfil-aluminio-4040-4080-x20u'), list: 15269, transfer: 14505.55, unit: 'unidad', pack: 20, note: 'Pack ×20.' },
  { itemId: 'tornillo-martillo-m8x40', url: U('tornillo-martillo-m840-para-perfil-aluminio-4040-4080-x20u'), list: 16831, transfer: 15989.45, unit: 'unidad', pack: 20, note: 'Pack ×20.' },

  // ------------------------------------------------------------------ tapas y cubreranuras
  { itemId: 'tapa-4080', url: U('cobertor-tapa-perfil-aluminio-4080-impresora-3d-cnc'), list: 3595, transfer: 3415.25, unit: 'unidad', note: 'Gris.' },
  { itemId: 'tapa-2020', url: U('cobertor-tapa-perfil-aluminio-2020-impresora-3d-cnc'), list: 2344, transfer: 2226.8, unit: 'unidad' },
  { itemId: 'tapa-2040', url: U('cobertor-tapa-perfil-aluminio-2040-impresora-3d-cnc'), list: 2753, transfer: 2615.35, unit: 'unidad' },
  { itemId: 'cubreranura-8', url: U('cobertor-pvc-perfil-aluminio-4040-impresora-3d-cnc-gris'), list: 4689, transfer: 4454.55, unit: 'm', note: 'Por metro. Gris o negro, mismo precio.' },
  { itemId: 'cubreranura-6', url: U('cobertor-pvc-para-perfil-aluminio-2020-impresora-3d-cnc-gris'), list: 4208, transfer: 3997.6, unit: 'm', note: 'Por metro. Gris o negro, mismo precio.' },

  // ------------------------------------------------------------------ serie 20
  { itemId: 'escuadra-interna-2020', url: U('escuadra-interna-para-perfil-bosch-aluminio-2020-2040'), list: 3554, transfer: 3376.3, unit: 'unidad' },
  { itemId: 'escuadra-interna-2020', url: U('escuadra-interna-para-perfil-bosch-aluminio-2020-2040-x10-u'), list: 35200, transfer: 33440, unit: 'unidad', pack: 10, note: 'Pack ×10 (más caro por unidad que la suelta).' },
  { itemId: 'escuadra-exterior-2020', url: U('escuadra-externa-para-perfil-bosch-aluminio-2020-2040-3d'), list: 5049, transfer: 4796.55, unit: 'unidad' },
  { itemId: 'conector-triple-2020', url: U('escuadra-triple-interna-union-perfil-aluminio-2020-impresora'), list: 7040, transfer: 6688, unit: 'unidad' },
  { itemId: 'union-articulada-2020', url: U('union-de-perfil-2020-movil-escuadra-angulo-articulada-3d'), list: 17313, transfer: 16447.35, unit: 'unidad' },
  { itemId: 'escuadra-panel-2020', url: U('escuadra-perfil-aluminio-acrilico-vidrio-perfil-2020-3d'), list: 3607, transfer: 3426.65, unit: 'unidad' },
  { itemId: 'bisagra-metal-2020', url: U('bisagra-metal-para-perfil-2020-2040-impresora-3d-accesorios'), list: 8163, transfer: 7754.85, unit: 'unidad' },
  { itemId: 'bisagra-plastico-2020', url: U('bisagra-plastico-para-perfil-2020-2040-impresora-3d-cnc'), list: 6721, transfer: 6384.95, unit: 'unidad' },
  { itemId: 'tuerca-martillo-m5', url: U('tuercas-martillo-m5-perfil-aluminio-2020-x10u-2020-2040'), list: 4360, transfer: 4142, unit: 'unidad', pack: 10, note: 'Pack ×10.' },
  { itemId: 'tuerca-martillo-m5', url: U('tuercas-martillo-m5-perfil-aluminio-2020-x20u-2020-2040'), list: 8175, transfer: 7766.25, unit: 'unidad', pack: 20, note: 'Pack ×20.' },
  { itemId: 'tuerca-deslizante-m5', url: U('tuerca-slider-m5-para-perfil-aluminio-2020-x-10u-3d'), list: 4677, transfer: 4443.15, unit: 'unidad', pack: 10, note: 'Pack ×10.' },
  { itemId: 'tornillo-martillo-m5x12', url: U('tornillo-martillo-m512-para-perfil-aluminio-2020-2040-x20u'), list: 12263, transfer: 11649.85, unit: 'unidad', pack: 20, note: 'Pack ×20.' },
];

export function cncshopPrices(): PriceEntry[] {
  const out: PriceEntry[] = [];
  CNCSHOP_ROWS.forEach((r, i) => {
    const pack = r.pack ?? 1;
    for (const [method, value] of [
      ['transferencia', r.transfer],
      ['lista', r.list],
    ] as const) {
      out.push({
        id: `cnc-${i}-${method}`,
        itemId: r.itemId,
        supplierId: 'cncshop',
        price: value / pack,
        currency: 'ARS',
        unit: r.unit,
        barLength: null,
        packSize: r.pack ?? null,
        finish: r.finish ?? null,
        date: CNCSHOP_DATE,
        paymentMethod: method,
        minQty: 1,
        status: 'publicado',
        url: r.url,
        notes: [r.note, r.pack ? `Precio del pack: $${value.toLocaleString('es-AR')}` : null].filter(Boolean).join(' '),
      });
    }
  });
  // tramo de 1.000 mm como barra comercial (precio exacto publicado)
  for (const r of CNCSHOP_ROWS.filter((x) => x.unit === 'm' && x.finish)) {
    for (const [method, value] of [
      ['transferencia', r.transfer],
      ['lista', r.list],
    ] as const) {
      out.push({
        id: `cnc-barra1000-${r.itemId}-${r.finish}-${method}`,
        itemId: r.itemId,
        supplierId: 'cncshop',
        price: value,
        currency: 'ARS',
        unit: 'barra',
        barLength: 1000,
        packSize: null,
        finish: r.finish ?? null,
        date: CNCSHOP_DATE,
        paymentMethod: method,
        minQty: 1,
        status: 'publicado',
        url: r.url,
        notes: 'Tramo de 1 m publicado. Otros largos: proporcional al metro (el proveedor corta a medida sin cargo).',
      });
    }
  }
  return out;
}
