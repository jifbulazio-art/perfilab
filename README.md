# PerfiLab — Configurador paramétrico de mobiliario con perfiles de aluminio ranurado

Aplicación web (React + TypeScript + Three.js / React Three Fiber) para diseñar, documentar y presupuestar muebles con perfiles estructurales tipo Bosch / T-slot.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # pruebas del motor (incluye el escritorio de referencia)
npm run build      # compila a dist/
```

## Arquitectura: una única fuente de verdad

```
Proyecto (parámetros + overrides) ─┐
Catálogo (perfiles, componentes,   ├─► Generador de tipología ─► Ensamble ─► Motor de uniones
          proveedores, precios)   ─┘    (typologies/)             (piezas,     (engine/joints.ts)
                                                                   uniones,     herrajes, mecanizados,
                                                                   paneles)     interferencias
                                                                      │
          ┌───────────────┬───────────────┬──────────────┬───────────┴───┬───────────────┐
       Visor 3D        Planos (IR)      Lista de      BOM y          Optimización    Análisis
       viewer/         drawings/        cortes        presupuesto    de barras       estructural
                       → SVG/PDF/DXF    cutlist.ts    bom.ts         optimizer.ts    structural.ts
```

- `src/domain/` — tipos (perfil, componente, pieza, unión, mecanizado, proyecto) y geometría.
- `src/catalog/` — catálogo inicial editable, **generador paramétrico de la sección** (`section.ts`, usado por el 3D y los planos), resolución de precios (proveedor, forma de pago, escalones por cantidad, ARS/USD).
- `src/typologies/` — registro de tipologías. `rectFrame.ts` genera escritorios, mesas, bancos y mesadas (configuraciones A y B). Agregar una tipología = implementar `generate()` + esquema de parámetros y registrarla.
- `src/engine/` — ensamble, uniones, lista de cortes, BOM/presupuesto, optimización, estructura, comparaciones.
- `src/drawings/` — planos como representación intermedia → SVG (pantalla), PDF vectorial (jsPDF + svg2pdf), DXF R12 1:1.
- `src/viewer/` — visor 3D: extrusión de la sección real (ranuras y orificios), selección, vista técnica, explosionada, plano de corte, cotas.
- `src/state/` — estado (zustand) con guardado automático en el navegador.

Coordenadas del mueble: X = ancho, Y = profundidad (frente → fondo), Z = altura. Unidades: mm.

## Escritorio de referencia (verificado por pruebas)

1500 × 700 × 750, tabla 25 mm, niveladores 10 mm, 4040 en toda la estructura, configuración A:

| Pieza | Cálculo | Longitud |
|---|---|---|
| Largueros superiores (2) | ancho | 1500 |
| Travesaños superiores (3) | 700 − 2·40 | 620 |
| Patas (4) | 750 − 25 − 40 − 10 | 675 |
| Larguero inferior trasero | 1500 − 2·40 | 1420 |
| Travesaños inferiores laterales (2) | 700 − 2·40 | 620 |

Totales: básico 7,56 m · con refuerzo trasero 8,98 m · con refuerzo trasero + laterales 10,22 m.

## Estado de implementación

Implementado: tipologías de bastidor rectangular (escritorio, mesas comedor/ratona/auxiliar/trabajo, mesada, banco); configuraciones A y B; 4 o 6 patas; refuerzos inferiores opcionales; perfiles por rol con orientación (de canto/plano) y advertencia de mezcla de series; uniones por tornillo axial pasante y/o escuadras por grupo y por unión individual; mecanizados (perforaciones pasantes, roscado de extremos) con verificación de rosca vs Ø del orificio axial; detección de interferencias entre tornillos; niveladores, tapas, cubreranuras, fijaciones de tablero; visor 3D; planos generales, de piezas y de ensamblaje (PDF/SVG/DXF); exportación GLB/STL/OBJ; lista de cortes con marcas (piezas idénticas o espejadas agrupadas); BOM con kits expandidos; presupuesto por categoría, proveedor y forma de pago, estimado vs confirmado; corte a medida vs barras; optimización de barras con sobrantes e inventario; análisis estructural simplificado con hipótesis explícitas; proyectos, variantes, comparación, plantillas, importación/exportación.

Pendiente (señalado en la interfaz): configuración C (estructura personalizada / edición libre), refuerzos diagonales, conector de anclaje oculto, estanterías, lámparas, exportación STEP, rigidez lateral y verificación de uniones, representación 3D de escuadras.

## Datos que deben confirmarse con el fabricante / proveedor

El perfil 4040 Aluar (CNC Insumos) se carga con: Ø de orificio axial **desconocido**, roscado **desconocido**, geometría de ranura **típica (a confirmar)**, sin peso por metro ni inercias. Por eso la app agrega el roscado M8 como mecanizado, advierte que no puede verificar el Ø, y el análisis estructural informa "sin datos" en lugar de estimar. Los precios iniciales son orientativos (estado "estimado").

## Publicación

Cada push a `main` compila, corre las pruebas y publica la app en GitHub Pages (`.github/workflows/pages.yml`). Requiere que el repositorio sea público (plan gratuito) y que en *Settings → Pages* la fuente sea **GitHub Actions**. Los proyectos de cada visitante se guardan en su propio navegador.

## Texturas

Las fotos de madera de `public/texturas/` son CC0 (dominio público), graduadas a tono de madera terminada:
Poly Haven (oak_veneer_01, black_walnut_veneer_02, ash_veneer, coated_pine, dark_wood, cherry_veneer, oak_veneer_02, angli_veneer, plywood) y ambientCG (Wood087, canto de multilaminado). El wengue es una variante oscurecida del nogal veteado.
