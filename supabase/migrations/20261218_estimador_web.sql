-- Cotización estimada del sitio público.
--
-- El sitio enseña una inversión estimada mientras el cliente llena su
-- solicitud ("Desde $9,120 MXN + IVA"). Ese número NO sale de la lista de
-- precios interna: sale de esta tabla, que es la lista de precios PÚBLICA —
-- lo que Mono Atelier decide anunciar por tipo de espacio. Se edita en la
-- plataforma (Precios → Estimador del sitio).
--
-- Nada se publica solo: las filas nacen con activo = false. Esta migración
-- propone el precio "desde" tomando el precio base de tus servicios Cocina,
-- Closet y Muebles de Baño, pero el sitio no enseña nada hasta que revises
-- cada cifra y la actives.
--
-- Requiere 20261217_solicitudes_web.sql. Es idempotente.

create table if not exists public.estimador_web (
  tipo          text primary key
                check (tipo in ('cocina', 'closet', 'bano', 'mueble', 'interiorismo')),
  -- 'ml' se multiplica por el largo de muros; 'pieza' es por mueble
  unidad        text not null check (unidad in ('ml', 'pieza')),
  precio_desde  numeric(12,2) not null check (precio_desde > 0),
  -- opcional: con él el sitio dice "Entre X y Y" en vez de "Desde X"
  precio_hasta  numeric(12,2) check (precio_hasta >= precio_desde),
  -- qué cubre la cifra, en palabras del cliente ("Mueble sin cubierta")
  incluye       text check (char_length(incluye) <= 160),
  activo        boolean not null default false,
  actualizado   timestamptz not null default now()
);

alter table public.estimador_web enable row level security;

-- El sitio (anónimo) sólo LEE, y sólo lo que está activo.
revoke all on public.estimador_web from anon;
grant select on public.estimador_web to anon;

drop policy if exists publico on public.estimador_web;
create policy publico on public.estimador_web
  for select to anon using (activo);

drop policy if exists miembros on public.estimador_web;
create policy miembros on public.estimador_web
  for all to authenticated
  using (public.es_miembro()) with check (public.es_miembro());

-- ── el estimado que vio el cliente queda en su solicitud ─────────────────
-- Lo calcula la base al insertar, con los precios publicados en ese momento:
-- el navegador no lo manda (no tiene permiso sobre estas columnas), así que
-- nadie puede llegar con un "estimado" inventado.
alter table public.solicitudes_web
  add column if not exists estimado_desde numeric(12,2),
  add column if not exists estimado_hasta numeric(12,2);

create or replace function public.solicitud_estimar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e public.estimador_web%rowtype;
  cantidad numeric;
begin
  new.estimado_desde := null;
  new.estimado_hasta := null;
  select * into e from public.estimador_web where tipo = new.tipo and activo;
  if found then
    cantidad := case when e.unidad = 'ml' then new.largo_m else 1 end;
    if cantidad is not null then
      new.estimado_desde := round(e.precio_desde * cantidad);
      -- igual que el sitio: sólo hay rango si el tope es mayor que el piso
      if e.precio_hasta > e.precio_desde then
        new.estimado_hasta := round(e.precio_hasta * cantidad);
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists solicitud_estimar on public.solicitudes_web;
create trigger solicitud_estimar before insert on public.solicitudes_web
  for each row execute function public.solicitud_estimar();

-- ── propuesta inicial, SIN publicar ──────────────────────────────────────
-- Toma el precio base del servicio con ese nombre, si existe. Es el precio
-- por metro lineal (o por pieza) sin variantes ni adicionales: revísalo antes
-- de activarlo, porque es lo que el sitio le va a decir a un cliente.
do $$
begin
  if to_regclass('public.services') is null then return; end if;

  insert into public.estimador_web (tipo, unidad, precio_desde)
  select 'cocina', 'ml', base_price from public.services
   where lower(trim(name)) = 'cocina' and base_price > 0 and coalesce(active, true)
   order by base_price limit 1
  on conflict (tipo) do nothing;

  insert into public.estimador_web (tipo, unidad, precio_desde)
  select 'closet', 'ml', base_price from public.services
   where lower(trim(name)) = 'closet' and base_price > 0 and coalesce(active, true)
   order by base_price limit 1
  on conflict (tipo) do nothing;

  insert into public.estimador_web (tipo, unidad, precio_desde)
  select 'bano', 'pieza', base_price from public.services
   where lower(trim(name)) in ('muebles de baño', 'mueble de baño') and base_price > 0 and coalesce(active, true)
   order by base_price limit 1
  on conflict (tipo) do nothing;
end $$;
