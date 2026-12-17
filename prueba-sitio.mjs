/**
 * Prueba de la migración de solicitudes del sitio contra un Postgres real
 * (PGlite): qué puede y qué NO puede hacer la llave pública.
 *
 *   node prueba-sitio.mjs
 */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const fallas = [];
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fallas.push(m); };

// ── lo que Supabase ya trae ─────────────────────────────────────────────
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.email() returns text language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.email', true), '') $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets, name text, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  grant all on all tables in schema storage to anon, authenticated, service_role;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create table public.users (id uuid primary key default gen_random_uuid(), email text,
    password text, full_name text, role text, avatar_url text, created_at timestamptz default now());
  insert into public.users (email, full_name, role) values ('julio@mono.mx', 'Julio', 'Super User');
  create table public.forge_models (id uuid primary key, name text, glb_url text, usdz_url text);
  create table public.services (id uuid primary key default gen_random_uuid(), name text,
    base_price numeric, units text, active boolean default true);
  insert into public.services (name, base_price, units, active) values
    ('Cocina', 2850, 'Mt Lineal', true), ('Closet', 2000, 'Mt Lineal', true),
    ('Muebles de Baño', 3490, 'pz', true), ('Cocina', 100, 'Mt Lineal', false),
    ('Cubierta de Cocina', 3500, 'Mt Lineal', true);
  insert into auth.users values
    ('aaaaaaaa-0000-0000-0000-000000000001', 'julio@mono.mx', now()),
    ('aaaaaaaa-0000-0000-0000-000000000009', 'extrano@x.com', now());
`);

async function como(rol, sesion, sql, params) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false),
                         set_config('request.jwt.claim.email', $2, false)`,
                 [sesion?.id ?? '', sesion?.email ?? '']);
  await db.exec(`set role ${rol}`);
  try { return { filas: (await db.query(sql, params)).rows }; }
  catch (e) { return { error: e.message }; }
  finally { await db.exec('reset role'); }
}
const JULIO = { id: 'aaaaaaaa-0000-0000-0000-000000000001', email: 'julio@mono.mx' };
const EXTRANO = { id: 'aaaaaaaa-0000-0000-0000-000000000009', email: 'extrano@x.com' };

await db.exec(readFileSync('supabase/migrations/20260929_auth_perfiles.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/20260929_rls_miembros.sql', 'utf8'));
const migracion = readFileSync('supabase/migrations/20261217_solicitudes_web.sql', 'utf8');
await db.exec(migracion);
await db.exec(migracion); // idempotente: correrla dos veces no truena
await como('authenticated', JULIO, 'select * from public.vincular_perfil()');

const ID = '11111111-2222-4333-8444-555555555555';
const OTRA = '99999999-2222-4333-8444-555555555555';
const insertar = (id, extra = {}) => {
  const f = { id, tipo: 'cocina', largo_m: 3.2, alto_m: 2.45, sin_medidas: false, nombre: 'Mariana Díaz',
              telefono: '656 123 4567', consentimiento: new Date().toISOString(), ...extra };
  const cols = Object.keys(f);
  return [`insert into public.solicitudes_web (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
          Object.values(f)];
};

// 1. el sitio (anónimo) puede mandar una solicitud, con su foto
let r = await como('anon', null, ...insertar(ID, { foto_path: `${ID}/referencia.png`, etapa: 'remodelacion', inversion: '100_250' }));
ok(!r.error, 'el sitio guarda una solicitud sin sesión' + (r.error ? ': ' + r.error : ''));
r = await como('anon', null, `insert into storage.objects (bucket_id, name) values ('solicitudes', $1)`, [`${ID}/referencia.png`]);
ok(!r.error, 'y sube su foto a <id>/referencia.png' + (r.error ? ': ' + r.error : ''));

// 2. pero no puede leer, cambiar ni borrar nada
r = await como('anon', null, 'select * from public.solicitudes_web');
ok(r.error || r.filas.length === 0, 'el sitio NO puede leer las solicitudes (ni la suya)');
r = await como('anon', null, `update public.solicitudes_web set nombre = 'x'`);
ok(r.error, 'ni cambiarlas');
r = await como('anon', null, 'delete from public.solicitudes_web');
ok(r.error, 'ni borrarlas');
r = await como('anon', null, 'select * from storage.objects');
ok(r.filas?.length === 0, 'ni ver o listar las fotos');
r = await como('anon', null, `delete from storage.objects where bucket_id = 'solicitudes' returning id`);
ok(r.error || r.filas.length === 0, 'ni borrar las fotos');

// 3. ni meter lo que es del equipo, ni basura
r = await como('anon', null, ...insertar(OTRA, { estado: 'cotizada' }));
ok(r.error, 'no puede fijar el estado');
r = await como('anon', null, ...insertar(OTRA, { notas_internas: 'hola' }));
ok(r.error, 'ni las notas internas');
r = await como('anon', null, ...insertar(OTRA, { creada: '2020-01-01' }));
ok(r.error, 'ni la fecha de creación');
r = await como('anon', null, ...insertar(OTRA, { foto_path: `${ID}/referencia.png` }));
ok(r.error, 'ni apuntar a la foto de OTRA solicitud');
r = await como('anon', null, ...insertar(OTRA, { tipo: 'nave espacial' }));
ok(r.error, 'ni inventar un tipo de espacio');
r = await como('anon', null, ...insertar(OTRA, { largo_m: 320 }));
ok(r.error, 'ni 320 metros de cocina');
r = await como('anon', null, ...insertar(OTRA, { telefono: '656' }));
ok(r.error, 'ni un teléfono de 3 dígitos');
r = await como('anon', null, ...insertar(OTRA, { descripcion: 'x'.repeat(1501) }));
ok(r.error, 'ni un texto más largo que el formulario');
r = await como('anon', null, ...insertar(OTRA, { consentimiento: null }));
ok(r.error, 'ni una solicitud sin aceptar el aviso de privacidad');
r = await como('anon', null, `insert into storage.objects (bucket_id, name) values ('solicitudes', 'virus.exe')`);
ok(r.error, 'ni subir un archivo con otro nombre al bucket');
r = await como('anon', null, `insert into storage.objects (bucket_id, name) values ('forge-interno', $1)`, [`${OTRA}/referencia.png`]);
ok(r.error, 'ni usar este permiso para escribir en otro bucket');

// 4. el anónimo sigue sin ver el resto de la base
r = await como('anon', null, 'select * from public.users');
ok(r.filas?.length === 0, 'y el resto de la base sigue cerrado para el sitio');

// 5. una cuenta sin perfil tampoco las ve
r = await como('authenticated', EXTRANO, 'select * from public.solicitudes_web');
ok(r.filas?.length === 0, 'una cuenta que no es del equipo no ve las solicitudes');

// 6. el equipo las ve y las atiende
r = await como('authenticated', JULIO, 'select * from public.solicitudes_web');
const s = r.filas?.[0];
ok(r.filas?.length === 1 && s.nombre === 'Mariana Díaz' && s.estado === 'nueva' && Number(s.largo_m) === 3.2,
   'el equipo ve la solicitud, que entró como "nueva"');
ok(s && Math.abs(Date.now() - new Date(s.creada).getTime()) < 60_000, 'con la fecha que puso el servidor');
r = await como('authenticated', JULIO,
  `update public.solicitudes_web set estado = 'contactada', notas_internas = 'le marqué' where id = $1 returning estado`, [ID]);
ok(r.filas?.[0]?.estado === 'contactada', 'y la marca como contactada, con su nota');
r = await como('authenticated', JULIO, `select name from storage.objects where bucket_id = 'solicitudes'`);
ok(r.filas?.length === 1, 'el equipo sí puede abrir la foto');
r = await como('service_role', null, `select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'solicitudes'`);
ok(r.filas?.[0]?.public === false && Number(r.filas[0].file_size_limit) === 8388608 && r.filas[0].allowed_mime_types.length === 3,
   'el bucket es privado, de 8 MB y sólo imágenes');

// ── 7. cotización estimada ──────────────────────────────────────────────
const estimador = readFileSync('supabase/migrations/20261218_estimador_web.sql', 'utf8');
await db.exec(estimador);
await db.exec(estimador); // idempotente
r = await como('service_role', null, 'select tipo, unidad, precio_desde::float, precio_hasta, activo from public.estimador_web order by tipo');
ok(JSON.stringify(r.filas) === JSON.stringify([
     { tipo: 'bano', unidad: 'pieza', precio_desde: 3490, precio_hasta: null, activo: false },
     { tipo: 'closet', unidad: 'ml', precio_desde: 2000, precio_hasta: null, activo: false },
     { tipo: 'cocina', unidad: 'ml', precio_desde: 2850, precio_hasta: null, activo: false }]),
   'propone cocina 2850/ml, closet 2000/ml y baño 3490/pieza desde tus servicios activos: ' + JSON.stringify(r.filas?.map(f => f.tipo + ' ' + f.precio_desde)));
ok(r.filas?.every(f => f.activo === false), 'y NADA queda publicado hasta que lo actives');
r = await como('anon', null, 'select * from public.estimador_web');
ok(r.filas?.length === 0, 'sin activar, el sitio no ve ningún precio');

const E1 = '21111111-2222-4333-8444-555555555555', E2 = '22111111-2222-4333-8444-555555555555',
      E3 = '23111111-2222-4333-8444-555555555555', E4 = '24111111-2222-4333-8444-555555555555',
      E5 = '25111111-2222-4333-8444-555555555555', E6 = '26111111-2222-4333-8444-555555555555';
await como('anon', null, ...insertar(E1));
r = await como('service_role', null, 'select estimado_desde from public.solicitudes_web where id = $1', [E1]);
ok(r.filas?.[0]?.estimado_desde === null, 'una solicitud sin precios publicados entra sin estimado');

// Julio revisa y publica; una cuenta ajena no puede
r = await como('authenticated', EXTRANO, `update public.estimador_web set activo = true returning tipo`);
ok(r.error || r.filas.length === 0, 'una cuenta que no es del equipo no puede publicar precios');
r = await como('authenticated', JULIO, `update public.estimador_web set activo = true where tipo in ('cocina', 'bano') returning tipo`);
ok(r.filas?.length === 2, 'el equipo publica cocina y baño');
r = await como('anon', null, 'select tipo from public.estimador_web order by tipo');
ok(r.filas?.map(f => f.tipo).join() === 'bano,cocina', 'el sitio ve sólo lo publicado (closet sigue oculto)');
r = await como('anon', null, `update public.estimador_web set precio_desde = 1 returning tipo`);
ok(r.error || r.filas.length === 0, 'el sitio no puede cambiar un precio');
r = await como('anon', null, `insert into public.estimador_web (tipo, unidad, precio_desde, activo) values ('mueble', 'pieza', 1, true)`);
ok(r.error, 'ni publicar uno propio');
r = await como('authenticated', JULIO, `update public.estimador_web set precio_hasta = 100 where tipo = 'cocina'`);
ok(r.error, 'un "hasta" menor que el "desde" no se puede guardar');

// el estimado lo calcula la base
await como('anon', null, ...insertar(E2));                       // cocina 3.2 m
r = await como('service_role', null, 'select estimado_desde::float d, estimado_hasta h from public.solicitudes_web where id = $1', [E2]);
ok(r.filas?.[0]?.d === 9120 && r.filas[0].h === null, `cocina de 3.2 m → desde $9,120 (3.2 × 2850): ${JSON.stringify(r.filas?.[0])}`);
await como('authenticated', JULIO, `update public.estimador_web set precio_hasta = 4500 where tipo = 'cocina'`);
await como('anon', null, ...insertar(E3));
r = await como('service_role', null, 'select estimado_desde::float d, estimado_hasta::float h from public.solicitudes_web where id = $1', [E3]);
ok(r.filas?.[0]?.d === 9120 && r.filas[0].h === 14400, `con rango → entre $9,120 y $14,400: ${JSON.stringify(r.filas?.[0])}`);
await como('anon', null, ...insertar(E4, { tipo: 'bano', largo_m: 1.8 }));
r = await como('service_role', null, 'select estimado_desde::float d from public.solicitudes_web where id = $1', [E4]);
ok(r.filas?.[0]?.d === 3490, 'un baño va por pieza: $3,490 sin multiplicar por el largo');
await como('anon', null, ...insertar(E5, { largo_m: null, sin_medidas: true }));
r = await como('service_role', null, 'select estimado_desde d from public.solicitudes_web where id = $1', [E5]);
ok(r.filas?.[0]?.d === null, 'una cocina sin medidas no lleva total (el cliente sólo vio el precio por metro)');
await como('anon', null, ...insertar(E6, { tipo: 'closet' }));
r = await como('service_role', null, 'select estimado_desde d from public.solicitudes_web where id = $1', [E6]);
ok(r.filas?.[0]?.d === null, 'closet, sin publicar, no lleva estimado');
r = await como('anon', null, ...insertar(OTRA, { estimado_desde: 1 }));
ok(r.error, 'y el navegador no puede mandar su propio "estimado"');
r = await como('authenticated', JULIO, `update public.solicitudes_web set estado = 'cotizada' where id = $1 returning estimado_desde::float d`, [E2]);
ok(r.filas?.[0]?.d === 9120, 'atender la solicitud no recalcula lo que vio el cliente');

if (fallas.length) { console.error(`\n✗ ${fallas.length} fallas`); process.exit(1); }
console.log('\n✓ el sitio sólo puede dejar una solicitud nueva con su foto y leer los precios publicados;\n  leer, atender y decidir qué se anuncia es del equipo.');
