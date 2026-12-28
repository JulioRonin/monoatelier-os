-- Avances de proyecto con fotos, y visitas del sitio.
--
-- 1. AVANCES. El equipo publica en la plataforma (Projects → el proyecto →
--    "Avances para el cliente") una nota con fotos. El cliente ligado a ese
--    proyecto la ve en su cuenta del sitio. Las fotos viven en un bucket
--    PRIVADO: sólo las abren el equipo y el cliente dueño del proyecto, y un
--    avance oculto tampoco enseña sus fotos.
-- 2. VISITAS. El sitio avisa cada visita con registrar_visita(). No se guarda
--    IP, ni nombre, ni correo: sólo un número al azar por navegador, la
--    página, de dónde llegó y si es teléfono o computadora. El equipo ve el
--    resumen en Solicitudes con resumen_visitas().
--
-- Requiere 20261219_cuentas_cliente.sql. Es idempotente.

-- ── avances ──────────────────────────────────────────────────────────────
create table if not exists public.avances_proyecto (
  id          uuid primary key default gen_random_uuid(),
  -- texto por lo mismo que cuentas_cliente.client_id: projects se creó a mano
  project_id  text not null,
  creado      timestamptz not null default now(),
  fecha       date not null default (now() at time zone 'America/Ciudad_Juarez')::date,
  titulo      text not null check (char_length(titulo) between 2 and 120),
  nota        text check (char_length(nota) <= 2000),
  fase        text check (char_length(fase) <= 40),
  -- rutas en el bucket 'avances': <project_id>/<uuid>.<ext>
  fotos       text[] not null default '{}' check (cardinality(fotos) <= 20),
  visible     boolean not null default true
);
create index if not exists avances_proyecto_proyecto on public.avances_proyecto (project_id, fecha desc);

alter table public.avances_proyecto enable row level security;
revoke all on public.avances_proyecto from anon;
drop policy if exists miembros on public.avances_proyecto;
create policy miembros on public.avances_proyecto
  for all to authenticated
  using (public.es_miembro()) with check (public.es_miembro());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avances', 'avances', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ¿esta foto es de un avance visible de un proyecto de quien tiene la sesión?
create or replace function public.es_foto_de_mi_avance(p_ruta text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return exists (
    select 1
      from public.cuentas_cliente c
      join public.projects p on p.client_id::text = c.client_id
      join public.avances_proyecto a on a.project_id = p.id::text
     where c.id = auth.uid() and a.visible and p_ruta = any (a.fotos)
       and coalesce(p.status::text, '') not in ('Cancelled', 'No Achieve'));
end $$;
revoke all on function public.es_foto_de_mi_avance(text) from public, anon;
grant execute on function public.es_foto_de_mi_avance(text) to authenticated;

drop policy if exists avances_equipo on storage.objects;
create policy avances_equipo on storage.objects
  for all to authenticated
  using (bucket_id = 'avances' and public.es_miembro())
  with check (bucket_id = 'avances' and public.es_miembro());

drop policy if exists avances_cliente on storage.objects;
create policy avances_cliente on storage.objects
  for select to authenticated
  using (bucket_id = 'avances' and public.es_foto_de_mi_avance(name));

-- mi_cuenta() es la misma de 20261219, más el id y los avances del proyecto
create or replace function public.mi_cuenta() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  c public.cuentas_cliente;
  solicitudes json;
  proyectos json := '[]'::json;
  cotizacion text := 'null';
  modelo text := 'null';
begin
  if auth.uid() is null then
    return null;
  end if;
  if public.es_miembro() then
    return json_build_object('equipo', true);
  end if;
  select * into c from public.cuentas_cliente where id = auth.uid();
  if not found then
    return json_build_object('perfil', null);
  end if;

  select coalesce(json_agg(json_build_object(
           'id', s.id, 'creada', s.creada, 'tipo', s.tipo,
           'largo_m', s.largo_m, 'alto_m', s.alto_m, 'sin_medidas', s.sin_medidas,
           'estado', s.estado,
           'estimado_desde', s.estimado_desde, 'estimado_hasta', s.estimado_hasta
         ) order by s.creada desc), '[]'::json)
    into solicitudes
    from public.solicitudes_web s where s.cuenta_id = c.id;

  -- Proyectos: sólo si el equipo ligó la cuenta con un cliente del directorio.
  -- Se arma la consulta según las columnas que existan, porque projects y
  -- quotes se crearon a mano y no todas las bases tienen quote_id.
  if c.client_id is not null and to_regclass('public.projects') is not null then
    if to_regclass('public.quotes') is not null and exists (
         select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'projects' and column_name = 'quote_id') then
      -- la cotización tal como va en el PDF del cliente: partidas y precios
      cotizacion := $c$(select json_build_object(
                          'fecha', q.date, 'entrega', q.delivery_time,
                          'partidas', to_jsonb(q.items), 'subtotal', q.total_amount)
                        from public.quotes q where q.id::text = p.quote_id::text)$c$;
    end if;
    if to_regclass('public.forge_models') is not null then
      -- el diseño publicado del proyecto, para abrirlo en 3D / AR
      modelo := $m$(select m.id from public.forge_models m
                     where m.project_id::text = p.id::text and m.status = 'published'
                       and m.glb_url is not null
                     order by m.created_at desc nulls last limit 1)$m$;
    end if;
    execute format($q$
      select coalesce(json_agg(t.fila order by t.orden desc nulls last), '[]'::json) from (
        select json_build_object(
                 'id', p.id::text, 'nombre', p.name, 'estado', p.status, 'fase', p.phase, 'avance', p.progress,
                 'inicio', p.start_date, 'entrega', p.due_date,
                 'cotizacion', %s, 'modelo_ar', %s,
                 'avances', (select coalesce(json_agg(json_build_object(
                                 'id', a.id, 'fecha', a.fecha, 'titulo', a.titulo, 'nota', a.nota,
                                 'fase', a.fase, 'fotos', a.fotos)
                               order by a.fecha desc, a.creado desc), '[]'::json)
                               from public.avances_proyecto a
                              where a.project_id = p.id::text and a.visible)) as fila,
               p.start_date::text as orden
          from public.projects p
         where p.client_id::text = $1
           and coalesce(p.status::text, '') not in ('Cancelled', 'No Achieve')
      ) t $q$, cotizacion, modelo)
      into proyectos using c.client_id;
  end if;

  return json_build_object(
    'perfil', json_build_object('nombre', c.nombre, 'correo', c.correo, 'telefono', c.telefono,
                                'vinculada', c.client_id is not null, 'creada', c.creada),
    'solicitudes', solicitudes,
    'proyectos', proyectos);
end $$;

revoke all on function public.mi_cuenta() from public, anon;
grant execute on function public.mi_cuenta() to authenticated;

-- ── visitas ──────────────────────────────────────────────────────────────
create table if not exists public.visitas_web (
  id           bigint generated always as identity primary key,
  creada       timestamptz not null default now(),
  -- el día en Juárez, no en UTC: a las 6 pm ya sería "mañana"
  dia          date not null,
  visitante    uuid not null,
  pagina       text not null,
  origen       text,
  dispositivo  text not null,
  -- true si es la primera página tras 30 minutos sin actividad: eso es "una
  -- visita". Las demás filas son páginas vistas dentro de la misma visita.
  nueva        boolean not null
);
create index if not exists visitas_web_dia on public.visitas_web (dia);
create index if not exists visitas_web_visitante on public.visitas_web (visitante, creada desc);

alter table public.visitas_web enable row level security;
revoke all on public.visitas_web from anon;
drop policy if exists miembros on public.visitas_web;
create policy miembros on public.visitas_web
  for select to authenticated using (public.es_miembro());

create or replace function public.registrar_visita(
  p_visitante uuid, p_pagina text, p_origen text default null, p_dispositivo text default 'computadora')
returns void
language plpgsql security definer set search_path = public as $$
declare
  hoy date := (now() at time zone 'America/Ciudad_Juarez')::date;
  agente text := '';
begin
  if p_visitante is null or public.es_miembro() then
    return;
  end if;
  if p_pagina is null or p_pagina not in ('inicio', 'cuenta', 'ar') then
    return;
  end if;
  begin
    agente := lower(coalesce(current_setting('request.headers', true)::json ->> 'user-agent', ''));
  exception when others then agente := '';
  end;
  if agente ~ 'bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|python|curl|wget' then
    return;
  end if;
  -- recargar la página no suma
  if exists (select 1 from public.visitas_web
              where visitante = p_visitante and pagina = p_pagina
                and creada > now() - interval '30 minutes') then
    return;
  end if;
  -- la función es pública: esto evita que alguien llene la base
  if (select count(*) from public.visitas_web where dia = hoy) >= 20000
     or (select count(*) from public.visitas_web where visitante = p_visitante and dia = hoy) >= 60 then
    return;
  end if;
  insert into public.visitas_web (dia, visitante, pagina, origen, dispositivo, nueva)
  values (hoy, p_visitante, p_pagina,
          nullif(left(lower(regexp_replace(coalesce(p_origen, ''), '[^A-Za-z0-9._ -]', '', 'g')), 60), ''),
          case when p_dispositivo in ('telefono', 'tableta') then p_dispositivo else 'computadora' end,
          not exists (select 1 from public.visitas_web
                       where visitante = p_visitante and creada > now() - interval '30 minutes'));
end $$;

create or replace function public.resumen_visitas(p_dias integer default 30) returns json
language plpgsql stable security definer set search_path = public as $$
declare
  hoy date := (now() at time zone 'America/Ciudad_Juarez')::date;
  n integer := greatest(1, least(coalesce(p_dias, 30), 365));
  desde date := hoy - (n - 1);
begin
  if not public.es_miembro() then
    raise exception 'Sólo el equipo ve las visitas.' using errcode = '42501';
  end if;
  return json_build_object(
    'dias', n,
    'hoy', (select json_build_object('visitas', count(*) filter (where nueva), 'personas', count(distinct visitante))
              from public.visitas_web where dia = hoy),
    'periodo', (select json_build_object('visitas', count(*) filter (where nueva),
                                         'personas', count(distinct visitante), 'paginas', count(*))
                  from public.visitas_web where dia >= desde),
    'anterior', (select json_build_object('visitas', count(*) filter (where nueva), 'personas', count(distinct visitante))
                   from public.visitas_web where dia >= desde - n and dia < desde),
    'solicitudes', (select count(*) from public.solicitudes_web
                     where (creada at time zone 'America/Ciudad_Juarez')::date >= desde),
    'desde_cuando', (select min(dia) from public.visitas_web),
    'por_dia', (select json_agg(json_build_object('dia', d.dia, 'visitas', coalesce(v.visitas, 0),
                                                  'personas', coalesce(v.personas, 0)) order by d.dia)
                  from (select generate_series(desde, hoy, interval '1 day')::date as dia) d
                  left join (select dia, count(*) filter (where nueva) as visitas, count(distinct visitante) as personas
                               from public.visitas_web where dia >= desde group by dia) v on v.dia = d.dia),
    'paginas', (select coalesce(json_agg(t order by t.vistas desc), '[]'::json)
                  from (select pagina as nombre, count(*) as vistas from public.visitas_web
                         where dia >= desde group by pagina) t),
    'origenes', (select coalesce(json_agg(t order by t.vistas desc), '[]'::json)
                   from (select coalesce(origen, 'directo') as nombre, count(*) as vistas from public.visitas_web
                          where dia >= desde and nueva group by 1 order by 2 desc limit 8) t),
    'dispositivos', (select coalesce(json_agg(t order by t.vistas desc), '[]'::json)
                       from (select dispositivo as nombre, count(*) as vistas from public.visitas_web
                              where dia >= desde and nueva group by 1) t));
end $$;

revoke all on function public.registrar_visita(uuid, text, text, text) from public;
revoke all on function public.resumen_visitas(integer) from public, anon;
grant execute on function public.registrar_visita(uuid, text, text, text) to anon, authenticated;
grant execute on function public.resumen_visitas(integer) to authenticated;
