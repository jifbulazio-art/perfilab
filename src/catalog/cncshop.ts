import type { PriceEntry } from '../domain/types';

// ============================================================================
// Precios de https://cncshop.ar/ (CNC Insumos SRL), tomados de datos/precios.csv
// (relevamiento del 08/12/2026). Se usa UN solo precio por producto: el promedio
// entre el precio de lista y el de transferencia (columna precio_unitario).
// Los productos vendidos en pack se expresan por UNIDAD con packSize = N.
// Estado "publicado": precio de web, no es una cotización confirmada.
// Para actualizar: regenerar CNCSHOP_ROWS desde datos/precios.csv.
// ============================================================================

export const CNCSHOP_DATE = '2026-12-08';

interface Row {
  itemId: string;
  /** nombre del producto en la web del proveedor */
  name: string;
  url: string;
  img: string;
  /** precio del producto / pack / tramo (promedio lista–transferencia) */
  price: number;
  /** precio por unidad o por metro (lo que usa la app) */
  unitPrice: number;
  unit: 'm' | 'unidad' | 'barra';
  barLength?: number;
  pack?: number;
  finish?: string;
  stock?: number;
  inUse?: 'si' | 'sugerido';
  note?: string;
}

const U = (slug: string) => `https://cncshop.ar/productos/${slug}/`;
const IMG = (f: string) => `https://acdn-us.mitiendanube.com/stores/006/757/186/products/${f}`;

export const CNCSHOP_ROWS: Row[] = [
  { itemId: "4040-aluar-cncshop", name: "Perfil Aluminio 4040 1 Mt Tipo Bosch Router Cnc Estructural", url: U("perfil-aluminio-4040-1-mt-tipo-bosch-router-cnc-estructural"), img: IMG("d_nq_np_664739-mla44582585949_012021-f-cdb5b339e77fb74da317589026393857-640-0.webp"), price: 57867.22, unitPrice: 57867.22, unit: 'm', finish: 'natural', stock: 59, inUse: 'si', note: "Publicado como tramo de 1 m. Corte a medida sin cargo (mín. 160 mm, ±0,5 mm): se toma como precio por metro." },
  { itemId: "4080-generico", name: "Perfil Aluminio 4080 1 Mt Tipo Bosch Router Cnc Estructural", url: U("perfil-aluminio-4080-1-mt-tipo-bosch-router-cnc-estructural"), img: IMG("d_nq_np_803005-mla44594245792_012021-f-fc194440274abc9fda17589026359163-640-0.webp"), price: 104520.98, unitPrice: 104520.98, unit: 'm', finish: 'natural', stock: 878, inUse: 'si', note: "Tramo de 1 m." },
  { itemId: "4080-generico", name: "Perfil Aluminio 4080 Anodizado 1 Mt Tipo Bosch Router Cnc 3d", url: U("perfil-aluminio-4080-anodizado-1-mt-tipo-bosch-router-cnc-3d"), img: IMG("d_nq_np_862948-mla44594248514_012021-f-8046cefdb540b2fb3417589026242908-640-0.webp"), price: 120608.48, unitPrice: 120608.48, unit: 'm', finish: 'anodizado', stock: 50, inUse: 'si', note: "Tramo de 1 m, anodizado." },
  { itemId: "2020-generico", name: "Perfil Aluminio 2020 1 Mt Tipo Bosch Impresora 3d Cnc V Slot", url: U("perfil-aluminio-2020-1-mt-tipo-bosch-impresora-3d-cnc-v-slot"), img: IMG("d_nq_np_689196-mla47344545672_092021-f-c33439ef09bd89d44717589026405050-640-0.webp"), price: 17921.47, unitPrice: 17921.47, unit: 'm', finish: 'natural', stock: 242, inUse: 'si', note: "Tramo de 1 m (también hay tramo de 500 mm a $11.330). Corte a medida (mín. 160 mm, ±0,5 mm) con COSTO ADICIONAL de $2.000 por cada tramo menor a 1000 mm." },
  { itemId: "2020-generico", name: "Perfil 2020 Anodizado Negro 1 Mt Tipo Bosch 3d Cnc V Slot", url: U("perfil-2020-anodizado-negro-1-mt-tipo-bosch-3d-cnc-v-slot"), img: IMG("d_nq_np_871762-mla42419768980_062020-f-b7fc7828592b6719a217589026465519-640-0.webp"), price: 24083.47, unitPrice: 24083.47, unit: 'm', finish: 'anodizado-negro', stock: 380, inUse: 'si', note: "Tramo de 1 m, anodizado negro. Corte a medida (mín. 160 mm, ±0,5 mm) con COSTO ADICIONAL de $2.000 por cada tramo menor a 1000 mm." },
  { itemId: "2040-generico", name: "Perfil 2040 Anodizado Negro 1 Mt Tipo Bosch 3d Cnc V Slot", url: U("perfil-2040-anodizado-negro-1-mt-tipo-bosch-3d-cnc-v-slot"), img: IMG("d_nq_np_724908-mla42419815750_062020-f-bf88bcf6fee7744f7e17589026421179-640-0.webp"), price: 48214.72, unitPrice: 48214.72, unit: 'm', finish: 'anodizado-negro', stock: 539, inUse: 'si', note: "Tramo de 1 m, anodizado negro. Corte a medida (mín. 160 mm, ±0,5 mm) con COSTO ADICIONAL de $2.000 por cada tramo menor a 1000 mm." },
  { itemId: "escuadra-interna-4040", name: "Pack X10 Escuadra Interna Perfil Bosch Aluminio 4040 4080", url: U("pack-x10-escuadra-interna-perfil-bosch-aluminio-4040-4080"), img: IMG("d_nq_np_778592-mla89370070751_082025-f-d8322afaa9ae3681b517589028064667-640-0.webp"), price: 45657.3, unitPrice: 4565.73, unit: 'unidad', pack: 10, stock: 39, inUse: 'si', note: "Pack ×10. Tornillos de fijación INCLUIDOS (2 por escuadra)." },
  { itemId: "conector-triple-4040", name: "Escuadra Triple Interna Union Perfil Aluminio 4040 Bosch", url: U("escuadra-triple-interna-union-perfil-aluminio-4040-bosch"), img: IMG("d_nq_np_997698-mla43955813059_102020-f-2f0cd1b9f9d1e579c517589026865213-640-0.webp"), price: 11106.23, unitPrice: 11106.23, unit: 'unidad', stock: 389, inUse: 'si', note: "NO incluye tornillos de fijación." },
  { itemId: "union-articulada-4040", name: "Union De Perfil 4040 Movil Escuadra Angulo Articulada 3d", url: U("union-de-perfil-4040-movil-escuadra-angulo-articulada-3d"), img: IMG("d_nq_np_776973-mla50517469362_062022-f-fae0840630fba9153e17589028946336-640-0.webp"), price: 34579.35, unitPrice: 34579.35, unit: 'unidad', stock: 88, inUse: 'si', note: "Trabas metálicas INCLUIDAS. Agujero de fijación para M8." },
  { itemId: "bisagra-metal-4040", name: "Bisagra Metal Para Perfil 4040 Impresora 3d Accesorios", url: U("bisagra-metal-para-perfil-4040-impresora-3d-accesorios"), img: IMG("d_nq_np_939344-mla43972589783_112020-f-d09436688ff67b9a5d17589027015582-640-0.webp"), price: 12776.4, unitPrice: 12776.4, unit: 'unidad', stock: 79, inUse: 'si', note: "La web no dice qué tornillos lleva: normalmente se fija con tornillo M8 + tuerca martillo M8 en la ranura (2 por ala)." },
  { itemId: "tapa-4080", name: "Cobertor Tapa Perfil Aluminio 4080 Impresora 3d Cnc", url: U("cobertor-tapa-perfil-aluminio-4080-impresora-3d-cnc"), img: IMG("d_nq_np_876500-mla78193781695_082024-f-d1bfc616923ac0e9af17589026804040-640-0.webp"), price: 3505.12, unitPrice: 3505.12, unit: 'unidad', stock: 94, inUse: 'si', note: "Gris." },
  { itemId: "tapa-2020", name: "Cobertor Tapa Perfil Aluminio 2020 Impresora 3d Cnc", url: U("cobertor-tapa-perfil-aluminio-2020-impresora-3d-cnc"), img: IMG("d_nq_np_917119-mla77970114998_082024-f-8f5584b6576c4b29b117589026813686-640-0.webp"), price: 2285.4, unitPrice: 2285.4, unit: 'unidad', stock: 68, inUse: 'si' },
  { itemId: "tapa-2040", name: "Cobertor Tapa Perfil Aluminio 2040 Impresora 3d Cnc", url: U("cobertor-tapa-perfil-aluminio-2040-impresora-3d-cnc"), img: IMG("d_nq_np_666926-mla43955900985_102020-f-106b83e792a4f626ed17589026813691-640-0.webp"), price: 2684.18, unitPrice: 2684.18, unit: 'unidad', stock: 461, inUse: 'si' },
  { itemId: "escuadra-interna-2020", name: "Escuadra Interna Para Perfil Bosch Aluminio 2020 2040 X10 U.", url: U("escuadra-interna-para-perfil-bosch-aluminio-2020-2040-x10-u"), img: IMG("d_nq_np_735967-mla43955716088_102020-f-5b0e44b26132d0e63717589027181881-640-0.webp"), price: 34320.0, unitPrice: 3432.0, unit: 'unidad', pack: 10, stock: 59, inUse: 'si', note: "Pack ×10. Sale apenas más barato por unidad que la suelta ($3.432 contra $3.465 promedio). Tornillos de fijación INCLUIDOS (2 por escuadra)." },
  { itemId: "union-triple-externa-2020", name: "Union Triple Externa Perfil Aluminio Bosch 2020 Bloque 3d", url: U("union-triple-externa-perfil-aluminio-bosch-2020-bloque-3d"), img: IMG("d_nq_np_681901-mla43972380011_112020-f-d91772eefa099098cc17589027101466-640-0.webp"), price: 7373.93, unitPrice: 7373.93, unit: 'unidad', stock: 244, inUse: 'si', note: "NUEVO: no existe todavía en la app (item_id propuesto). Bloque cúbico que une 3 perfiles por fuera en una esquina. Precio por unidad. La web no dice si incluye tornillos (normalmente se atornilla al orificio central de cada perfil)." },
  { itemId: "eje-lineal-d16", name: "Barra Templada Rectificada Eje Lineal D16 Acero 1045 50hrc", url: U("barra-templada-rectificada-eje-lineal-d16-acero-1045-50hrc"), img: IMG("d_nq_np_746858-mla87289335973_072025-f-76b5d173ec793e9d2817589027870024-640-0.webp"), price: 46887.75, unitPrice: 46887.75, unit: 'm', stock: 64, inUse: 'si', note: "NUEVO: no existe en la app ni está modelado. Barra de 1000 mm; cortes a medida sin cargo: se toma como precio por metro. Para rodamientos lineales de bolillas." },
  { itemId: "soporte-sk16", name: "Sk16 Soporte Barra Rodamientos Lineales Cnc Router 16mm", url: U("sk16-soporte-barra-rodamientos-lineales-cnc-router-16mm"), img: IMG("d_nq_np_606370-mla31395614055_072019-f-2b496a5574e89b22bb17589025382624-640-0.webp"), price: 5308.88, unitPrice: 5308.88, unit: 'unidad', stock: 20, inUse: 'si', note: "NUEVO: no existe en la app ni está modelado. Soporte de extremo que sujeta el eje lineal. Precio por unidad (se usan 2 por eje)." },
  { itemId: "conector-triple-2020", name: "Escuadra Triple Interna Union Perfil Aluminio 2020 Impresora", url: U("escuadra-triple-interna-union-perfil-aluminio-2020-impresora"), img: IMG("d_nq_np_997698-mla43955813059_102020-f-5ce337c71abd89ba2117589026829640-640-0.webp"), price: 6864.0, unitPrice: 6864.0, unit: 'unidad', stock: 212, inUse: 'sugerido', note: "NO incluye tornillos de fijación." },
  { itemId: "union-articulada-2020", name: "Union De Perfil 2020 Movil Escuadra Angulo Articulada 3d", url: U("union-de-perfil-2020-movil-escuadra-angulo-articulada-3d"), img: IMG("d_nq_np_791293-mla50515532372_062022-f-0761de66d64f0446ec17589029042064-640-0.webp"), price: 16880.17, unitPrice: 16880.17, unit: 'unidad', stock: 59, inUse: 'sugerido' },
  { itemId: "bisagra-metal-2020", name: "Bisagra Metal Para Perfil 2020 2040 Impresora 3d Accesorios", url: U("bisagra-metal-para-perfil-2020-2040-impresora-3d-accesorios"), img: IMG("d_nq_np_939344-mla43972589783_112020-f-3e03fc124903a34a9617589027008928-640-0.webp"), price: 7958.93, unitPrice: 7958.93, unit: 'unidad', stock: 40, inUse: 'sugerido', note: "La web no dice qué tornillos lleva: normalmente se fija con tornillo M5 + tuerca martillo M5 en la ranura." },
  { itemId: "union-triple-externa-4040", name: "Union Triple Externa Perfil Aluminio Bosch 4040 Bloque 3d", url: U("union-triple-externa-perfil-aluminio-bosch-4040-bloque-3d"), img: IMG("d_nq_np_681901-mla43972380011_112020-f-e291641ea435f8ec8e17589027071127-640-0.webp"), price: 19915.35, unitPrice: 19915.35, unit: 'unidad', stock: 148, inUse: 'sugerido', note: "NUEVO: no existe todavía en la app (item_id propuesto). Bloque cúbico que une 3 perfiles por fuera en una esquina. Precio por unidad. La web no dice si incluye tornillos (normalmente se atornilla al orificio central de cada perfil)." },
  { itemId: "eje-lineal-d8", name: "Barra Templada Rectificada Eje Lineal D8 Acero 1045 50hrc", url: U("barra-templada-rectificada-eje-lineal-d8-acero-1045-50hrc"), img: IMG("d_nq_np_753887-mla87288920745_072025-f-c3943da809628302ad17589027883319-640-0.webp"), price: 33771.07, unitPrice: 33771.07, unit: 'm', stock: 80, inUse: 'sugerido', note: "NUEVO: no existe en la app ni está modelado. Barra de 1000 mm; cortes a medida sin cargo: se toma como precio por metro. Para rodamientos lineales de bolillas." },
  { itemId: "eje-lineal-d12", name: "Barra Templada Rectificada Eje Lineal D12 Acero 1045 50hrc", url: U("barra-templada-rectificada-eje-lineal-d12-acero-1045-50hrc"), img: IMG("d_nq_np_969581-mla86964389810_072025-f-a0dc0c810100d339da17589027834611-640-0.webp"), price: 38282.4, unitPrice: 38282.4, unit: 'm', stock: 85, inUse: 'sugerido', note: "NUEVO: no existe en la app ni está modelado. Barra de 1000 mm; cortes a medida sin cargo: se toma como precio por metro. Para rodamientos lineales de bolillas." },
  { itemId: "eje-lineal-d20", name: "Barra Templada Rectificada Eje Lineal D20 Acero 1045 50hrc", url: U("barra-templada-rectificada-eje-lineal-d20-acero-1045-50hrc"), img: IMG("d_nq_np_864613-mla87288949695_072025-f-1b2d7708a5700bf77b17589027891231-640-0.webp"), price: 59054.78, unitPrice: 59054.78, unit: 'm', stock: 114, inUse: 'sugerido', note: "NUEVO: no existe en la app ni está modelado. Barra de 1000 mm; cortes a medida sin cargo: se toma como precio por metro. Para rodamientos lineales de bolillas." },
  { itemId: "eje-lineal-d25", name: "Barra Templada Rectificada Eje Lineal D25 Acero 1045 50hrc", url: U("barra-templada-rectificada-eje-lineal-d25-acero-1045-50hrc"), img: IMG("d_nq_np_975313-mla86964202964_072025-f-e2e2ac8cc8401ecdc817589028863277-640-0.webp"), price: 100329.45, unitPrice: 100329.45, unit: 'm', stock: 40, inUse: 'sugerido', note: "NUEVO: no existe en la app ni está modelado. Barra de 1000 mm; cortes a medida sin cargo: se toma como precio por metro. Para rodamientos lineales de bolillas." },
  { itemId: "soporte-sk8", name: "Sk8 Soporte Barra Rodamientos Lineales Cnc Router 8mm", url: U("sk8-soporte-barra-rodamientos-lineales-cnc-router-8mm"), img: IMG("d_nq_np_638700-mla31043481901_062019-f-acf477b7e3d1ef082517589025605386-640-0.webp"), price: 3612.38, unitPrice: 3612.38, unit: 'unidad', stock: 23, inUse: 'sugerido', note: "NUEVO: no existe en la app ni está modelado. Soporte de extremo que sujeta el eje lineal. Precio por unidad (se usan 2 por eje)." },
  { itemId: "soporte-sk12", name: "Sk12 Soporte Barra Rodamientos Lineales Cnc Router 12mm", url: U("sk12-soporte-barra-rodamientos-lineales-cnc-router-12mm"), img: IMG("d_nq_np_601440-mla31395603348_072019-f-ef70a6d23133c37ad417589025512506-640-0.webp"), price: 4251.0, unitPrice: 4251.0, unit: 'unidad', stock: 39, inUse: 'sugerido', note: "NUEVO: no existe en la app ni está modelado. Soporte de extremo que sujeta el eje lineal. Precio por unidad (se usan 2 por eje)." },
  { itemId: "soporte-sk20", name: "Sk20 Soporte Barra Rodamientos Lineales Cnc Router 20mm", url: U("sk20-soporte-barra-rodamientos-lineales-cnc-router-20mm"), img: IMG("d_nq_np_616068-mla31079284900_062019-f-abc2441fea1425eeb517589025387216-640-0.webp"), price: 6816.23, unitPrice: 6816.23, unit: 'unidad', stock: 43, inUse: 'sugerido', note: "NUEVO: no existe en la app ni está modelado. Soporte de extremo que sujeta el eje lineal. Precio por unidad (se usan 2 por eje)." },
  { itemId: "soporte-sk25", name: "Sk25 Soporte Barra Rodamientos Lineales Cnc Router 25mm", url: U("sk25-soporte-barra-rodamientos-lineales-cnc-router-25mm"), img: IMG("d_nq_np_724351-mla31395600282_072019-f-378b84396ce06aac6517589025397358-640-0.webp"), price: 11486.48, unitPrice: 11486.48, unit: 'unidad', stock: 61, inUse: 'sugerido', note: "NUEVO: no existe en la app ni está modelado. Soporte de extremo que sujeta el eje lineal. Precio por unidad (se usan 2 por eje)." },
  { itemId: "2040-generico", name: "Perfil Aluminio 2040 1 Mt Tipo Bosch Impresora 3d Cnc V Slot", url: U("perfil-aluminio-2040-1-mt-tipo-bosch-impresora-3d-cnc-v-slot"), img: IMG("d_nq_np_844863-mla47344629325_092021-f-a76c5d8bd95ed3e55817589026394789-640-0.webp"), price: 30512.62, unitPrice: 30512.62, unit: 'm', finish: 'natural', stock: 435, note: "Tramo de 1 m. Corte a medida (mín. 160 mm, ±0,5 mm) con COSTO ADICIONAL de $2.000 por cada tramo menor a 1000 mm." },
  { itemId: "2040-generico", name: "Perfil Aluminio 2040 Anodizado 1 Mt Tipo Bosch 3d Cnc V Slot", url: U("perfil-aluminio-2040-anodizado-1-mt-tipo-bosch-3d-cnc-v-slot"), img: IMG("d_nq_np_960332-mla47344568826_092021-f-26599f397fb51e6e8417589026271107-640-0.webp"), price: 31805.47, unitPrice: 31805.47, unit: 'm', finish: 'anodizado', stock: 47, note: "Tramo de 1 m, anodizado. Corte a medida (mín. 160 mm, ±0,5 mm) con COSTO ADICIONAL de $2.000 por cada tramo menor a 1000 mm." },
  { itemId: "escuadra-interna-4040", name: "Escuadra Interna Para Perfil Bosch Aluminio 4040 4080", url: U("escuadra-interna-para-perfil-bosch-aluminio-4040-4080"), img: IMG("d_nq_np_603259-mla44110791305_112020-f-934084f16edde93cab17589026881259-640-0.webp"), price: 5029.05, unitPrice: 5029.05, unit: 'unidad', stock: 984, note: "Tornillos de fijación INCLUIDOS (2 por escuadra)." },
  { itemId: "escuadra-exterior-4040", name: "Escuadra Externa Para Perfil Bosch Aluminio 4040 4080 3d", url: U("escuadra-externa-para-perfil-bosch-aluminio-4040-4080-3d"), img: IMG("d_nq_np_903727-mla92693939935_092025-f-436a15ffa939e3de9317589027128051-640-0.webp"), price: 8193.9, unitPrice: 8193.9, unit: 'unidad', stock: 25, note: "Por unidad. NO incluye tornillos." },
  { itemId: "escuadra-panel-4040", name: "Escuadra Perfil Aluminio Acrilico Vidrio Perfil 4040 3d", url: U("escuadra-perfil-aluminio-acrilico-vidrio-perfil-4040-3d"), img: IMG("d_q_np_999745-mla50683429061_072022-b-0f85096e8e0826da8017589029110327-640-0.webp"), price: 4220.77, unitPrice: 4220.77, unit: 'unidad', stock: 500 },
  { itemId: "bisagra-plastico-4040", name: "Bisagra Plastico Para Perfil 4040 Impresora 3d Cnc", url: U("bisagra-plastico-para-perfil-4040-impresora-3d-cnc"), img: IMG("d_nq_np_880581-mla43972564012_112020-f-548fc46dca81b5327a17589027054652-640-0.webp"), price: 7606.95, unitPrice: 7606.95, unit: 'unidad', stock: 85 },
  { itemId: "tuerca-martillo-m8", name: "Tuercas Martillo M8 Perfil Aluminio 4040 X10u Perfiles Bosch", url: U("tuercas-martillo-m8-perfil-aluminio-4040-x10u-perfiles-bosch"), img: IMG("d_nq_np_953722-mla43955377722_102020-f-be247e91845355955a17589028103942-640-0.webp"), price: 6327.75, unitPrice: 632.77, unit: 'unidad', pack: 10, stock: 48, note: "Pack ×10." },
  { itemId: "tuerca-martillo-m8", name: "Tuercas Martillo M8 Perfil Aluminio 4040 X20u Perfiles Bosch", url: U("tuercas-martillo-m8-perfil-aluminio-4040-x20u-perfiles-bosch"), img: IMG("d_nq_np_953722-mla43955377722_102020-f-4b7e52872e8ba33c9217589027004603-640-0.webp"), price: 12601.88, unitPrice: 630.09, unit: 'unidad', pack: 20, stock: 367, note: "Pack ×20." },
  { itemId: "tuerca-deslizante-m8", name: "Tuerca Slider M8 Para Perfil Aluminio 4040 X 10u Bosch", url: U("tuerca-slider-m8-para-perfil-aluminio-4040-x-10u-bosch"), img: IMG("d_nq_np_859432-mla43955513525_102020-f-e2e9610149c9aa998417589028099424-640-0.webp"), price: 8633.62, unitPrice: 863.36, unit: 'unidad', pack: 10, stock: 69, note: "Tuerca slider, pack ×10." },
  { itemId: "tuerca-deslizante-m8", name: "Tuerca Slider M8 Para Perfil Aluminio 4040 X 50u Bosch", url: U("tuerca-slider-m8-para-perfil-aluminio-4040-x-50u-bosch"), img: IMG("d_nq_np_859432-mla43955513525_102020-f-5cb52ff9582b314afe17589026938695-640-0.webp"), price: 43114.5, unitPrice: 862.29, unit: 'unidad', pack: 50, stock: 139, note: "Tuerca slider, pack ×50." },
  { itemId: "tornillo-martillo-m8x20", name: "Tornillo Martillo M8*20 Para Perfil Aluminio 4040 4080 X20u", url: U("tornillo-martillo-m820-para-perfil-aluminio-4040-4080-x20u"), img: IMG("d_nq_np_961974-mla43955605480_102020-f-b5c2d41d918a7ea1b717589026938412-640-0.webp"), price: 14887.27, unitPrice: 744.36, unit: 'unidad', pack: 20, stock: 343, note: "Pack ×20." },
  { itemId: "tornillo-martillo-m8x40", name: "Tornillo Martillo M8*40 Para Perfil Aluminio 4040 4080 X20u", url: U("tornillo-martillo-m840-para-perfil-aluminio-4040-4080-x20u"), img: IMG("d_nq_np_961974-mla43955605480_102020-f-3d9c9dd02b3dcff78917589026885501-640-0.webp"), price: 16410.22, unitPrice: 820.51, unit: 'unidad', pack: 20, stock: 346, note: "Pack ×20." },
  { itemId: "cubreranura-8", name: "Cobertor Pvc Perfil Aluminio 4040 Impresora 3d Cnc Gris", url: U("cobertor-pvc-perfil-aluminio-4040-impresora-3d-cnc-gris"), img: IMG("d_nq_np_845772-mla43955999488_102020-f-3d8ab051dd00e0a06b17589026760213-640-0.webp"), price: 4571.77, unitPrice: 4571.77, unit: 'm', stock: 475, note: "Por metro. Gris o negro, mismo precio." },
  { itemId: "cubreranura-6", name: "Cobertor Pvc Para Perfil Aluminio 2020 Impresora 3d Cnc Gris", url: U("cobertor-pvc-para-perfil-aluminio-2020-impresora-3d-cnc-gris"), img: IMG("d_nq_np_845772-mla43955999488_102020-f-af56a22149e6348fb817589026772996-640-0.webp"), price: 4102.8, unitPrice: 4102.8, unit: 'm', stock: 428, note: "Por metro. Gris o negro, mismo precio." },
  { itemId: "escuadra-interna-2020", name: "Escuadra Interna Para Perfil Bosch Aluminio 2020 2040", url: U("escuadra-interna-para-perfil-bosch-aluminio-2020-2040"), img: IMG("d_nq_np_937603-mla44110781393_112020-f-9a4a3a3167769e460a17589026869561-640-0.webp"), price: 3465.15, unitPrice: 3465.15, unit: 'unidad', stock: 886, note: "Tornillos de fijación INCLUIDOS (2 por escuadra)." },
  { itemId: "escuadra-exterior-2020", name: "Escuadra Externa Para Perfil Bosch Aluminio 2020 2040 3d", url: U("escuadra-externa-para-perfil-bosch-aluminio-2020-2040-3d"), img: IMG("d_nq_np_865500-mla43981016236_112020-f-a6f5b0bec060e6c8bc17589027255017-640-0.webp"), price: 4922.77, unitPrice: 4922.77, unit: 'unidad', stock: 22 },
  { itemId: "escuadra-panel-2020", name: "Escuadra Perfil Aluminio Acrilico Vidrio Perfil 2020 3d", url: U("escuadra-perfil-aluminio-acrilico-vidrio-perfil-2020-3d"), img: IMG("d_nq_np_653542-mla50683449017_072022-f-37eb2e34534c411f1817589029041855-640-0.webp"), price: 3516.82, unitPrice: 3516.82, unit: 'unidad', stock: 389 },
  { itemId: "bisagra-plastico-2020", name: "Bisagra Plastico Para Perfil 2020 2040 Impresora 3d Cnc", url: U("bisagra-plastico-para-perfil-2020-2040-impresora-3d-cnc"), img: IMG("d_nq_np_880581-mla43972564012_112020-f-e381effdb1fd93904017589027050467-640-0.webp"), price: 6552.98, unitPrice: 6552.98, unit: 'unidad', stock: 218 },
  { itemId: "tuerca-martillo-m5", name: "Tuercas Martillo M5 Perfil Aluminio 2020 X10u 2020/2040", url: U("tuercas-martillo-m5-perfil-aluminio-2020-x10u-2020-2040"), img: IMG("d_nq_np_953722-mla43955377722_102020-f-8ead44eca147e3756d17589028105046-640-0.webp"), price: 4251.0, unitPrice: 425.1, unit: 'unidad', pack: 10, stock: 233, note: "Pack ×10." },
  { itemId: "tuerca-martillo-m5", name: "Tuercas Martillo M5 Perfil Aluminio 2020 X20u 2020/2040", url: U("tuercas-martillo-m5-perfil-aluminio-2020-x20u-2020-2040"), img: IMG("d_nq_np_953722-mla43955377722_102020-f-e473240e65b93d992117589026961274-640-0.webp"), price: 7970.62, unitPrice: 398.53, unit: 'unidad', pack: 20, stock: 77, note: "Pack ×20." },
  { itemId: "tuerca-deslizante-m5", name: "Tuerca Slider M5 Para Perfil Aluminio 2020 X 10u 3d", url: U("tuerca-slider-m5-para-perfil-aluminio-2020-x-10u-3d"), img: IMG("d_nq_np_609299-mla43955514515_102020-f-5a6182128c6ae0f5fa17589028099895-640-0.webp"), price: 4560.07, unitPrice: 456.01, unit: 'unidad', pack: 10, stock: 4969, note: "Pack ×10." },
  { itemId: "tornillo-martillo-m5x12", name: "Tornillo Martillo M5*12 Para Perfil Aluminio 2020 2040 X20u", url: U("tornillo-martillo-m512-para-perfil-aluminio-2020-2040-x20u"), img: IMG("d_nq_np_722368-mla80595272066_112024-f-ade6aa2f8824dfa3a917589026908062-640-0.webp"), price: 11956.42, unitPrice: 597.82, unit: 'unidad', pack: 20, stock: 326, note: "Pack ×20." },
  { itemId: "eje-lineal-d16", name: "Barra Templada Rectificada Eje D16 Acero 1045 50hrc 500 Mm", url: U("barra-templada-rectificada-eje-d16-acero-1045-50hrc-500-mm"), img: IMG("d_nq_np_735473-mla87288812319_072025-f-6f6f881a82f5fb0a2b17589028050951-640-0.webp"), price: 23811.45, unitPrice: 47622.9, unit: 'barra', barLength: 500, stock: 21, note: "Tramo de 500 mm. Precio unitario = precio por metro (×2): sale más caro que la barra de 1 m cortada. Sólo existe en Ø16." },
];

export function cncshopPrices(): PriceEntry[] {
  const out: PriceEntry[] = [];
  const base = (r: Row) => ({
    itemId: r.itemId,
    supplierId: 'cncshop',
    currency: 'ARS' as const,
    finish: r.finish ?? null,
    date: CNCSHOP_DATE,
    paymentMethod: 'promedio',
    minQty: 1,
    status: 'publicado' as const,
    url: r.url,
    supplierName: r.name,
    imageUrl: r.img,
    stock: r.stock ?? null,
    inUse: r.inUse ?? null,
  });
  CNCSHOP_ROWS.forEach((r, i) => {
    out.push({
      ...base(r),
      id: `cnc-${i}`,
      price: r.unit === 'barra' ? r.price : Math.round((r.price / (r.pack ?? 1)) * 1e6) / 1e6, // por unidad (el pack suma exacto)
      unit: r.unit,
      barLength: r.barLength ?? null,
      packSize: r.pack ?? null,
      notes: [r.note, r.pack ? `Precio del pack: $${r.price.toLocaleString('es-AR')}` : null].filter(Boolean).join(' '),
    });
  });
  // (el tramo de 1 m de los perfiles no se carga aparte: la barra de 1000 mm sale del precio por metro)
  return out;
}

/** Piezas 3030 sin proveedor: precio ESTIMADO a mitad de camino entre la 2020 y la 4040 del mismo proveedor
 *  (si falta una de las dos, se escala la que hay). Reemplazar cuando haya un precio real. */
export const EST3030: { itemId: string; from2020: string; from4040: string }[] = [
  { itemId: '3030-generico', from2020: '2020-generico', from4040: '4040-aluar-cncshop' },
  { itemId: 'escuadra-interna-3030', from2020: 'escuadra-interna-2020', from4040: 'escuadra-interna-4040' },
  { itemId: 'escuadra-exterior-3030', from2020: 'escuadra-exterior-2020', from4040: 'escuadra-exterior-4040' },
  { itemId: 'conector-triple-3030', from2020: 'conector-triple-2020', from4040: 'conector-triple-4040' },
  { itemId: 'union-triple-externa-3030', from2020: 'union-triple-externa-2020', from4040: 'union-triple-externa-4040' },
  { itemId: 'union-articulada-3030', from2020: 'union-articulada-2020', from4040: 'union-articulada-4040' },
  { itemId: 'escuadra-panel-3030', from2020: 'escuadra-panel-2020', from4040: 'escuadra-panel-4040' },
  { itemId: 'bisagra-metal-3030', from2020: 'bisagra-metal-2020', from4040: 'bisagra-metal-4040' },
  { itemId: 'bisagra-plastico-3030', from2020: 'bisagra-plastico-2020', from4040: 'bisagra-plastico-4040' },
  { itemId: 'tapa-3030', from2020: 'tapa-2020', from4040: 'tapa-4080' },
];

export function estimated3030Prices(prices: PriceEntry[]): PriceEntry[] {
  // precio más bajo por unidad/metro, preferentemente sin anodizar
  const best = (id: string) => {
    const c = prices.filter((p) => p.itemId === id && p.status !== 'estimado');
    const nat = c.filter((p) => !p.finish || p.finish === 'natural');
    const pool = nat.length ? nat : c;
    return pool.length ? pool.reduce((a, b) => (b.price < a.price ? b : a)) : null;
  };
  const out: PriceEntry[] = [];
  for (const e of EST3030) {
    const a = best(e.from2020);
    const b = best(e.from4040);
    if (!a && !b) continue;
    const price = a && b ? (a.price + b.price) / 2 : b ? b.price * 0.8 : a!.price * 1.4;
    const how = a && b ? 'a mitad de camino entre la 2020 y la 4040' : b ? 'como el 80% de la 4040' : 'como 1,4 veces la 2020';
    const ref = (b ?? a)!;
    out.push({
      id: `est3030-${e.itemId}`,
      itemId: e.itemId,
      supplierId: ref.supplierId,
      price: Math.round(price * 100) / 100,
      currency: 'ARS',
      unit: ref.unit === 'm' ? 'm' : 'unidad',
      barLength: null,
      packSize: null,
      finish: ref.unit === 'm' ? 'natural' : null,
      date: CNCSHOP_DATE,
      paymentMethod: 'promedio',
      minQty: 1,
      status: 'estimado',
      url: '',
      supplierName: 'ESTIMADO 3030 (sin proveedor todavía)',
      notes: `Precio estimado ${how} del mismo proveedor. No hay proveedor de 3030 cargado: reemplazar cuando aparezca uno.`,
      stock: null,
      inUse: null,
    } as PriceEntry);
  }
  return out;
}
