# datos/ — proveedores, precios e inventario de PerfiLab

Fuente de verdad de precios. La app **no** lee esta carpeta directamente:
la sesión que programa la app toma estos archivos y actualiza
`src/catalog/cncshop.ts` (y los equivalentes de otros proveedores) y `src/catalog/defaults.ts`.

## precios.csv

Una fila por producto publicado por un proveedor (un mismo `item_id` puede tener
varias filas: suelto y pack, distintos acabados o distintos proveedores).

| columna | qué es |
|---|---|
| proveedor | id del proveedor como en la app (`cncshop`, …) |
| item_id | id del componente/perfil en la app (`src/catalog/defaults.ts`). Si es nuevo, se propone uno. |
| descripcion | nombre del componente en la app |
| nombre_proveedor | nombre exacto del producto en la web del proveedor |
| acabado | sólo perfiles: natural / anodizado / anodizado-negro |
| se_vende_por | unidad / pack / metro |
| unidades_por_pack | 1 si se vende suelto |
| precio | precio del producto o pack: **promedio entre precio de lista y precio por transferencia** |
| precio_unitario | precio ÷ unidades_por_pack (lo que usa la app) |
| unidad_precio | `unidad` o `m` |
| moneda | ARS / USD |
| fecha | fecha de relevamiento (AAAA-MM-DD) |
| estado | publicado (web) / cotizado (presupuesto del proveedor) / confirmado (compra real) |
| en_uso | `sí` = elegido por el usuario (lo usa o lo va a usar); `sugerido` = equivalente de otra serie de algo elegido, falta que el usuario confirme; vacío = relevado pero no elegido |
| stock | stock que muestra la web, en unidades de venta (packs si se vende en pack), a la `fecha`; vacío = sin dato |
| url | página del producto |
| imagen_url | imagen principal del producto en la web del proveedor (640 px de ancho, webp liviano) |
| notas | aclaraciones (qué incluye, mínimos, etc.) |
| ref_precio_lista / ref_precio_transferencia | los dos precios publicados, sólo como referencia para ver cambios |

## Criterio de precio

Se usa un solo precio: el **promedio** entre el de lista y el de transferencia.
La app no tiene que mostrar ni elegir entre los dos.

## precios.xlsx

Es el mismo contenido que `precios.csv` en una hoja de Excel, con links clickeables y filtros.
Se regenera con `python3 datos/generar_excel.py`.

## Lo que usa el usuario (al 2026-12-08)

Perfiles: 2020 y 4040 (principales); 2040 y 4080 en algunos casos. Todos de CNC Shop.
Los 15 productos elegidos están marcados `en_uso = sí` en `precios.csv` (van primero en la lista).

### Productos nuevos (no existen en la app)
- `union-triple-externa-2020`: unión triple externa tipo bloque 2020 (elegido).
- `union-triple-externa-4040`: lo mismo para 4040 (sugerido).
Hay que crearlos como componentes (categoría conector, serie 20 / serie 40).
- Ejes lineales (barra templada rectificada SAE 1045) `eje-lineal-d8/d12/d16/d20/d25`, venta por metro
  (barra de 1 m, corte sin cargo). Ø16 elegido; los otros diámetros sugeridos. También hay tramo de 500 mm sólo en Ø16 (más caro por metro).
- Soportes de eje SK `soporte-sk8/sk12/sk16/sk20/sk25`, por unidad (2 por eje). SK16 elegido; los otros sugeridos.
Todavía no están modelados: el usuario los va a diseñar más adelante. No hay Ø18 en CNC Shop.

### Iluminación
- `tira-led`: tira LED, referencia $24.000 el rollo de 5 m = **$4.800 por metro** (compra real del usuario,
  cálida o fría). Se presupuesta por metro según el largo de tira de cada perfil. Proveedor, tensión y W/m a confirmar.
- Conexión prevista en la lámpara: todos los tramos de tira se unen en paralelo en un mismo punto (el nodo
  central) y de ahí sale un solo cable con interruptor/dimmer hasta la fuente (enchufe).

### No disponibles en CNC Shop (falta proveedor)
- Perfil 4040 anodizado negro
- Tapa terminal 4040 (CNC Shop tiene tapas 2020, 2040 y 4080, no 4040). Para el usuario la tapa
  también hace de pata: evita que el perfil apoye directo en el piso.
- Patas niveladoras M8 / M5: existen en la app (`nivelador-m8`, `nivelador-m5`) pero sin precio ni proveedor.
- Tornillos para los orificios axiales de los perfiles (fijación de patas y del bloque de unión
  triple): CNC Shop no los vende; hay que comprarlos en otro lado.

### Orificios axiales de los perfiles CNC Shop (leído de las fotos de cotas, 2026-12-17)
Los orificios vienen preparados "P/Rosca" (Ø para roscar); no consta que vengan roscados de fábrica,
así que hay que pasarles el macho (o comprarlos roscados si el proveedor lo ofrece).
| perfil | orificio central | orificios de las esquinas |
|---|---|---|
| 2020 | **M6** (ojo: no M5) | — |
| 2040 | M6 (los dos centros) | — |
| 4040 | **M8** | M6 (4 esquinas; perfil de "5 fijaciones") |
| 4080 | M8 (los dos centros) | M6 |
Ranura (cota de la foto): 2020 → 6,2 mm; 4040 → 8,2 mm (10,2 la boca exterior).

### Bloque de unión triple externa (cubo)
Se fija con un tornillo que atraviesa cada cara del cubo y entra en el orificio central del perfil
(M8 en 4040, M6 en 2020). Trae tapitas para tapar los agujeros. La web no dice si trae los tornillos.
Es sólo para esquinas de 3 perfiles: CNC Shop no vende cubos de 4, 5 o 6 vías.

### Corte a medida en CNC Shop (corrige lo que dice la app)
- 4040 y 4080: corte sin cargo (mín. 160 mm, ±0,5 mm).
- 2020 y 2040 (todos los acabados): **$2.000 por cada tramo menor a 1000 mm** (mín. 160 mm, ±0,5 mm).
  La nota del proveedor en la app dice "corte sin cargo" para todo: hay que diferenciarlo.

## Pedidos para la sesión de la app

1. Usar un solo precio por producto: el promedio (columna `precio_unitario`), en vez de lista/transferencia.
2. Agregar en la app un botón "Exportar a Excel" del catálogo de precios, con las mismas
   columnas que `precios.xlsx` (proveedor, código, descripción, pack, precio, precio unitario,
   fecha, stock, link, notas).
3. Marcar o filtrar los componentes `en_uso` (`sí` / `sugerido`).
4. Mostrar cada producto con su ficha: nombre en la web del proveedor (`nombre_proveedor`), link
   (`url`) e imagen (`imagen_url`). La imagen como vista previa al pasar el mouse por el nombre
   (o una miniatura chica fija). Se carga directo desde el link de la imagen, no hace falta
   guardarla en el repo.
5. Costo de corte de CNC Shop por serie: 2020/2040 cobran $2.000 por tramo menor a 1000 mm;
   4040/4080 sin cargo (ver arriba).

## Estado actual

- `precios.csv`: 53 filas (52 de CNC Shop + tira LED) (39 que ya tenía la app + 2 uniones triples externas + 6 ejes lineales + 5 soportes SK).
  Los 39 de la app (`src/catalog/cncshop.ts`) se verificaron de nuevo el 2026-12-08 (sin cambios
  respecto del 2026-12-02). Todas las filas tienen nombre, imagen y stock de la web.
- `sin_precio.md`: componentes que la app usa y todavía no tienen precio.
