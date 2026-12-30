# Sitio público de Mono Atelier

El sitio vive en este mismo repo, en `sitio/`, y se despliega junto con la
plataforma: la plataforma queda en `/` y el sitio en `/sitio/`. No comparten
nada en el navegador: el sitio no carga React ni Tailwind, es HTML + CSS con
un poco de TypeScript.

- Ver en local: `npm run dev` → <http://localhost:3000/sitio/>
- En producción: <https://www.monoatelier.org> y `https://monoatelieros.vercel.app/sitio/`

## Qué hay (fase 1)

| Pieza | Archivo |
|---|---|
| Página: portada, materiales, obra, escena 3D, servicios, proceso, cotización | `sitio/index.html` |
| Identidad (colores, letra, planos) | `sitio/estilos.css` |
| Portada que se abre, parallax y acordeón | `sitio/movimiento.ts` |
| Escena 3D: recorrido guiado, explorar e hiperrealista | `sitio/escena/visor.ts` |
| Paradas del recorrido: textos y cámaras | `sitio/escena/recorrido.json` |
| Qué abre cada dominio | `middleware.ts` |
| Contador de visitas | `sitio/visitas.ts`, plataforma → **Solicitudes** (`components/VisitasSitio.tsx`) |
| Avances con fotos para el cliente | plataforma → **Projects → el proyecto** (`components/AvancesProyecto.tsx`) |
| Tablas de avances y visitas | `supabase/migrations/20261228_avances_y_visitas.sql` |
| Realidad aumentada y la página del código QR | `sitio/escena/ar.ts`, `sitio/ar/` |
| El bar en 3D: modelo, texturas y renders | `sitio/escena/bar.py`, `sitio/escena/texturas.py` |
| Fotos de obra y acercamientos | `sitio/proyectos/revelar.py` |
| Solicitud de cotización, con foto de referencia (la misma en la portada y en Mi cuenta) | `sitio/formulario.html`, `sitio/solicitud.ts` |
| Preguntas por tipo de proyecto y qué se cotiza aparte | `sitio/detalles.ts`, `supabase/migrations/20261229_detalles_solicitud.sql` |
| Panel para carpinteros: medidas, muebles, 3D, hojas y envío | `sitio/fabricantes/`, motor en `lib/fabrica/` |
| Tarifa y proyectos de fabricantes | `supabase/migrations/20261230_servicio_fabricantes.sql`, plataforma → **Precios** y **Solicitudes** |
| Cotización estimada: precios públicos y cálculo | `sitio/estimador.ts`, `supabase/migrations/20261218_estimador_web.sql` |
| Dónde se deciden los precios públicos | plataforma → **Precios → Estimador del sitio** (`components/EstimadorSitio.tsx`) |
| Cuenta de cliente: registro, entrada y panel | `sitio/cuenta/` |
| Funciones y permisos de las cuentas | `supabase/migrations/20261219_cuentas_cliente.sql` |
| Dónde se liga una cuenta con su cliente | plataforma → **Clients → Cuentas del sitio** (`components/CuentasSitio.tsx`) |
| Términos y aviso de privacidad | `sitio/terminos/`, `sitio/privacidad/` |
| Tabla y bucket de solicitudes | `supabase/migrations/20261217_solicitudes_web.sql` |
| Dónde se atienden | plataforma → **Solicitudes** (`pages/Solicitudes.tsx`) |

### La identidad

Sale de la plantilla de cotización (`Documentos/TEMPLATE Mono Atelier .pdf`),
que es constructivista: el logotipo está sacado en vectores de ahí, y también
su azul tinta (`#0C0431`), mostaza (`#E1C34F`), lavanda (`#7D88B4`) y gris.
Las tres figuras del logotipo no son adorno: son las ventanas por donde se ven
la obra y los materiales. Una sola letra, Jost (la Futura libre; la plantilla
usa Futura).

Lo que se evita a propósito, porque es lo que hace que una página parezca
plantilla: fondo crema con serif de alto contraste, etiquetas en MAYÚSCULAS
sobre cada título, "01 / 02 / 03" donde no hay una secuencia, flechas en los
botones, texto en monoespaciada y todo apareciendo con un desvanecido.

## La escena 3D

Es el bar de la portada, recreado en 3D. **Las medidas se estimaron sobre la
foto** (`MEDIDAS`, al principio de `sitio/escena/bar.py`): con las reales, se
cambian ahí y se vuelve a generar todo.

- **Recorrido**: la visita guiada, y como abre la escena. La cámara camina por
  el modelo en vivo entre seis paradas y, al llegar, la imagen se vuelve el
  render de Blender hecho desde esa misma cámara. Los textos y las cámaras están
  en `sitio/escena/recorrido.json`; cambiar un texto no pide nada más, cambiar
  una cámara pide volver a hacer su render.
- **Explorar**: three.js en vivo. Se gira, se abren puertas, se cambia la
  madera (ámbar, nogal, ébano) y la piedra (blanca, negra). Con otros acabados,
  el recorrido se queda en el modelo en vivo.
- **Hiperrealista**: 25 renders de Blender (Cycles) sobre el mismo arco de
  cámara; al arrastrar se pasa de uno a otro. Van con el acabado original.
- **Verlo en mi espacio**: lleva a `ar/`, que en iPhone abre Quick Look (USDZ) y
  en Android Scene Viewer (GLB), a tamaño real o en maqueta de 30 cm. En
  computadora enseña un código QR a esa página.

**Si la realidad aumentada no abre**, casi siempre es una de éstas:

- El QR se escaneó desde una vista previa de Vercel (piden sesión). El código ya
  apunta siempre a producción, pero por eso *una vista previa no prueba la
  versión nueva de `ar/`*: se prueba en producción.
- Se abrió dentro de Instagram, Facebook u otra app. La página lo detecta y
  explica cómo pasar a Safari o Chrome.
- Android sin "Servicios de Google Play para RA", o un teléfono que no es
  compatible con ARCore. El modelo se puede girar ahí mismo de todos modos.

Para regenerarla (Python 3.13):

```
python3.13 -m venv bl && bl/bin/pip install bpy numpy pillow scipy
bl/bin/python sitio/escena/texturas.py tx
bl/bin/python sitio/escena/bar.py tx modelos sitio/escena/modelos
bl/bin/python sitio/escena/bar.py tx render cuadros 0-24 64 1440   # ~2 min por cuadro en 4 núcleos
bl/bin/python sitio/escena/bar.py tx recorrido paradas 0-5 80 1920  # ~5 min por parada; van a sitio/escena/recorrido/<clave>.webp
```

Los cuadros se guardan como `sitio/escena/cuadros/00.webp` … `24.webp`. Si se
mueve la cámara en `CAMARA`, hay que rehacer modelos **y** cuadros: comparten
encuadre.

## Para que las solicitudes lleguen

1. Corre `supabase/migrations/20261217_solicitudes_web.sql` en Supabase
   (SQL Editor). Necesita que ya esté `20260929_auth_perfiles.sql`.
2. Listo: el sitio usa las mismas `VITE_SUPABASE_URL` y
   `VITE_SUPABASE_ANON_KEY` que la plataforma.

Mientras la migración no esté, el sitio **no pierde la solicitud**: en vez de
"ya la tenemos" le ofrece al cliente mandarla por WhatsApp con todo lo que
escribió. `node prueba-sitio.mjs` comprueba que la llave pública sólo puede
insertar una solicitud nueva y nunca leer.

## Cotización estimada

Mientras el cliente llena el paso de medidas, el sitio le enseña una inversión
estimada: *"Desde $9,120 MXN + IVA — 3.2 m × $2,850 por metro lineal"*.

- Los precios salen de `estimador_web`, la lista de precios **pública**. No es
  la lista maestra: es lo que decides anunciar por tipo de espacio.
- Se editan en la plataforma, **Precios → Estimador del sitio**: se cobra por
  metro lineal o por pieza, precio *desde*, precio *hasta* opcional (con él el
  sitio dice "Entre X y Y") y una nota de qué incluye.
- **Nada se publica solo.** La migración propone el precio base de tus
  servicios Cocina, Closet y Muebles de Baño, pero sin activar. El sitio no
  enseña un estimado hasta que revises la cifra y marques *Publicado*.
- Un tipo sin publicar (o sin precio) no enseña estimado; la solicitud
  funciona igual.
- El estimado que vio el cliente queda guardado en su solicitud y aparece en
  su tarjeta. Lo calcula la base al guardar, no el navegador.

- Se anuncia como **precio básico en MDF, con herrajes comunes**, y sin cubierta
  en cocinas y baños. La madera siempre sale como "se cotiza aparte".
- Cada espacio tiene sus preguntas (isla, torre para horno, fondo, vestidor…).
  No cambian la cifra: lo que no entra en el básico se le dice al cliente en el
  estimado y al equipo en Solicitudes ("Falta cotizar aparte: …"). La lista y
  qué cuenta como "aparte" están en `sitio/detalles.ts`.
- Las respuestas se guardan en `solicitudes_web.detalles`. Sin la migración
  `20261229_detalles_solicitud.sql` llegan escritas en la descripción.

Para activarla: corre `supabase/migrations/20261218_estimador_web.sql` y
publica los tipos que quieras desde Precios.

## Servicio a fabricantes

`/fabricantes/` es para otros carpinteros: escriben sus muros en centímetros,
eligen qué quieren (tarja, cajonera, torre, despensa, refrigerador, especiero,
alacenas, isla), la página propone anchos y ellos los ajustan. Todo se calcula
en el navegador con `lib/fabrica/`; no usa ningún modelo de IA.

| Archivo de `lib/fabrica/` | Qué hace |
|---|---|
| `motor.ts` | De muebles a piezas, con cinta, barrenos y herrajes. Mismas reglas de armado que Forge |
| `propuesta.ts` | Propone y reparte anchos para llenar el muro exacto |
| `acomodo.ts` | Acomoda en hojas de 2440 × 1220, fresa de 1/4", sin girar lo que lleva veta |
| `tarifa.ts` | Mide el trabajo y le pone precio |
| `salidas.ts`, `documento.ts` | Alzados, lista CSV, DXF por hoja, despiece y cotización imprimibles |
| `escena.ts` | El 3D, hecho con las mismas piezas que se cortan |

**Cómo se cobra.** El router no corta por desplazamiento, así que se cobra lo
que de verdad hace: montar la hoja, metros de corte, calados y barrenos. Para
comparar con una maderería, `pasadasSierra` cuenta los cortes de lado a lado
que pedirían las mismas piezas y divide el costo entre ellos.

**Antes de publicar la tarifa** (Precios → Tarifa a fabricantes) hay que poner
los datos reales del router: avance, pasadas, minutos por hoja y costo por
hora. Los que trae son supuestos. Mientras no se publique, la página enseña
piezas, hojas y metros, sin precio.

Lo que mandan llega a **Solicitudes → Fabricantes**, con despiece, cotización,
CSV y DXF. En pantalla el carpintero sólo ve la lista de un mueble. Es una
barrera comercial, no técnica: el cálculo corre en su navegador.

Pruebas: `npm run prueba:fabrica` (geometría, acomodo y tarifa) y
`node prueba-sitio.mjs` (permisos de las tablas).

## Cuenta de cliente

En `/sitio/cuenta/` un cliente crea su cuenta (nombre, correo, WhatsApp y
contraseña), confirma su correo y entra a su panel:

- **Sus solicitudes**, con folio, medidas, el estimado que vio y en qué van
  (Recibida, En conversación, Cotizada, Cerrada).
- **Sus proyectos**, cuando el equipo liga su cuenta con su ficha del
  directorio: la fase en que va y su porcentaje, la fecha de entrega, los
  **avances con fotos** que publica el equipo, su cotización (partidas y
  subtotal) y el botón para ver su diseño en 3D y realidad aumentada.
- **Sus datos**: nombre y WhatsApp.

Lo que conviene saber:

- **El cliente no lee ninguna tabla.** Todo le llega de la función
  `mi_cuenta()`, que sólo entrega lo de quien tiene la sesión. Nunca ve
  costos, márgenes, presupuesto interno ni notas.
- **Qué proyectos ve lo decide el equipo.** En la plataforma, *Clients →
  Cuentas del sitio*, se liga la cuenta con un cliente del directorio. Si el
  correo coincide se sugiere, pero no se liga sola. Sin liga, la cuenta sólo
  ve sus solicitudes.
- **Proyecto con cotización y 3D.** La cotización sale del proyecto
  (`projects.quote_id`); el diseño, del modelo de Forge publicado y ligado al
  proyecto. Si falta alguno, esa parte simplemente no aparece.
- **Solicitudes de antes de registrarse.** El navegador las recuerda y las
  une a la cuenta al entrar. Las que se mandan con sesión quedan ligadas solas.
- **Sesión aparte de la plataforma.** La cuenta de cliente guarda su sesión
  con otra llave (`mono-cuenta`): entrar al sitio no abre ni cierra la sesión
  del equipo.
- Los beneficios y descuentos de miembros todavía no existen: el sitio los
  anuncia como "Próximamente".

### Publicar un avance

En la plataforma, *Projects → el proyecto → Avances para el cliente*: título,
nota, fase, fecha y hasta 12 fotos (se pueden tomar ahí mismo con el teléfono).

- Las fotos se reducen a 2000 px y se les quita la ubicación GPS antes de subir.
- Van a un bucket privado. Sólo las abren el equipo y el cliente ligado a ese
  proyecto, con ligas que caducan en una hora.
- "Ocultar" lo quita de la cuenta del cliente, con sus fotos, sin borrarlo.
- La pantalla avisa si el cliente todavía no tiene cuenta ligada, que es cuando
  nadie más que el equipo lo ve. "Avisarle" abre WhatsApp con el mensaje escrito.

Para activarla:

1. Corre `supabase/migrations/20261219_cuentas_cliente.sql` y después
   `supabase/migrations/20261228_avances_y_visitas.sql`.
2. Supabase → Authentication → **URL Configuration → Redirect URLs**: agrega
   `https://www.monoatelier.org/cuenta/` y
   `https://monoatelieros.vercel.app/sitio/cuenta/`. Sin eso, el enlace del correo de
   confirmación abre el login de la plataforma en vez de la cuenta.
3. Supabase → Authentication → Sign In / Providers → Email: "Confirm email"
   **activado** (ya lo pedía la migración de Auth).
4. **Indispensable para que se registren clientes**: configura un servidor de
   correo propio (SMTP) en Supabase → Authentication → Emails → SMTP Settings.
   El correo de fábrica sólo escribe a los miembros de tu organización de
   Supabase: a un cliente le contesta "Email address not authorized" y la página
   le ofrece WhatsApp. No apagues "Confirm email" para brincarte este paso:
   cualquiera podría registrarse con el correo de otra persona.

Un correo del equipo no sirve para probar el registro: ya tiene cuenta, así que
Supabase no manda nada y la página lo dice.

Mientras la migración no esté, la página dice que el acceso de clientes aún
no está activo y ofrece WhatsApp.

## Visitas

Arriba de las solicitudes, en la plataforma: hoy, 7, 30 o 90 días, personas
distintas, de dónde llegan, qué ven y con qué, y cuántas solicitudes salieron.

- **Visita** es alguien que tuvo el sitio a la vista 3 segundos; si vuelve
  después de media hora, cuenta otra. **Persona** es un navegador: quien entra
  desde su teléfono y su computadora cuenta dos veces.
- No cuentan robots, vistas previas, copias locales ni quien pide no ser
  rastreado. Un bloqueador de anuncios también puede dejar visitas fuera: el
  número real suele ser un poco mayor.
- Las del equipo no cuentan en `monoatelieros.vercel.app/sitio/`. En
  `www.monoatelier.org` el navegador no puede saber que tienes sesión: abre una
  vez `www.monoatelier.org/?equipo=1` en cada aparato tuyo (`?equipo=0` lo revierte).
- Se guarda un número al azar por navegador. Ni IP, ni nombre, ni correo.
- Empieza a contar el día que se corre `20261228_avances_y_visitas.sql`; no hay
  forma de recuperar las visitas de antes.

## Fotos de proyectos

Las fotos originales —tal como salieron del teléfono— van en
`docs/Fotos trabajos/` y no se tocan. Las del sitio salen de ahí con
`sitio/proyectos/revelar.py`, en tres pasos:

1. **Reencuadre.** Quita lo que distrae (un pasillo al fondo, cables en el
   piso, el logotipo o la pantalla de un cliente, alguien que se atravesó) y
   deja la proporción de la galería.
2. **Mejora con Higgsfield** (Image Upscale a 4K, 2 créditos por foto): sube
   resolución y nitidez. Es manual: se suben los recortes y se bajan las
   mejoradas. Redibuja el detalle fino (veta, textura) sin mover formas; donde
   inventa algo que no estaba, como el texto de una etiqueta, el script regresa
   a los píxeles originales.
3. **Revelado.** Balance de blancos, exposición, sombras y una gradación común
   (neutros cálidos, negros ligeramente mate, saturación contenida) para que
   fotos tomadas con luces distintas se lean como una sola serie.

Nada de esto mueve, borra ni inventa un mueble.

Para sumar una foto:

1. Súbela a `docs/Fotos trabajos/`.
2. Agrega su renglón a `FOTOS` en `sitio/proyectos/revelar.py` (archivo,
   recorte y tamaño) y, si hace falta, sus ajustes en `AJUSTES`.
3. `python3 sitio/proyectos/revelar.py recortar <carpeta>`, mejora ese recorte
   en Higgsfield y guárdalo con el mismo nombre en otra carpeta.
4. `python3 sitio/proyectos/revelar.py exportar <carpeta de mejoradas>`.
5. En `sitio/index.html`, sección *Obra*, cambia una de las cinco `.hoja` del
   acordeón. Son cinco a propósito: con más, las cerradas quedan muy angostas.

Las fotos que no están en el acordeón siguen en la carpeta por si se quieren
rotar.

Antes de publicar una foto, revisa que no enseñe el nombre o el logotipo de un
cliente sin su permiso.

## El dominio monoatelier.org

`www.monoatelier.org` abre el sitio y `monoatelieros.vercel.app` sigue abriendo
la plataforma: lo decide `middleware.ts` según el dominio. `monoatelier.org`
redirige a `www`. Los dos ya están dados de alta en el proyecto de Vercel.

En el DNS (Namecheap → Domain List → Manage → Advanced DNS) van estos dos
registros, y se borra el "URL Redirect" que trae de fábrica:

| Tipo | Host | Valor |
|---|---|---|
| CNAME | `www` | `940472aa55c5772e.vercel-dns-017.com.` |
| A | `@` | `216.198.79.1` |

El certificado lo saca Vercel solo cuando el DNS apunta. Los QR de los diseños
de Forge (`/?ar=…`) funcionan en los dos dominios.

## Antes de publicarlo

- [x] Aviso de privacidad y términos: con responsable y domicilio (28 dic 2026).
      Conviene que los revise un asesor, sobre todo vigencia de la cotización
      (15 días) y cancelaciones.
- [ ] Servidor de correo propio en Supabase (ver *Cuenta de cliente*).
- [ ] Decidir si el sitio muestra la dirección del taller (hoy sólo dice
      "Cd. Juárez · visitas con cita").
- [ ] Confirmar teléfono y correo de contacto (salen de la plantilla).

## Lo que sigue

| Fase | Qué | Depende de |
|---|---|---|
| 2 | Estimado por **nivel de acabado** (melamina, laca, alto brillo, madera) y con cubierta, no sólo por metro | un precio público por nivel |
| 2 | **Tu referencia, leída**: el cliente sube su foto y recibe la ficha (qué se fabrica tal cual, qué no) — el mismo lector de Forge | costo por lectura; límite por persona |
| 3 | Contrato en línea con aceptación registrada, y documentos del proyecto (entrega, factura) en la cuenta | texto del contrato |
| 3 | Aviso al equipo cuando llega una solicitud o se registra alguien (correo o Discord) | elegir el canal |
| 4 | **Pagos en línea** (anticipo y parcialidades) ligados a la factura y al REP | elegir pasarela: Stripe, Mercado Pago o Conekta |
| 4 | Membresía con beneficios y preventas | reglas de descuento |
| 5 | Tienda de piezas de línea | catálogo, inventario, envíos |
| 5 | Estudio abierto: agenda de talleres y eventos, convocatoria de diseñadores | calendario |
