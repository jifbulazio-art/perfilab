# 2. Costos y precios

## Estructura de costo de un mueble
| Rubro | Qué incluye | Fuente |
|---|---|---|
| Perfil | metros × precio/m (+ recargo por corte si aplica) | App → Presupuesto |
| Herrajes | escuadras, tornillos, tuercas martillo, tapas, niveladores | App → BOM |
| Tabla | placa o fracción + corte + canto | Corralón / placa [A VERIFICAR] |
| Mecanizado | roscado de extremos, perforaciones | Horas propias o tercero |
| Terminación | anodizado / pintura (si no viene de fábrica) | Tercero [A VERIFICAR] |
| Mano de obra | horas de corte, mecanizado, armado de prueba, embalaje | Tu hora × horas |
| Embalaje | cartón, film, esquineros, cinta, bolsa de herrajes, instructivo | Compra por volumen |
| Envío | si no lo paga el cliente aparte | Tarifa por zona (05) |
| Comisión de cobro | pasarela / Mercado Pago / ML / cuotas | % sobre precio [A VERIFICAR] |
| Impuestos | cuota de monotributo prorrateada, IIBB si corresponde | 06 |
| Fijos prorrateados | herramientas, publicidad, internet, alquiler | Total mensual ÷ muebles/mes |
| Garantía / reposición | reserva para roturas y reclamos | 2–3 % del costo |

## Ejemplo real: escritorio de referencia (solo perfil, CNC Shop, 08/12/2026)
Perfil 4040 a **$57.867/m** (promedio lista–transferencia, precio web minorista):

| Versión | Metros 4040 | Costo perfil |
|---|---|---|
| Básico | 7,56 m | ≈ $437.500 |
| + refuerzo trasero | 8,98 m | ≈ $519.700 |
| + refuerzo trasero y laterales | 10,22 m | ≈ $591.400 |

Herrajes de referencia (unitario): escuadra interna 4040 $4.566 (pack ×10),
tuerca martillo M8 $630, tornillo martillo M8×20 $744, escuadra triple interna 4040 $11.106.
Falta: tabla, niveladores (CNC Shop no vende), tapa 4040 (CNC Shop no la tiene).

**Conclusión importante:** con perfil a precio minorista, solo la estructura ya
pesa mucho. Antes de fijar precios de venta hay que:
1. Pedir cotización de **barras de 6 m** a distribuidores de perfil estructural
   (o directo a extrusores), con precio por kg o por barra y por volumen.
2. Comparar contra el precio de mercado de escritorios equivalentes (tabla abajo).
3. Evaluar 2020/2040 o 3030 donde la carga lo permita (más barato por metro).

## Cómo fijar el precio
1. **Costo directo** (material + embalaje + horas a tu tarifa).
2. **+ fijos prorrateados** → costo total.
3. **Precio = costo total ÷ (1 − margen − comisiones − impuestos %)**.
   Ojo: el margen se calcula sobre el precio, no sobre el costo. Ejemplo:
   costo $600.000, margen buscado 30 %, comisión de cobro 8 %, impuestos 5 % →
   $600.000 ÷ (1 − 0,43) ≈ **$1.052.600**.
4. Contrastar con competencia: si queda muy arriba, el problema es el costo de
   compra (ver arriba), no el margen.

## Precios en contexto inflacionario
- Fijar **validez del presupuesto** (ej.: 7 días) y escribirlo.
- Con la seña se congela el precio; comprar el material **con la seña**, no después.
- Actualizar la lista de precios con cada relevamiento (`datos/precios.csv` → app).
- Definir precio contado/transferencia vs. precio con tarjeta/cuotas [A DEFINIR].

## Relevamiento de competencia [A COMPLETAR]
| Vendedor | Producto | Medidas | Material | Precio | Envío | Plazo | Link |
|---|---|---|---|---|---|---|---|
| Competidor 1 | Banco BN-100 | 100×41×40 | 4040 + multilaminado 2 paños | $1.140.000 lista / $969.000 efectivo; 20 % off por 2+ | Sin cargo CABA | 2 semanas (otras medidas 4) | |
| | | | | | | | |
