-- Solicitudes de cotización que llegan del sitio público (/sitio/).
--
-- El sitio escribe con la llave PÚBLICA y sin sesión, así que esta tabla es la
-- única de `public` donde un anónimo puede hacer algo — y sólo una cosa:
-- INSERTAR una solicitud nueva. No puede leer (ni la suya), ni cambiar, ni
-- borrar, ni fijar el estado, la fecha o las notas internas. El equipo, con
-- sesión, las ve y las atiende desde la plataforma (pantalla "Solicitudes").
--
-- Requiere 20260929_auth_perfiles.sql (public.es_miembro()). Es idempotente.

create table if not exists public.solicitudes_web (
  -- el id lo genera el navegador: el sitio no puede leer la fila de vuelta,
  -- y así conoce su folio (MA-XXXXXX = primeros 6 del id) sin consultarla
  id              uuid primary key,
  creada          timestamptz not null default now(),
  tipo            text not null check (tipo in ('cocina', 'closet', 'bano', 'mueble', 'interiorismo')),
  largo_m         numeric(5,2) check (largo_m > 0 and largo_m <= 60),
  alto_m          numeric(4,2) check (alto_m > 0 and alto_m <= 8),
  sin_medidas     boolean not null default false,
  etapa           text check (etapa in ('obra_nueva', 'remodelacion', 'habitado')),
  inversion       text check (inversion in ('hasta_100', '100_250', '250_500', 'mas_500')),
  descripcion     text check (char_length(descripcion) <= 1500),
  -- sólo puede apuntar a SU foto: <id>/referencia.<ext> en el bucket 'solicitudes'
  foto_path       text check (foto_path ~ ('^' || id::text || '/referencia\.(jpg|png|webp)$')),
  nombre          text not null check (char_length(nombre) between 2 and 120),
  telefono        text not null check (char_length(telefono) between 10 and 24),
  correo          text check (char_length(correo) <= 160),
  ciudad          text check (char_length(ciudad) <= 80),
  origen          text check (char_length(origen) <= 300),
  -- cuándo aceptó el aviso de privacidad; sin esto no se guarda
  consentimiento  timestamptz not null,
  -- lo que sigue es del equipo: el sitio no lo puede escribir
  estado          text not null default 'nueva'
                  check (estado in ('nueva', 'contactada', 'cotizada', 'descartada')),
  notas_internas  text
);

create index if not exists solicitudes_web_creada on public.solicitudes_web (creada desc);

alter table public.solicitudes_web enable row level security;

-- El anónimo sólo inserta, y sólo las columnas del formulario: `creada`,
-- `estado` y `notas_internas` no están en su permiso, así que toman su default.
revoke all on public.solicitudes_web from anon;
grant insert (id, tipo, largo_m, alto_m, sin_medidas, etapa, inversion, descripcion,
              foto_path, nombre, telefono, correo, ciudad, origen, consentimiento)
  on public.solicitudes_web to anon;

drop policy if exists solicitar on public.solicitudes_web;
create policy solicitar on public.solicitudes_web
  for insert to anon with check (true);

drop policy if exists miembros on public.solicitudes_web;
create policy miembros on public.solicitudes_web
  for all to authenticated
  using (public.es_miembro()) with check (public.es_miembro());

-- ── Fotos de referencia ──────────────────────────────────────────────────
-- Bucket PRIVADO. El límite de tamaño y de tipo lo hace cumplir Storage, no
-- el navegador. Un anónimo sube a <uuid>/referencia.<ext> y nada más; no
-- puede leer, listar, reemplazar ni borrar. El equipo abre la foto con una
-- URL firmada desde la plataforma.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('solicitudes', 'solicitudes', false, 8388608,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists solicitudes_subir on storage.objects;
create policy solicitudes_subir on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'solicitudes'
              and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/referencia\.(jpg|png|webp)$');

drop policy if exists solicitudes_ver on storage.objects;
create policy solicitudes_ver on storage.objects
  for select to authenticated
  using (bucket_id = 'solicitudes' and public.es_miembro());

drop policy if exists solicitudes_borrar on storage.objects;
create policy solicitudes_borrar on storage.objects
  for delete to authenticated
  using (bucket_id = 'solicitudes' and public.es_miembro());

-- PENDIENTE CONOCIDO: nada limita CUÁNTAS solicitudes o fotos manda una misma
-- persona. Si llega spam, el siguiente paso es pasar el envío por una función
-- del servidor con límite por IP (o un captcha) y quitarle el INSERT al anónimo.
