-- Servicio a fabricantes: tarifa pública y proyectos que mandan desde el sitio.
--
-- 1. TARIFA. Lo que se cobra a otros carpinteros por diseño, corte en CNC y
--    encintado. Se edita en la plataforma (Precios → Tarifa a fabricantes).
--    Nace SIN publicar: el sitio enseña piezas, hojas y metros, y sólo pone
--    precio cuando el equipo publica la tarifa.
-- 2. PROYECTOS. El panel /fabricantes/ guarda aquí lo que se armó (muros,
--    muebles y acabados) para que la plataforma saque el despiece completo.
--    Igual que solicitudes_web: el anónimo sólo INSERTA, nunca lee.
--
-- Requiere 20261228_avances_y_visitas.sql y 20260924_tarifas.sql. Es idempotente.

-- ── tarifa ───────────────────────────────────────────────────────────────
create table if not exists public.tarifa_fabricantes (
  clave        text primary key check (clave in (
                 'hoja', 'corte_m', 'corte_fondo_m', 'calado_m', 'barreno', 'canto_m',
                 'diseno_mueble', 'render', 'cotizacion', 'minimo')),
  precio       numeric(10,2) not null check (precio >= 0),
  activo       boolean not null default false,
  actualizado  timestamptz not null default now()
);
alter table public.tarifa_fabricantes enable row level security;
revoke all on public.tarifa_fabricantes from anon;
grant select on public.tarifa_fabricantes to anon;
grant select, insert, update, delete on public.tarifa_fabricantes to authenticated;

drop policy if exists publico on public.tarifa_fabricantes;
create policy publico on public.tarifa_fabricantes
  for select to anon using (activo);
drop policy if exists miembros on public.tarifa_fabricantes;
create policy miembros on public.tarifa_fabricantes
  for all to authenticated
  using (public.es_miembro()) with check (public.es_miembro());

-- los mismos números que TARIFA_PROPUESTA en lib/fabrica/tarifa.ts
insert into public.tarifa_fabricantes (clave, precio) values
  ('hoja', 35), ('corte_m', 2.9), ('corte_fondo_m', 1.6), ('calado_m', 6), ('barreno', 0.8),
  ('canto_m', 13), ('diseno_mueble', 160), ('render', 550), ('cotizacion', 450), ('minimo', 900)
on conflict (clave) do nothing;

-- lo que cuesta la máquina: interno, no lo lee el sitio
insert into public.ajustes (clave, valor, descripcion) values
  ('maquina_cnc', '{"avance": 5, "pasadas": 2, "minutosHoja": 6, "segundosBarreno": 4, "costoHora": 280}',
   'Router CNC: m/min cortando, pasadas en 15 mm, minutos por hoja, segundos por barreno y costo por hora. Son supuestos hasta medirlos.')
on conflict (clave) do nothing;

-- ── proyectos ────────────────────────────────────────────────────────────
create table if not exists public.proyectos_fabricante (
  id              uuid primary key,
  creado          timestamptz not null default now(),
  -- null cuando sólo manda su croquis para que el estudio lo dibuje
  proyecto        jsonb check (jsonb_typeof(proyecto) = 'object' and char_length(proyecto::text) <= 30000),
  servicios       jsonb not null check (jsonb_typeof(servicios) = 'object' and char_length(servicios::text) <= 600),
  -- lo que decía la pantalla; lo manda el navegador, así que es sólo referencia
  total_visto     numeric(12,2) check (total_visto >= 0),
  notas           text check (char_length(notas) <= 1500),
  foto_path       text check (foto_path ~ ('^' || id::text || '/referencia\.(jpg|png|webp)$')),
  nombre          text not null check (char_length(nombre) between 2 and 120),
  telefono        text not null check (char_length(telefono) between 10 and 24),
  correo          text check (char_length(correo) <= 160),
  ciudad          text check (char_length(ciudad) <= 80),
  consentimiento  timestamptz not null,
  -- lo que sigue es del equipo
  estado          text not null default 'nueva'
                  check (estado in ('nueva', 'contactada', 'cotizada', 'descartada')),
  notas_internas  text,
  check (proyecto is not null or foto_path is not null)
);
create index if not exists proyectos_fabricante_creado on public.proyectos_fabricante (creado desc);

alter table public.proyectos_fabricante enable row level security;
revoke all on public.proyectos_fabricante from anon;
grant insert (id, proyecto, servicios, total_visto, notas, foto_path,
              nombre, telefono, correo, ciudad, consentimiento)
  on public.proyectos_fabricante to anon;
grant select, insert, update, delete on public.proyectos_fabricante to authenticated;

drop policy if exists solicitar on public.proyectos_fabricante;
create policy solicitar on public.proyectos_fabricante
  for insert to anon with check (true);
drop policy if exists miembros on public.proyectos_fabricante;
create policy miembros on public.proyectos_fabricante
  for all to authenticated
  using (public.es_miembro()) with check (public.es_miembro());

-- ── visitas ──────────────────────────────────────────────────────────────
-- la misma función de 20261228, que ahora también acepta esta página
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
  if p_pagina is null or p_pagina not in ('inicio', 'cuenta', 'ar', 'fabricantes') then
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

notify pgrst, 'reload schema';
