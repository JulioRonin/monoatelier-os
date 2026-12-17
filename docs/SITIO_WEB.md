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

## Publicar fotos de proyectos

1. Exporta cada foto en WEBP, proporción 4:5, de unos 1600 px de alto.
2. Ponlas en `sitio/proyectos/`.
3. En `sitio/index.html`, sección *Proyectos*, cambia cada
   `<div class="mosaico__arte" …>` por
   `<img src="./proyectos/archivo.webp" alt="Cocina en roble, Campestre" loading="lazy">`
   y su pie (nombre y año en vez de "Próximamente").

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

- [ ] Fotos reales de proyectos (hoy hay composiciones de marca en su lugar).
- [ ] Aviso de privacidad: falta razón social y domicilio del responsable, y
      quitar el recuadro rojo de "Borrador".
- [ ] Decidir si el sitio muestra la dirección del taller (hoy sólo dice
      "Cd. Juárez · visitas con cita").
- [ ] Confirmar teléfono y correo de contacto (salen de la plantilla).

## Lo que sigue

| Fase | Qué | Depende de |
|---|---|---|
| 2 | Estimado por **nivel de acabado** (melamina, laca, alto brillo, madera) y con cubierta, no sólo por metro | un precio público por nivel |
| 2 | **Tu referencia, leída**: el cliente sube su foto y recibe la ficha (qué se fabrica tal cual, qué no) — el mismo lector de Forge | costo por lectura; límite por persona |
| 3 | **Cuenta de cliente**: registro, seguimiento del proyecto, cotización, contrato y documentos; AR de su diseño | Supabase Auth con rol de cliente |
| 3 | Términos y condiciones y contrato en línea, con aceptación registrada | texto legal |
| 4 | **Pagos en línea** (anticipo y parcialidades) ligados a la factura y al REP | elegir pasarela: Stripe, Mercado Pago o Conekta |
| 4 | Membresía con beneficios y preventas | reglas de descuento |
| 5 | Tienda de piezas de línea | catálogo, inventario, envíos |
| 5 | Estudio abierto: agenda de talleres y eventos, convocatoria de diseñadores | calendario |
