# 4. Producción y proveedores

## Proveedores
| Rubro | Actual | Pendiente |
|---|---|---|
| Perfil 2020/2040/4040/4080, escuadras, tuercas, tapas | CNC Shop (minorista web) | Cotizar mayorista / barras de 6 m; 2.º proveedor por si falta stock |
| Perfil 4040 anodizado negro | — (CNC Shop no tiene) | Conseguir proveedor |
| Tapa 4040, niveladores M8/M5 | — | Conseguir proveedor (o imprimir tapas en 3D) |
| Tornillería Allen (ISO 7380 / 4762) | — | Bulonera por caja de 100/500 |
| Tablas (melamina, MDF, multilaminado) | — | Corralón/placa con servicio de corte y canto |
| Vidrio templado | — | Vidriería con plazos claros |
| Anodizado / pintura | — | Solo si se compra perfil natural y se termina afuera |
| Embalaje | — | Cartón corrugado, esquineros, film, por bulto |

Detalle de precios y lo que falta: `datos/precios.csv`, `datos/sin_precio.md`.

## Comprar a granel vs. cortado
- CNC Shop corta a medida (4040 sin cargo; 2020/2040 con recargo por tramo < 1 m).
  Cómodo al inicio: cero herramientas, cero desperdicio propio.
- Con volumen conviene **barras de 6 m + sierra propia** (ingletadora con disco
  para aluminio + tope de medida). La app ya optimiza barras y sobrantes.
- Punto de cambio: cuando el ahorro mensual paga la sierra en pocos meses [A CALCULAR].

## Flujo de fabricación por pedido
1. Exportar de la app: lista de cortes, BOM, planos de piezas.
2. Pedir/cortar perfil; pedir tabla cortada y con canto.
3. Mecanizado: roscado de extremos (M8 en 4040), perforaciones de acceso.
4. Etiquetar cada pieza con su marca (la app genera marcas por pieza).
5. **Armado de prueba** completo → verificar escuadra, nivel, juego.
6. Desarmar lo necesario para el envío, embolsar herrajes por paso.
7. Fotos para el cliente y para redes.

## Control de calidad (checklist por mueble)
- [ ] Medidas generales ±1 mm vs. plano.
- [ ] Escuadra (diagonales iguales) y sin cojeo en los 4 apoyos.
- [ ] Cortes sin rebaba, extremos con tapa.
- [ ] Tabla sin golpes; cantos completos; agujeros en su lugar.
- [ ] Todos los herrajes contados contra BOM (+ 2 de repuesto de cada uno chico).
- [ ] Instructivo y hoja de garantía en la caja.

## Stock
- Inicio: sin stock, todo a pedido con la seña.
- Después: stock mínimo de herrajes chicos (son baratos y frenan todo si faltan)
  y de perfil de los modelos estándar más vendidos.

## Taller y herramientas
Espacio para armar el mueble más grande, sierra para aluminio, machos y
terraja M5/M8, taladro de banco, escuadra, llaves Allen, nivel. [A DEFINIR: dónde]
