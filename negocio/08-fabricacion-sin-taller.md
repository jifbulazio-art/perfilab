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

## Mecanizado real que hace falta (aclarado 2026-12-11)
Diseño elegido: el perfil horizontal apoya sobre la pata y un tornillo lo atraviesa
de forma perpendicular y entra en el **agujero central del extremo de la pata**.
Lo mismo cuando un travesaño se atornilla a otro perfil. El resto de las uniones
se hacen con escuadras.

Dos trabajos:
1. **Roscar el extremo** (agujero central): el 4040 suele venir con ese agujero
   **sin rosca**, del diámetro justo para roscar M8 [A VERIFICAR con CNC Shop]. Se
   hace a mano: macho M8 + giramachos + aceite. En aluminio es fácil, silencioso y lleva minutos.
2. **Agujero pasante en el perfil horizontal**, alineado con la pata:
   - En el depto: taladro + **guía de perforación** (bloque que se calza en el perfil
     y centra la mecha) o un **soporte vertical para taladro**. Ocupan poco. El
     aluminio se agujerea en segundos, así que el ruido dura muy poco. Como
     el agujero (Ø 9 para M8) tiene juego, no hace falta precisión de taladro de banco.
   - Tercerizado: preguntar a CNC Shop o a una tornería de la zona, con plano de la app.

## Barras de 6 m: cuándo importan
CNC Shop vende **tramos de 1 m** y corta el 4040 sin cargo: por eso en la app
"cortado a medida" sale **más barato** que comprar tramos completos (banco: $292k
contra $394k). La optimización a 6 m sólo sirve si aparece un proveedor que venda
barras de 6 m más baratas por metro.

## Regla de diseño: menos mecanizado en el perfil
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
| **B. Ángulo de ferretería + tuerca martillo** (la pieza que se traba en la ranura es la tuerca martillo, que sí es específica del perfil; el ángulo sólo apoya en la cara del perfil) | Ángulo chico de acero/aluminio con agujero (ej. 20×20 o 25×25) + tornillo M8 + tuerca martillo M8 en la ranura ($630 + $744 en CNC Shop) | Es exactamente la "L" que buscás; se consigue en cualquier ferretería; poné cuantas quieras; altura regulable → al ras u hundida | Hay que comprar el ángulo cortado o cortar una tira (una ferretería/metalúrgica lo hace) |
| C. Escuadra exterior usada como apoyo | Un ala en el perfil, la otra bajo la tabla | Producto estándar | Más cara y más grande |
| D. Importado (buscar: "panel mounting bracket", "panel holder", "panel fixing clip" para perfil 2020/4040). Es la pieza vista en fotos: pedir muestras antes de comprar en volumen | El accesorio específico | Prolijo | Plazo y costo de importación |
| E. Rebaje perimetral para entrar en la ranura | Router CNC en todo el canto | Unión a la vista muy linda | Canto queda finito (frágil), la madera se mueve con la humedad y se traba, hay que armar el marco alrededor de la tabla. Reservarlo para paneles chicos que no cargan (laterales, puertas) |

### La pieza china identificada (2026-12-11)
Por las fotos y videos que encontraste, en China se llama **层板托** ("soporte de
estante/tabla" para perfil). Es un extruido de aluminio con una lengüeta que se
**encastra a presión en la ranura** y un ala plana. Hay dos usos:
- **Apoyo** (sin tornillo): la tabla apoya sobre el ala, por dentro del marco. En el
  video, un multilaminado de 18 mm queda **al ras** de un perfil 3030. Sirve para
  superficies de apoyo (asiento de banco, tapa de mesa).
- **Con tornillo y tuerca martillo**: la pieza queda fija en la ranura y aprieta o
  atornilla el panel. Sirve para laterales, fondos o paneles que no deben moverse.

Cómo buscarla y qué pedir:
- Taobao/1688: **层板托 铝型材** + serie. AliExpress / Alibaba: *aluminum profile shelf
  support*, *laminate support*, *panel support bracket*, *shelf bracket for T-slot*.
- **Compatibilidad de ranura** (lo más importante): CNC Shop es "tipo Bosch", ranura 8
  en el 4040 (ranura de 8 mm de ancho, ~12 mm de profundidad) y ranura 6 en el 2020. En China eso es
  **欧标 (estándar europeo)**. El 4040 **国标 (estándar nacional)** tiene ranura 10 y
  **no sirve**. Pedir siempre "European standard 4040 slot 8" / "2020 slot 6".
- Preguntar la **altura del ala** respecto a la cara del perfil: define el espesor
  de tabla que queda al ras (en 3030 → 18 mm). En 4040 puede quedar al ras una tabla
  más gruesa o una de 18 algo hundida. En 2020 el perfil mide 20 mm de alto: al ras
  entra sólo una tabla fina (~9–12 mm) o un vidrio.
- Pedir **muestras** (5–10 unidades) antes de comprar en cantidad: probar que
  quede firme y que no se corra con carga.
- En Mercado Libre Argentina no apareció a la venta con búsquedas rápidas. Preguntar
  a CNC Shop si la traen o la pueden conseguir.

### Si no se consigue la pieza china: alternativas (2026-12-12)

**Por qué la pieza china es especial (geometría):** en el 4040 la ranura está
centrada a 20 mm del borde superior y ocupa la franja de 16 a 24 mm. Una tabla de
18 mm al ras tiene la cara de abajo a 18 mm, **justo dentro de esa franja**. Por eso
cualquier soporte que se atornille en esa ranura (ángulo, escuadra) choca con la
tabla. La pieza china lo resuelve con la lengüeta metida *en* la ranura. En el
3030 pasa lo mismo y por eso la venden. En el 2020 (ranura a 10 mm del borde),
al ras sólo entra algo de unos 4–5 mm, como un vidrio.

Opciones, de la más parecida a la menos:

| # | Opción | Resultado | Notas |
|---|---|---|---|
| 1 | ~~Traer la pieza de China~~ | — | Descartado: no se importa |
| 2 | **Copia local**: impresa en 3D (PETG / nylon) para prototipo; en aluminio, fresada por un tornero/fresador a partir de una muestra o un plano | Idéntico | Impresa: probar con carga antes de usarla en asientos. Fresada: cotizar por 20–50 unidades |
| 3 | **Tabla hundida ~8–10 mm**: ángulo de aluminio 20×20 o 25×25 (casa de aluminio / ferretería) con el ala vertical hacia arriba contra el perfil, tornillo **cabeza fresada** M6 + tuerca martillo M6 ranura 8 (queda al ras del ángulo), tabla apoyada en el ala de abajo | Tabla tipo "bandeja", hundida respecto del marco. Prolijo y firme | Holgura de la tabla: +3 mm por lado por el espesor del ángulo. Todo se consigue acá. Medidas a validar con una muestra |
| 4 | **Tabla fina al ras** (≤ 9–10 mm) con el ángulo abajo, tornillo en la ranura por debajo del ala | Al ras | Sirve para estantes, mesas de luz, fondos. **No** para asientos ni tapas que cargan |
| 5 | **Tabla arriba del marco**, atornillada desde abajo con escuadras o con la fijación de tablero (ángulo + tuerca martillo) | Lo clásico | Lo más simple y resistente. No es el look buscado |
| 6 | Perfil con la ranura a la altura justa (3030 como en el video, si aparece proveedor) | Al ras con 18 mm | CNC Shop no vende 3030 |

Recomendación: **planchuela en la ranura** (sección siguiente). Plan B: copia
impresa o fresada (2). Plan C: tabla hundida (3).

### Decisión: sin importar de China → solución local con planchuela (2026-12-12)
Es la misma idea que la pieza china, hecha con un material común.

- Material: **planchuela de aluminio de 1/4" × 1" (6,35 × 25,4 mm)** en barra, de casa de aluminio.
- Se corta en tacos de 30–40 mm, o en tiras largas (ver abajo).
- Cada taco se mete **de canto** en la abertura de la ranura (entra ~3–4 mm, lo que
  mide el labio) y **apoya sobre el labio de abajo de la ranura**. El resto sobresale
  hacia adentro del marco y hace de ala.
- Cuenta en el 4040: labio de abajo a ~24 mm del borde superior − 6 mm de planchuela
  = **apoyo a ~18 mm** → **tabla de 18 mm al ras**. Con 1/4" (6,35) la tabla sobresale
  ~0,3 mm, que no se nota. Si hace falta, se calza con cinta o goma fina.
- Fijación: un tornillo para madera desde abajo, a través de la planchuela hacia la
  tabla. La tabla traba la planchuela (no puede salirse de la ranura porque la tabla
  la tapa) y la planchuela traba la tabla (no puede levantarse). Es el mismo
  principio que la pieza china.
- **Variante en tira continua**: en vez de tacos, una tira a lo largo de todo el lado,
  que se desliza por la ranura antes de cerrar el marco. La tabla queda apoyada en
  todo el borde. Dejarla más corta que la distancia entre escuadras, porque las
  escuadras internas de las esquinas ocupan la misma ranura.
- **2020** (ranura de 6 mm centrada a 10 mm): con planchuela de 1/8" (3,2 mm) el
  apoyo queda a ~10 mm → tabla de ~10 mm al ras (mesas de luz, estantes).
- Herramientas: lo corta la casa de aluminio, o se corta a mano con sierra de arco
  (el aluminio se corta fácil). Agujero con taladro común.

**Antes de diseñar, validar con el perfil real** (con un calibre, que es barato):
ancho de la abertura de la ranura, espesor del labio y altura exacta del labio de
abajo respecto del borde superior. Comprar 1 m de planchuela, probar 3–4 tacos con
un recorte de tabla y cargarlos con peso.

### Panel metido directo en la ranura (sin rebaje)
Foto 2 del video: un panel fino entra **7–9 mm dentro de la ranura**. En 4040
(ranura 8) entra un multilaminado o un MDF de **hasta ~7–8 mm** sin ningún router.
Sirve para laterales, fondos y puertas fijas, no para superficies que cargan. El marco
se arma alrededor del panel. Ojo con la tolerancia de espesor del multilaminado
(medir la placa real).

Recomendación: ver "Decisión: sin importar de China" más abajo (planchuela en la ranura). La app ya tiene un componente "fijación de tablero (ángulo + tuerca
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

### Vidrio encerrado en marco de 2020 (mesa ratona, mesa de luz)
- Problema: las escuadras internas de las esquinas ocupan la misma ranura que el vidrio.
- Solución sin cortar esquinas del vidrio: unir las esquinas con la **unión triple
  externa 2020** (bloque, $7.374 c/u). Va atornillada al agujero central de los extremos
  (pata + 2 perfiles), así que deja **libres las ranuras** para el vidrio. Sólo hay que
  roscar M5 los extremos, no agujerear nada.
- Los perfiles del marco quedan unidos entre sí a través del bloque. No conviene que
  estén unidos sólo a las patas: un marco de 2020 sin uniones firmes en las esquinas
  se deforma.
- Ranura del 2020: ~6 mm. Un vidrio de 6 mm entra justo y sin burlete (los dos tienen
  tolerancia); con 4–5 mm + burlete queda más seguro. Para mesa ratona (~80–100 × 60) el vidrio
  encerrado sirve **de tapa decorativa sobre una tabla**, o como superficie con 5–6 mm
  si es chica. Confirmar con la vidriería [A VERIFICAR].
- El vidrio se coloca durante el armado (se cierra el marco a su alrededor), así que se
  arma en destino o viaja armado.
- 2020 cuesta ~1/3 por metro que el 4040 ($17.921 contra $57.867), pero los cortes menores
  a 1 m cobran $2.000 cada uno. Patas de 2020 en mesa ratona: agregar travesaño
  inferior o usar 2040 para que no se mueva de costado.

Siempre **templado**, canto pulido, esquinas con radio. El templado se hace después
de cortar: medida final sí o sí antes de pedirlo. Espesores y medidas máximas:
**confirmar con la vidriería** para cada uso [A VERIFICAR]. La app ya modela vidrio
en ranura y sobre topes de goma.

Vidrio = **opcional** en la oferta ("¿Le agregamos vidrio?"), con precio aparte.

## Madera y terminación
Nota sobre "fenólico": en corralón, *fenólico* suele ser multilaminado con film
fenólico marrón para encofrado (no queda lindo de mueble). Lo que se busca es
**multilaminado de calidad** (guatambú, eucalipto, pino, o abedul importado) con el
canto de capas a la vista, o **enchapado** (MDF/aglomerado con chapa de madera real).
Pedir muestras y precios por placa y por corte [A COTIZAR]. Plan: una sola familia
(multilaminado 18 mm), terminación clara con laca; la versión entintada oscura, después.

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

## Logística sin auto
No manejás → todo traslado se terceriza y **va en el precio** (el competidor ofrece
envío sin cargo en CABA: es el estándar a igualar).
- Perfiles y herrajes: CNC Shop envía al depto (o a quien los vaya a mecanizar).
- Tabla: el centro de corte entrega en el depto o directo al cliente.
- Al cliente: flete por app o fletero de confianza para muebles medianos; envíos por
  app en auto para cosas chicas (mesa de luz) [A COTIZAR tarifas típicas en CABA].
- Forma de entrega estándar: **pre-armado en subconjuntos** (patas con herrajes ya
  puestos, perfiles roscados y agujereados, tabla con las fijaciones colocadas) + bolsa
  de tornillos + llave + instructivo con QR a video. El cliente arma en 10–15 min.
  Armado a domicilio como extra (vas vos en transporte o un armador).

## Dónde se arma
- Muebles chicos (banco, mesa ratona, auxiliar): en el depto, para foto y control.
- Escritorios y mesas: **armado en la casa del cliente**. La tabla puede ir directo
  del centro de corte al cliente; vos llevás la estructura y los herrajes. El armado
  a domicilio se cobra como servicio (y es un argumento de venta en CABA).
