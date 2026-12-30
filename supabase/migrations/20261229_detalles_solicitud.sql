-- Opciones por tipo de proyecto en la solicitud del sitio.
--
-- Una cocina puede llevar isla o torre para horno; un closet, fondo o el muro
-- a la vista… Las opciones viven en sitio/detalles.ts; aquí se guarda lo que
-- el cliente eligió: {"forma": "l", "lleva": ["isla", "torre_horno"], …}.
--
-- Requiere 20261228_avances_y_visitas.sql. Es idempotente. Mientras no se
-- corra, el sitio manda las opciones dentro de la descripción: no se pierden.

alter table public.solicitudes_web add column if not exists detalles jsonb;

-- La llave pública puede escribir esta columna, así que se acota: un objeto y
-- no más grande que el formulario.
alter table public.solicitudes_web drop constraint if exists solicitudes_web_detalles;
alter table public.solicitudes_web add constraint solicitudes_web_detalles
  check (detalles is null or (jsonb_typeof(detalles) = 'object' and char_length(detalles::text) <= 1500));

grant insert (detalles) on public.solicitudes_web to anon;

-- Igual que en 20261228, más `detalles` en cada solicitud.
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
           'estado', s.estado, 'detalles', s.detalles,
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

-- que la API vea la columna nueva sin esperar
notify pgrst, 'reload schema';
