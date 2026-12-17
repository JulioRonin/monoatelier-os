-- Cuentas de cliente del sitio público (/sitio/cuenta/).
--
-- Un cliente se registra con Supabase Auth, igual que el equipo, pero NO es
-- del equipo: no tiene perfil en `users`, así que la RLS de siempre no le
-- deja ver ninguna tabla. Todo lo que ve sale de tres funciones que sólo le
-- entregan lo suyo:
--
--   mi_cuenta()               su perfil, sus solicitudes y sus proyectos
--   guardar_mi_cuenta(...)    crea o corrige su perfil (nombre y teléfono)
--   reclamar_solicitudes(...) une a su cuenta solicitudes que mandó sin sesión
--
-- Qué proyectos ve lo decide el equipo: en la plataforma (Clients → Cuentas
-- del sitio) se liga la cuenta con un cliente del directorio. Sin esa liga
-- sólo ve sus solicitudes. Nunca ve costos, márgenes ni notas internas.
--
-- ANTES DE CORRER ESTO, en Supabase → Authentication:
--   1. Sign In / Providers → Email: "Confirm email" ACTIVADO (ya debía
--      estarlo por 20260929_auth_perfiles.sql).
--   2. URL Configuration → Redirect URLs: agrega la dirección del sitio con
--      /sitio/cuenta/ al final (y la de las vistas previas si las usas). Sin
--      eso, el correo de confirmación manda al login de la plataforma.
--
-- Requiere 20261218_estimador_web.sql. Es idempotente.

create table if not exists public.cuentas_cliente (
  id        uuid primary key references auth.users (id) on delete cascade,
  correo    text not null,
  nombre    text not null check (char_length(nombre) between 2 and 120),
  telefono  text check (char_length(telefono) <= 24),
  -- id del cliente en `clients`. Lo pone el equipo. Es texto a propósito: el
  -- tipo de clients.id no está en ninguna migración (la tabla se creó a mano)
  -- y así la liga funciona sea uuid o número.
  client_id text,
  -- cuándo aceptó términos y aviso de privacidad (al registrarse)
  terminos  timestamptz not null default now(),
  creada    timestamptz not null default now()
);

create index if not exists cuentas_cliente_client on public.cuentas_cliente (client_id);

alter table public.cuentas_cliente enable row level security;
revoke all on public.cuentas_cliente from anon;

-- Sólo el equipo toca la tabla. El cliente pasa por las funciones de abajo.
drop policy if exists miembros on public.cuentas_cliente;
create policy miembros on public.cuentas_cliente
  for all to authenticated
  using (public.es_miembro()) with check (public.es_miembro());

-- Un cliente con sesión deja de ser `anon`: también tiene que poder leer los
-- precios publicados del estimador (sólo los activos, igual que el sitio).
drop policy if exists publico on public.estimador_web;
create policy publico on public.estimador_web
  for select to anon, authenticated using (activo);

-- ── solicitudes ligadas a una cuenta ─────────────────────────────────────
alter table public.solicitudes_web
  add column if not exists cuenta_id uuid references public.cuentas_cliente (id) on delete set null;
create index if not exists solicitudes_web_cuenta on public.solicitudes_web (cuenta_id);

-- Un cliente con sesión también puede mandar solicitudes (el rol ya no es
-- `anon` sino `authenticated`). Lo que es del equipo lo sella el trigger.
drop policy if exists solicitar_con_sesion on public.solicitudes_web;
create policy solicitar_con_sesion on public.solicitudes_web
  for insert to authenticated with check (not public.es_miembro());

-- Quien no es del equipo no decide estado, notas, fecha ni dueño: la
-- solicitud entra como nueva, con la hora del servidor, y a nombre de SU
-- cuenta si tiene una.
create or replace function public.solicitud_sellar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.es_miembro() then
    return new;
  end if;
  new.creada := now();
  new.estado := 'nueva';
  new.notas_internas := null;
  new.cuenta_id := (select id from public.cuentas_cliente where id = auth.uid());
  return new;
end $$;

drop trigger if exists solicitud_sellar on public.solicitudes_web;
create trigger solicitud_sellar before insert on public.solicitudes_web
  for each row execute function public.solicitud_sellar();

-- ── lo que ve el cliente ─────────────────────────────────────────────────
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
                 'nombre', p.name, 'estado', p.status, 'fase', p.phase, 'avance', p.progress,
                 'inicio', p.start_date, 'entrega', p.due_date,
                 'cotizacion', %s, 'modelo_ar', %s) as fila,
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

create or replace function public.guardar_mi_cuenta(p_nombre text, p_telefono text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_correo text;
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para guardar tu cuenta.' using errcode = '28000';
  end if;
  if public.es_miembro() then
    raise exception 'Esta cuenta es del equipo de Mono Atelier, no de un cliente.' using errcode = '42501';
  end if;
  select lower(email) into v_correo from auth.users
   where id = auth.uid() and email_confirmed_at is not null;
  if v_correo is null then
    raise exception 'Confirma tu correo antes de continuar.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_nombre, ''))) < 2 then
    raise exception 'Escribe tu nombre.' using errcode = '22023';
  end if;

  insert into public.cuentas_cliente (id, correo, nombre, telefono)
  values (auth.uid(), v_correo, left(trim(p_nombre), 120), nullif(left(trim(coalesce(p_telefono, '')), 24), ''))
  on conflict (id) do update
    set nombre = excluded.nombre, telefono = excluded.telefono, correo = excluded.correo;
  return public.mi_cuenta();
end $$;

-- Une a la cuenta solicitudes mandadas SIN sesión. La prueba de que son suyas
-- es conocer su id completo: es un uuid aleatorio que sólo tiene el navegador
-- que la envió (el folio que se enseña son sus primeros 6 caracteres).
create or replace function public.reclamar_solicitudes(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  if not exists (select 1 from public.cuentas_cliente where id = auth.uid()) then
    return 0;
  end if;
  update public.solicitudes_web set cuenta_id = auth.uid()
   where cuenta_id is null and id = any (p_ids[1:20]);
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.mi_cuenta() from public, anon;
revoke all on function public.guardar_mi_cuenta(text, text) from public, anon;
revoke all on function public.reclamar_solicitudes(uuid[]) from public, anon;
grant execute on function public.mi_cuenta() to authenticated;
grant execute on function public.guardar_mi_cuenta(text, text) to authenticated;
grant execute on function public.reclamar_solicitudes(uuid[]) to authenticated;
