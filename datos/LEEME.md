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
| en_uso | `sí` = el usuario lo usa o lo tiene reservado para usar; vacío = relevado pero no elegido |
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

## Pedidos para la sesión de la app

1. Usar un solo precio por producto: el promedio (columna `precio_unitario`), en vez de lista/transferencia.
2. Agregar en la app un botón "Exportar a Excel" del catálogo de precios, con las mismas
   columnas que `precios.xlsx` (proveedor, código, descripción, pack, precio, precio unitario,
   fecha, stock, link, notas).
3. Marcar o filtrar los componentes `en_uso`.
4. Mostrar cada producto con su ficha: nombre en la web del proveedor (`nombre_proveedor`), link
   (`url`) e imagen (`imagen_url`). La imagen como vista previa al pasar el mouse por el nombre
   (o una miniatura chica fija). Se carga directo desde el link de la imagen, no hace falta
   guardarla en el repo.

## Estado actual

- `precios.csv`: 39 filas de CNC Shop. Son las mismas que ya tiene la app
  (`src/catalog/cncshop.ts`); precios verificados de nuevo el 2026-12-08 (sin cambios
  respecto del 2026-12-02), con nombre, imagen y stock de la web.
- `sin_precio.md`: componentes que la app usa y todavía no tienen precio.
