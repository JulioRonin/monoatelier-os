# Sitio público de Mono Atelier

El sitio vive en este mismo repo, en `sitio/`, y se despliega junto con la
plataforma: la plataforma queda en `/` y el sitio en `/sitio/`. No comparten
nada en el navegador: el sitio no carga React ni Tailwind, es HTML + CSS con
un poco de TypeScript.

- Ver en local: `npm run dev` → <http://localhost:3000/sitio/>
- En Vercel: `https://<tu-despliegue>/sitio/`

## Qué hay (fase 1)

| Pieza | Archivo |
|---|---|
| Portada, servicios, proceso, proyectos, miembros, estudio abierto | `sitio/index.html` |
| Identidad (colores, tipografías, retícula) | `sitio/estilos.css` |
| Solicitud de cotización en 4 pasos, con foto de referencia | `sitio/solicitud.ts` |
| Visor 3D de una cocina real del motor (se descarga al pedirlo) | `sitio/demo3d.ts`, `sitio/demo-cocina.json` |
| Aviso de privacidad (**borrador**) | `sitio/privacidad/index.html` |
| Tabla y bucket de solicitudes | `supabase/migrations/20261217_solicitudes_web.sql` |
| Cotización estimada: precios públicos y cálculo | `sitio/estimador.ts`, `supabase/migrations/20261218_estimador_web.sql` |
| Dónde se deciden los precios públicos | plataforma → **Precios → Estimador del sitio** (`components/EstimadorSitio.tsx`) |
| Cuenta de cliente: registro, entrada y panel | `sitio/cuenta/` |
| Funciones y permisos de las cuentas | `supabase/migrations/20261219_cuentas_cliente.sql` |
| Dónde se liga una cuenta con su cliente | plataforma → **Clients → Cuentas del sitio** (`components/CuentasSitio.tsx`) |
| Términos y condiciones (**borrador**) | `sitio/terminos/index.html` |
| Dónde se atienden | plataforma → **Solicitudes** (`pages/Solicitudes.tsx`) |

La identidad sale de la plantilla de cotización: tinta azul marino, las tres
figuras del logo (círculo mostaza, triángulo lavanda, barra gris), una didona
para títulos y una geométrica tipo Futura para texto. Las tipografías van
dentro del sitio (no se piden a Google).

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

Para activarla: corre `supabase/migrations/20261218_estimador_web.sql` y
publica los tipos que quieras desde Precios.

## Cuenta de cliente

En `/sitio/cuenta/` un cliente crea su cuenta (nombre, correo, WhatsApp y
contraseña), confirma su correo y entra a su panel:

- **Sus solicitudes**, con folio, medidas, el estimado que vio y en qué van
  (Recibida, En conversación, Cotizada, Cerrada).
- **Sus proyectos**, cuando el equipo liga su cuenta con su ficha del
  directorio: la fase en que va, la fecha de entrega, su cotización (partidas
  y subtotal) y el botón para ver su diseño en 3D y realidad aumentada.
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

Para activarla:

1. Corre `supabase/migrations/20261219_cuentas_cliente.sql`.
2. Supabase → Authentication → **URL Configuration → Redirect URLs**: agrega
   `https://<tu-dominio>/sitio/cuenta/`. Sin eso, el enlace del correo de
   confirmación abre el login de la plataforma en vez de la cuenta.
3. Supabase → Authentication → Sign In / Providers → Email: "Confirm email"
   **activado** (ya lo pedía la migración de Auth).
4. **Antes de lanzar**: configura un servidor de correo propio (SMTP) en
   Supabase. El correo que trae Supabase de fábrica sólo deja mandar unos
   cuantos por hora y es para pruebas: con él, el tercer cliente que se
   registre en la misma hora no recibe su confirmación.

Mientras la migración no esté, la página dice que el acceso de clientes aún
no está activo y ofrece WhatsApp.

Cuando el sitio viva en `monoatelier.com.mx` y la plataforma en otro dominio,
el botón "Ver mi diseño en 3D y AR" (hoy `/?ar=<id>`, mismo dominio) tiene que
apuntar al dominio de la plataforma.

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
5. Agrega su `<figure>` en la sección *Proyectos* de `sitio/index.html`. La
   galería es una retícula de 4 columnas: un retrato ocupa 1, una foto
   horizontal (`mosaico__pieza--ancha`) ocupa 2, y la principal
   (`mosaico__pieza--mayor`) 2 × 2. Para que no queden huecos, la suma por
   fila tiene que dar 4.

Antes de publicar una foto, revisa que no enseñe el nombre o el logotipo de un
cliente sin su permiso.

## Poner el dominio monoatelier.com.mx

Hoy el proyecto de Vercel sólo tiene `monoatelieros.vercel.app`. Para que el
dominio abra el sitio y no el login de la plataforma:

1. Agrega el dominio al proyecto en Vercel (Settings → Domains).
2. Agrega un `vercel.json` con una reescritura por host: `/` →
   `/sitio/` sólo cuando el host es `monoatelier.com.mx`. Los QR de AR
   (`/?ar=…`) y el login siguen en `monoatelieros.vercel.app`.

No está puesto todavía a propósito: hacerlo sin el dominio conectado no
cambia nada, y hacerlo mal deja al equipo sin login.

## Antes de publicarlo

- [ ] La foto de la recepción del consultorio enseña el nombre de los doctores
      en el letrero: confirmar que el cliente está de acuerdo, o quitarla.
- [ ] Aviso de privacidad: falta razón social y domicilio del responsable, y
      quitar el recuadro rojo de "Borrador".
- [ ] Términos y condiciones: es un borrador armado con la plantilla de
      cotización y el documento de entrega; falta revisión y quitar el recuadro.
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
