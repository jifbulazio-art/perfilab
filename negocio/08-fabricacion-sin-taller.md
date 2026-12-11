# 8. Fabricación sin taller (modelo actual)

Situación: monoambiente en Las Cañitas (CABA), sin herramientas para cortar
perfil ni madera, sin espacio de taller. Se trabaja **a pedido**: los muebles se
publican y los materiales se compran recién cuando hay una venta (con la seña).

Idea central: **cada proceso lo hace un proveedor, y el diseño se adapta para que
haya la menor cantidad de procesos posible.** Lo único propio es diseñar, comprar,
controlar, armar y entregar.

## Quién hace cada cosa
| Proceso | Quién | Cómo se pide | Estado |
|---|---|---|---|
| Corte de perfil | CNC Shop | Lista de cortes de la app. 4040: corte sin cargo (mín. 160 mm, ±0,5 mm). 2020/2040: $2.000 por tramo < 1 m | Resuelto |
| Agujeros / roscado de perfil | **Evitarlo con el diseño** (ver abajo); si hace falta: preguntar a CNC Shop, o tornería/metalúrgica de la zona con plano de la app | Plano de piezas (PDF/DXF) | [A VERIFICAR] |
| Corte de tabla + canto | Centro de corte / placa (en CABA hay muchos) | Lista de cortes de la app | [A COTIZAR] |
| Rebajes, agujeros, calados en madera | **Router CNC de madera** (servicio por archivo) | DXF que exporta la app | [A COTIZAR] — solo si hace falta |
| Entintado + laqueado | Lustrador / laqueador | Piezas ya cortadas | Etapa 2 |
| Vidrio templado | Vidriería (corta y templa a medida) | Medida final + canto pulido + radio de esquinas | [A COTIZAR] |
| Armado | Vos: en el depto (muebles chicos) o **en la casa del cliente** | Instructivo de la app | — |
| Entrega | Vos (auto/taxi/flete) o el proveedor de la tabla directo al cliente | — | [A DEFINIR] |

## Regla de diseño: "cero mecanizado" en el perfil
El agujero de acceso y el roscado sólo hacen falta para la **unión por tornillo
axial pasante**. Si las uniones se hacen con **escuadras**, el perfil llega cortado
y ya está: no hay que agujerear ni roscar nada.

- **Escuadra interna oculta 4040** (CNC Shop, $4.566 c/u en pack ×10, tornillos
  incluidos): queda dentro de la ranura, no se ve. Es la opción por defecto.
- **Escuadra exterior 4040** ($8.194): más rígida, se ve. Para patas de mesas grandes
  o como refuerzo.
- **Unión triple externa (bloque)**: queda linda en esquinas a la vista, pero va
  atornillada al agujero central del perfil → requiere **roscar** el extremo (con un
  macho M8 y un giramachos se hace a mano en el depto, en minutos y sin ruido).

En la app: elegir unión por escuadra en todas las uniones y verificar que la BOM no
tenga mecanizados. Comparar el costo de escuadras contra el costo de mecanizar.

## Cómo sostener la tabla "encerrada" dentro del marco
Lo que se busca: la tabla dentro del rectángulo de perfiles (al ras o un poco
hundida), apoyada sobre soportes que se traban en la ranura y atornillada desde abajo.

| Opción | Qué es | Pros | Contras |
|---|---|---|---|
| **A. Soporte para panel de CNC Shop** ("Escuadra Perfil Aluminio Acrílico Vidrio 4040", publicado como "soporte acrílico para perfiles 4040-4080", $4.221 c/u, tornillos incluidos) | Escuadrita que se fija en la ranura y sostiene un panel | Se consigue acá, ya | Falta confirmar que la forma sirva de "lengüeta" para una tabla → **comprar 2 y probar** |
| **B. Ángulo de ferretería + tuerca martillo** | Ángulo chico de acero/aluminio con agujero (ej. 20×20 o 25×25) + tornillo M8 + tuerca martillo M8 en la ranura ($630 + $744 en CNC Shop) | Es exactamente la "L" que buscás; se consigue en cualquier ferretería; poné cuantas quieras; altura regulable → al ras u hundida | Hay que comprar el ángulo cortado o cortar una tira (una ferretería/metalúrgica lo hace) |
| C. Escuadra exterior usada como apoyo | Un ala en el perfil, la otra bajo la tabla | Producto estándar | Más cara y más grande |
| D. Importado ("panel mounting bracket" / "panel holder" para perfil 40) | El accesorio específico | Prolijo | Plazo y costo de importación |
| E. Rebaje perimetral para entrar en la ranura | Router CNC en todo el canto | Unión a la vista muy linda | Canto queda finito (frágil), la madera se mueve con la humedad y se traba, hay que armar el marco alrededor de la tabla. Reservarlo para paneles chicos que no cargan (laterales, puertas) |

Recomendación: **B como solución base** (barata, se consigue, regulable) y probar A
en paralelo. La app ya tiene un componente "fijación de tablero (ángulo + tuerca
martillo)" que modela la B.

Holgura: la tabla debe quedar 1–2 mm más chica por lado que el hueco interior del
marco (tolerancia de corte de la madera + dilatación). Pedir la tabla con esa medida.

## Vidrio: variantes
| Variante | Dónde apoya | Espesor orientativo | Notas |
|---|---|---|---|
| Vidrio sobre la tabla | Toda la superficie | 6 mm | El más simple; protege la madera teñida |
| Vidrio sobre perfiles con topes de goma, sin tabla | Sólo en el marco | 8–10 mm para escritorio/comedor; 6 mm en mesas chicas | Queda aire entre vidrio y perfil |
| Vidrio sobre topes de goma, con tabla abajo | Marco (y tabla) | 6–8 mm | Combinación madera + vidrio |
| **Vidrio dentro de la ranura** (encerrado) | Bordes, dentro de la ranura | 4040: ranura de 8 mm → vidrio de 6 mm con burlete. 2020: ranura de 6 mm → vidrio de 4–5 mm con burlete | El marco se arma alrededor del vidrio. Bien para laterales, puertas, estantes chicos; como superficie de apoyo grande no conviene (sólo agarra unos mm de borde) |

Siempre **templado**, canto pulido, esquinas con radio. El templado se hace después
de cortar: medida final sí o sí antes de pedirlo. Espesores y medidas máximas:
**confirmar con la vidriería** para cada uso [A VERIFICAR]. La app ya modela vidrio
en ranura y sobre topes de goma.

Vidrio = **opcional** en la oferta ("¿Le agregamos vidrio?"), con precio aparte.

## Madera y terminación
**Etapa 1 (sin pintar nada):**
- Melamina en colores ya terminados: negro, nogal, roble oscuro, etc. Superficie
  resistente de fábrica, canto ABS al tono, la corta el centro de corte. Cero trabajo propio.
- Multilaminado (guatambú/eucalipto) con canto a la vista para el look natural:
  necesita barniz/laca → tercerizar o dejarlo para la etapa 2.

**Etapa 2 (diferencial: madera teñida oscura con veta):**
- Base que tome bien el tinte y muestre veta: MDF enchapado o multilaminado de
  **fresno o roble** (el fresno teñido de negro marca mucho la veta).
- Entintado + laca poliuretánica: **tercerizar a un lustrador/laqueador**. En un
  monoambiente: los productos al solvente no van (olor, riesgo); los al agua son
  posibles para pruebas chicas, pero el polvo y el espacio de secado complican la
  calidad. Primero hacer muestras.
- Mostrar estas variantes con las texturas de la app (wengué, nogal, etc.) antes
  de tener proveedor.

## Plazos orientativos [A VERIFICAR con cada proveedor]
| Paso | Plazo |
|---|---|
| Perfil cortado + herrajes (CNC Shop) | pocos días hábiles |
| Tabla cortada con canto | 3–7 días hábiles |
| Entintado + laca | + 1–2 semanas |
| Vidrio templado | 1–2 semanas |
| Armado + entrega | 1 día |

Plazo comercial sugerido: **10–15 días hábiles** (melamina) / **20–25 días hábiles**
(madera teñida o con vidrio). Mejor prometer de más y entregar antes.

## Compras a pedido vs. mayorista
- CNC Shop ya vende por metro y corta: comprar **sólo lo del pedido** no tiene recargo
  en el 4040. Es el modelo correcto para empezar.
- La barra de 6 m sólo conviene cuando la lista de cortes de uno o varios pedidos la
  aprovecha casi entera (la app optimiza barras y muestra el sobrante). Los recortes
  de 4040 se pueden guardar en el depto para patas/travesaños de pedidos siguientes.
- Preguntas para CNC Shop:
  1. ¿Precio por barra de 6 m, cortada según mi lista, y qué pasa con el sobrante?
  2. ¿Descuento por volumen mensual o cuenta de revendedor/fabricante?
  3. ¿Hacen agujeros de acceso y roscado de extremos? ¿Costo por pieza?
  4. ¿Envío a CABA: costo y plazo? ¿Retiro?
  5. ¿Tienen o pueden conseguir 4040 negro y tapa 4040?

## Herramientas mínimas (entran en un cajón)
Juego de llaves Allen (incluir la de 5/6 mm de cabeza botón), taladro atornillador,
macho M8 + giramachos (por si se rosca), escuadra, cinta métrica, nivel, cúter,
guantes, mantas para armar sin rayar.

## Dónde se arma
- Muebles chicos (banco, mesa ratona, auxiliar): en el depto, para foto y control.
- Escritorios y mesas: **armado en la casa del cliente**. La tabla puede ir directo
  del centro de corte al cliente; vos llevás la estructura y los herrajes. El armado
  a domicilio se cobra como servicio (y es un argumento de venta en CABA).
