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

// ── 8. cuentas de cliente ───────────────────────────────────────────────
await db.exec(`
  create table public.clients (id uuid primary key default gen_random_uuid(), full_name text, email text);
  create table public.quotes (id bigint generated always as identity primary key, project_name text, client_name text,
    date text, delivery_time text, items jsonb, notes text, status text, total_amount numeric);
  create table public.projects (id uuid primary key default gen_random_uuid(), client_id uuid, name text, status text,
    phase text, progress int, budget numeric, live_cost numeric, downpayment numeric, start_date date, due_date date,
    project_overview text, quote_id bigint);
  alter table public.forge_models add column project_id uuid, add column status text default 'draft',
    add column created_at timestamptz default now();
  alter table public.clients enable row level security; alter table public.quotes enable row level security;
  alter table public.projects enable row level security;
  create policy miembros on public.clients for all to authenticated using (public.es_miembro()) with check (public.es_miembro());
  create policy miembros on public.quotes for all to authenticated using (public.es_miembro()) with check (public.es_miembro());
  create policy miembros on public.projects for all to authenticated using (public.es_miembro()) with check (public.es_miembro());
  insert into public.clients (id, full_name, email) values
    ('c0000000-0000-0000-0000-000000000001', 'Mariana Díaz', 'mariana@correo.mx'),
    ('c0000000-0000-0000-0000-000000000002', 'Otro Cliente', 'otro@correo.mx');
  insert into public.quotes (project_name, client_name, date, delivery_time, items, notes, status, total_amount) values
    ('Vestidor Díaz', 'Mariana Díaz', '2026-12-01', '25 días', '[{"description":"Closet","quantity":3.2,"unitPrice":2000}]', 'nota del PDF', 'Approved', 6400),
    ('Cocina ajena', 'Otro Cliente', '2026-12-02', '25 días', '[{"description":"Cocina","quantity":5,"unitPrice":2850}]', null, 'Approved', 14250);
  insert into public.projects (id, client_id, name, status, phase, progress, budget, live_cost, downpayment, start_date, due_date, project_overview, quote_id) values
    ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Vestidor Díaz', 'In Progress', 'Production', 60, 6400, 3100, 3200, '2026-12-05', '2027-01-10', 'interno', 1),
    ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'Cocina cancelada', 'Cancelled', 'Quote', 0, 1, 1, 0, '2026-11-01', null, null, null),
    ('d0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000002', 'Cocina ajena', 'In Progress', 'Design Review', 20, 14250, 9000, 7000, '2026-12-06', null, null, 2);
  insert into public.forge_models (id, name, glb_url, project_id, status) values
    ('f0000000-0000-0000-0000-000000000001', 'Vestidor', 'https://x/v.glb', 'd0000000-0000-0000-0000-000000000001', 'published'),
    ('f0000000-0000-0000-0000-000000000002', 'Borrador', 'https://x/b.glb', 'd0000000-0000-0000-0000-000000000001', 'draft');
  insert into auth.users values
    ('bbbbbbbb-0000-0000-0000-000000000001', 'Mariana@Correo.mx', now()),
    ('bbbbbbbb-0000-0000-0000-000000000002', 'otro@correo.mx', now()),
    ('bbbbbbbb-0000-0000-0000-000000000003', 'sinconfirmar@correo.mx', null);
`);
const cuentas = readFileSync('supabase/migrations/20261219_cuentas_cliente.sql', 'utf8');
await db.exec(cuentas);
await db.exec(cuentas); // idempotente
const MARIANA = { id: 'bbbbbbbb-0000-0000-0000-000000000001', email: 'mariana@correo.mx' };
const OTRO = { id: 'bbbbbbbb-0000-0000-0000-000000000002', email: 'otro@correo.mx' };
const SINCONF = { id: 'bbbbbbbb-0000-0000-0000-000000000003', email: 'sinconfirmar@correo.mx' };
const mia = async quien => (await como('authenticated', quien, 'select public.mi_cuenta() as c')).filas?.[0]?.c;

r = await como('anon', null, 'select public.mi_cuenta()');
ok(r.error, 'sin sesión no se puede ni llamar a mi_cuenta()');
ok((await mia(MARIANA))?.perfil === null, 'una cuenta recién confirmada aún no tiene perfil de cliente');
r = await como('authenticated', SINCONF, `select public.guardar_mi_cuenta('Sin Confirmar', '6560000000')`);
ok(/Confirma tu correo/.test(r.error || ''), 'con el correo sin confirmar no se crea la cuenta');
r = await como('authenticated', JULIO, `select public.guardar_mi_cuenta('Julio', '6560000000')`);
ok(/equipo/.test(r.error || ''), 'alguien del equipo no se convierte en cliente');
ok((await mia(JULIO))?.equipo === true, 'y el portal sabe que esa sesión es del equipo');
r = await como('authenticated', MARIANA, `select public.guardar_mi_cuenta('M', null)`);
ok(/nombre/.test(r.error || ''), 'no acepta un nombre de una letra');
r = await como('authenticated', MARIANA, `select public.guardar_mi_cuenta('  Mariana Díaz ', '656 123 4567') as c`);
let c = r.filas?.[0]?.c;
ok(c?.perfil?.nombre === 'Mariana Díaz' && c.perfil.correo === 'mariana@correo.mx' && c.perfil.vinculada === false,
   'Mariana crea su cuenta: el correo sale de Auth (en minúsculas), no de lo que mande el navegador');
ok(c?.solicitudes?.length === 0 && c.proyectos.length === 0, 'empieza sin solicitudes ni proyectos');
await como('authenticated', OTRO, `select public.guardar_mi_cuenta('Otro Cliente', null)`);

// el cliente NO toca tablas
r = await como('authenticated', MARIANA, 'select * from public.cuentas_cliente');
ok(r.filas?.length === 0, 'un cliente no puede leer la tabla de cuentas (ni la suya: va por mi_cuenta)');
r = await como('authenticated', MARIANA, `update public.cuentas_cliente set client_id = 'c0000000-0000-0000-0000-000000000002' returning id`);
ok(r.error || r.filas.length === 0, 'ni ligarse solo a un cliente del directorio');
for (const t of ['projects', 'quotes', 'clients', 'solicitudes_web', 'users']) {
  r = await como('authenticated', MARIANA, `select * from public.${t}`);
  ok(r.filas?.length === 0, `ni leer ${t}`);
}

r = await como('authenticated', MARIANA, 'select tipo from public.estimador_web order by tipo');
ok(r.filas?.map(f => f.tipo).join() === 'bano,cocina', 'de precios, ve los publicados y nada más (como cualquier visitante)');

// solicitudes: con sesión quedan a su nombre; las anónimas se reclaman
const S1 = '31111111-2222-4333-8444-555555555555', S2 = '32111111-2222-4333-8444-555555555555',
      S3 = '33111111-2222-4333-8444-555555555555';
r = await como('authenticated', MARIANA, ...insertar(S1, { estado: 'cotizada', notas_internas: 'x', creada: '2020-01-01' }));
ok(!r.error, 'un cliente con sesión manda una solicitud' + (r.error ? ': ' + r.error : ''));
r = await como('service_role', null, 'select cuenta_id, estado, notas_internas, creada, estimado_desde::float d from public.solicitudes_web where id = $1', [S1]);
ok(r.filas?.[0]?.cuenta_id === MARIANA.id, 'y queda ligada a su cuenta');
ok(r.filas?.[0]?.estado === 'nueva' && r.filas[0].notas_internas === null && new Date(r.filas[0].creada).getFullYear() >= 2026,
   'aunque intente mandar estado, notas o fecha, el servidor los sella');
ok(r.filas?.[0]?.d === 9120, 'y lleva su estimado como cualquier otra');
r = await como('authenticated', MARIANA, ...insertar(S2, { cuenta_id: OTRO.id }));
r = await como('service_role', null, 'select cuenta_id from public.solicitudes_web where id = $1', [S2]);
ok(r.filas?.[0]?.cuenta_id === MARIANA.id, 'no puede colgarle una solicitud a la cuenta de otro');
await como('anon', null, ...insertar(S3, { tipo: 'bano' }));
r = await como('service_role', null, 'select cuenta_id from public.solicitudes_web where id = $1', [S3]);
ok(r.filas?.[0]?.cuenta_id === null, 'una solicitud sin sesión entra sin dueño');
r = await como('authenticated', OTRO, `select public.reclamar_solicitudes(array['${S1}']::uuid[]) as n`);
ok(r.filas?.[0]?.n === 0, 'otro cliente no puede quedarse con una solicitud que ya tiene dueño');
r = await como('authenticated', MARIANA, `select public.reclamar_solicitudes(array['${S3}', '${ID}']::uuid[]) as n`);
ok(r.filas?.[0]?.n === 2, 'Mariana reclama las que mandó antes de registrarse (conoce su id completo)');
r = await como('authenticated', SINCONF, `select public.reclamar_solicitudes(array['${E1}']::uuid[]) as n`);
ok(r.filas?.[0]?.n === 0, 'sin cuenta de cliente no se reclama nada');
c = await mia(MARIANA);
ok(c.solicitudes.length === 4 && c.solicitudes.every(x => !('notas_internas' in x) && !('telefono' in x)),
   've sus 4 solicitudes, sin notas internas');
ok(c.solicitudes.find(x => x.id === ID)?.estado === 'contactada', 'con el estado que le puso el equipo');
ok((await mia(OTRO)).solicitudes.length === 0, 'y el otro cliente no ve ninguna de ellas');

// proyectos: sólo cuando el equipo liga la cuenta
ok(c.proyectos.length === 0, 'sin liga con el directorio no ve proyectos');
r = await como('authenticated', JULIO, 'select id, correo, nombre, client_id from public.cuentas_cliente order by nombre');
ok(r.filas?.length === 2 && r.filas[0].correo === 'mariana@correo.mx', 'el equipo ve las cuentas del sitio, con su correo');
r = await como('authenticated', JULIO, `update public.cuentas_cliente set client_id = 'c0000000-0000-0000-0000-000000000001' where id = $1 returning id`, [MARIANA.id]);
ok(r.filas?.length === 1, 'y liga la de Mariana con su cliente del directorio');
c = await mia(MARIANA);
ok(c.perfil.vinculada === true && c.proyectos.length === 1 && c.proyectos[0].nombre === 'Vestidor Díaz',
   'ahora ve SU proyecto (el cancelado no, el de otro cliente tampoco): ' + JSON.stringify(c.proyectos.map(p => p.nombre)));
const p1 = c.proyectos[0];
ok(p1.fase === 'Production' && p1.avance === 60 && p1.entrega === '2027-01-10', 'con fase, avance y fecha de entrega');
ok(p1.cotizacion?.partidas?.[0]?.description === 'Closet' && Number(p1.cotizacion.subtotal) === 6400, 'con las partidas de su cotización');
ok(p1.modelo_ar === 'f0000000-0000-0000-0000-000000000001', 'y el diseño PUBLICADO para verlo en 3D/AR (el borrador no)');
const texto = JSON.stringify(c);
ok(!/live_cost|3100|budget|downpayment|interno|nota del PDF|Cocina ajena|14250/.test(texto),
   'sin costo, presupuesto interno, notas ni nada del otro cliente');
ok((await mia(OTRO)).proyectos.length === 0, 'el otro cliente, sin ligar, sigue sin ver proyectos');

// una base sin projects.quote_id (no corrió 20260925) no rompe el portal
await db.exec('alter table public.projects drop column quote_id');
c = await mia(MARIANA);
ok(c.proyectos.length === 1 && c.proyectos[0].cotizacion === null, 'si la base no tiene quote_id, el portal funciona sin la cotización');

// ── 9. avances con fotos ────────────────────────────────────────────────
await db.exec('alter table public.projects add column quote_id bigint');
const avances = readFileSync('supabase/migrations/20261228_avances_y_visitas.sql', 'utf8');
await db.exec(avances);
await db.exec(avances); // idempotente
const P1 = 'd0000000-0000-0000-0000-000000000001', P3 = 'd0000000-0000-0000-0000-000000000003';
const F1 = `${P1}/a1.jpg`, F2 = `${P1}/oculta.jpg`, F3 = `${P3}/ajena.jpg`;
for (const f of [F1, F2, F3]) {
  r = await como('authenticated', JULIO, `insert into storage.objects (bucket_id, name) values ('avances', $1)`, [f]);
  if (r.error) ok(false, 'el equipo sube fotos: ' + r.error);
}
const avance = (p, t, f, v = true) => como('authenticated', JULIO,
  `insert into public.avances_proyecto (project_id, titulo, nota, fase, fotos, visible) values ($1, $2, 'nota', 'Production', $3, $4) returning id`, [p, t, [f], v]);
r = await avance(P1, 'Cortamos la madera', F1);
ok(r.filas?.length === 1, 'el equipo publica un avance con foto' + (r.error ? ': ' + r.error : ''));
await avance(P1, 'Todavía no enseñar', F2, false);
await avance(P3, 'De otro cliente', F3);
c = await mia(MARIANA);
const suyos = c.proyectos[0].avances;
ok(c.proyectos[0].id === P1 && suyos.length === 1 && suyos[0].titulo === 'Cortamos la madera' && suyos[0].fotos[0] === F1,
   'el cliente ve los avances visibles de SU proyecto y nada más: ' + JSON.stringify(suyos.map(a => a.titulo)));
r = await como('authenticated', MARIANA, `select name from storage.objects where bucket_id = 'avances'`);
ok(r.filas?.length === 1 && r.filas[0].name === F1, 'y sólo abre esas fotos (ni la oculta ni la ajena): ' + JSON.stringify(r.filas ?? r.error));
r = await como('authenticated', OTRO, `select name from storage.objects where bucket_id = 'avances'`);
ok(r.filas?.length === 0, 'un cliente sin ligar no abre ninguna');
r = await como('anon', null, `select name from storage.objects where bucket_id = 'avances'`);
ok(r.error || r.filas.length === 0, 'sin sesión tampoco');
r = await como('authenticated', MARIANA, `insert into storage.objects (bucket_id, name) values ('avances', '${P1}/x.jpg')`);
ok(r.error, 'un cliente no sube fotos a los avances');
r = await como('authenticated', MARIANA, `delete from storage.objects where bucket_id = 'avances' returning name`);
ok(r.error || r.filas.length === 0, 'ni las borra');
r = await como('authenticated', MARIANA, `insert into public.avances_proyecto (project_id, titulo) values ('${P1}', 'falso')`);
ok(r.error, 'ni publica avances');
r = await como('authenticated', MARIANA, 'select * from public.avances_proyecto');
ok(r.filas?.length === 0, 'ni lee la tabla: todo va por mi_cuenta()');
await como('authenticated', JULIO, `update public.projects set status = 'Cancelled' where id = $1`, [P1]);
r = await como('authenticated', MARIANA, `select name from storage.objects where bucket_id = 'avances'`);
ok(r.filas?.length === 0, 'si el proyecto se cancela, sus fotos dejan de abrirse');
await como('authenticated', JULIO, `update public.projects set status = 'In Progress' where id = $1`, [P1]);

// ── 9b. opciones por tipo de proyecto ───────────────────────────────────
const detalles = readFileSync('supabase/migrations/20261229_detalles_solicitud.sql', 'utf8');
await db.exec(detalles);
await db.exec(detalles); // idempotente
const D1 = '51111111-2222-4333-8444-555555555555', D2 = '52111111-2222-4333-8444-555555555555',
      D3 = '53111111-2222-4333-8444-555555555555';
await db.exec(`update public.projects set quote_id = 1 where id = '${P1}'`);
const PIDE = { forma: 'l', lleva: ['isla', 'torre_horno'], material: 'madera' };
r = await como('anon', null, ...insertar(D1, { detalles: JSON.stringify(PIDE) }));
ok(!r.error, 'el sitio guarda las opciones del proyecto' + (r.error ? ': ' + r.error : ''));
r = await como('anon', null, ...insertar(D3));
ok(!r.error, 'y una solicitud sin opciones sigue entrando');
r = await como('anon', null, ...insertar(D2, { detalles: JSON.stringify(['x']) }));
ok(r.error, 'las opciones tienen que ser un objeto');
r = await como('anon', null, ...insertar(D2, { detalles: JSON.stringify({ x: 'y'.repeat(1600) }) }));
ok(r.error, 'y no más grandes que el formulario');
r = await como('authenticated', MARIANA, ...insertar(D2, { detalles: JSON.stringify(PIDE) }));
c = await mia(MARIANA);
ok(!r.error && JSON.stringify(c.solicitudes.find(x => x.id === D2)?.detalles.lleva) === '["isla","torre_horno"]', 'el cliente ve en su cuenta lo que pidió');
ok(c.proyectos[0].avances?.length === 1 && c.proyectos[0].cotizacion && !c.solicitudes.some(x => x.id === D1), 'y mi_cuenta() conserva avances y cotización, sin enseñar lo de otros');
r = await como('authenticated', JULIO, 'select detalles, estimado_desde::float d from public.solicitudes_web where id = $1', [D1]);
ok(r.filas?.[0]?.detalles.material === 'madera' && r.filas[0].d === 9120, 'el equipo las ve; el estimado sigue siendo el básico');

// ── 10. visitas ─────────────────────────────────────────────────────────
const V1 = '41111111-2222-4333-8444-555555555555', V2 = '42111111-2222-4333-8444-555555555555';
const visita = (quien, v, pag, ori = null, disp = 'telefono') =>
  como(quien ? 'authenticated' : 'anon', quien, 'select public.registrar_visita($1, $2, $3, $4)', [v, pag, ori, disp]);
r = await visita(null, V1, 'inicio', 'instagram.com');
ok(!r.error, 'el sitio registra una visita sin sesión' + (r.error ? ': ' + r.error : ''));
await visita(null, V1, 'inicio');                 // recargó
await visita(null, V1, 'ar');                     // otra página, misma visita
await visita(null, V2, 'inicio', 'google.com', 'cualquier cosa');
await visita(null, V2, 'pagina inventada');
await visita(JULIO, '43111111-2222-4333-8444-555555555555', 'inicio');
r = await como('authenticated', JULIO, 'select public.resumen_visitas(7) as v');
let v = r.filas?.[0]?.v;
ok(v?.hoy.visitas === 2 && v.hoy.personas === 2 && v.periodo.paginas === 3,
   'dos personas, dos visitas, tres páginas: recargar no suma y el equipo no cuenta: ' + JSON.stringify(v?.periodo ?? r.error));
ok(v.por_dia.length === 7 && v.por_dia[6].visitas === 2 && v.por_dia[0].visitas === 0, 'con los 7 días, incluidos los de cero');
ok(v.origenes.map(o => o.nombre).sort().join() === 'google.com,instagram.com', 'y de dónde llegaron');
ok(v.dispositivos.find(d => d.nombre === 'computadora')?.vistas === 1, 'un dispositivo inventado cuenta como computadora');
await db.exec(`update public.visitas_web set creada = creada - interval '40 minutes'`);
await visita(null, V1, 'inicio');
v = (await como('authenticated', JULIO, 'select public.resumen_visitas(7) as v')).filas[0].v;
ok(v.hoy.visitas === 3 && v.hoy.personas === 2, 'si vuelve más tarde es otra visita de la misma persona');
await db.query(`select set_config('request.headers', '{"user-agent":"Googlebot/2.1"}', false)`);
await visita(null, '44111111-2222-4333-8444-555555555555', 'inicio');
await db.query(`select set_config('request.headers', '', false)`);
v = (await como('authenticated', JULIO, 'select public.resumen_visitas(7) as v')).filas[0].v;
ok(v.hoy.personas === 2, 'un robot no cuenta');
r = await como('anon', null, 'select public.resumen_visitas(7)');
ok(r.error, 'sin sesión no se ven los números');
r = await como('authenticated', MARIANA, 'select public.resumen_visitas(7)');
ok(r.error, 'un cliente tampoco');
r = await como('anon', null, `insert into public.visitas_web (dia, visitante, pagina, dispositivo, nueva) values (now(), '${V1}', 'inicio', 'x', true)`);
ok(r.error, 'y nadie escribe directo en la tabla');

// ── 11. servicio a fabricantes ──────────────────────────────────────────
await db.exec('create table if not exists public.ajustes (clave text primary key, valor jsonb not null, descripcion text, actualizado_el timestamptz default now())');
const fabrica = readFileSync('supabase/migrations/20261230_servicio_fabricantes.sql', 'utf8');
await db.exec(fabrica);
await db.exec(fabrica); // idempotente
r = await como('anon', null, 'select * from public.tarifa_fabricantes');
ok(!r.error && r.filas.length === 0, 'la tarifa nace sin publicar');
await como('authenticated', JULIO, 'update public.tarifa_fabricantes set activo = true');
r = await como('anon', null, 'select clave, precio from public.tarifa_fabricantes');
ok(r.filas?.length === 10, 'publicada, el sitio lee los 10 precios');
await como('anon', null, 'update public.tarifa_fabricantes set precio = 0');
await como('authenticated', MARIANA, 'update public.tarifa_fabricantes set precio = 0');
r = await como('authenticated', JULIO, 'select min(precio)::float p from public.tarifa_fabricantes');
ok(r.filas?.[0].p === 0.8, 'pero ni un visitante ni un cliente la cambian');
const PF = '61111111-2222-4333-8444-555555555555', PF2 = '62111111-2222-4333-8444-555555555555';
const mandar = (id, extra = {}) => {
  const f = { id, proyecto: '{"muros":[]}', servicios: '{"corte":true}', nombre: 'Taller', telefono: '6561234567', consentimiento: new Date().toISOString(), ...extra };
  const k = Object.keys(f);
  return como('anon', null, `insert into public.proyectos_fabricante (${k}) values (${k.map((_, i) => '$' + (i + 1))})`, Object.values(f));
};
r = await mandar(PF);
ok(!r.error, 'un carpintero manda su proyecto' + (r.error ? ': ' + r.error : ''));
ok((await mandar(PF2, { proyecto: null })).error, 'sin proyecto ni croquis no entra');
ok((await mandar(PF2, { proyecto: null, foto_path: `${PF}/referencia.jpg` })).error, 'ni apuntando al croquis de otro');
ok(!(await mandar(PF2, { proyecto: null, foto_path: `${PF2}/referencia.jpg` })).error, 'sólo con su croquis sí');
ok((await mandar('63111111-2222-4333-8444-555555555555', { estado: 'cotizada' })).error, 'y no escribe lo que es del equipo');
ok((await mandar('63111111-2222-4333-8444-555555555555', { proyecto: JSON.stringify({ x: 'a'.repeat(31000) }) })).error, 'ni manda algo enorme');
ok((await como('anon', null, 'select * from public.proyectos_fabricante')).error, 'nadie los lee sin sesión');
r = await como('authenticated', MARIANA, 'select * from public.proyectos_fabricante');
ok(r.error || r.filas.length === 0, 'un cliente tampoco');
r = await como('authenticated', JULIO, 'select * from public.proyectos_fabricante');
ok(r.filas?.length === 2, 'el equipo ve los dos');
await visita(null, '45111111-2222-4333-8444-555555555555', 'fabricantes');
r = await db.query(`select count(*)::int n from public.visitas_web where pagina = 'fabricantes'`);
ok(r.rows[0].n === 1, 'y la página nueva se cuenta en visitas');

if (fallas.length) { console.error(`\n✗ ${fallas.length} fallas`); process.exit(1); }
console.log('\n✓ el sitio sólo puede dejar una solicitud nueva con su foto y leer los precios publicados;\n  un cliente con cuenta ve lo suyo y nada más; leer, atender, ligar y anunciar es del equipo.');
