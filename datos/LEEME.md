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
| acabado | sólo perfiles: natural / anodizado / anodizado-negro |
| se_vende_por | unidad / pack / metro |
| unidades_por_pack | 1 si se vende suelto |
| precio_lista | precio publicado del producto o pack (tarjeta, 1 pago) |
| precio_transferencia | precio publicado con descuento por transferencia |
| unitario_lista / unitario_transferencia | precio ÷ unidades_por_pack (lo que usa la app) |
| unidad_precio | `unidad` o `m` |
| moneda | ARS / USD |
| fecha | fecha de relevamiento (AAAA-MM-DD) |
| estado | publicado (web) / cotizado (presupuesto del proveedor) / confirmado (compra real) |
| stock | lo que informa el proveedor; vacío = sin dato |
| url | página del producto |
| notas | aclaraciones (qué incluye, mínimos, etc.) |

## Estado actual

- `precios.csv`: 39 filas de CNC Shop, relevadas el 2026-12-02. Son las mismas que
  ya tiene la app (`src/catalog/cncshop.ts`), pasadas a esta carpeta como base.
- `sin_precio.md`: componentes que la app usa y todavía no tienen precio.
