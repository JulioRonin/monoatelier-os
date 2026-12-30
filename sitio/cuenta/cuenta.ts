/**
 * Mi cuenta — el área de clientes del sitio.
 *
 * Registro e inicio de sesión con Supabase Auth, y un panel con lo que el
 * cliente puede ver: sus solicitudes y, cuando el equipo liga su cuenta con
 * su ficha del directorio, sus proyectos con los avances y fotos que se
 * publican desde la plataforma, la cotización y el diseño en 3D.
 *
 * El navegador no lee ninguna tabla: todo llega de la función mi_cuenta(),
 * que sólo entrega lo de quien tiene la sesión. Lo que el cliente escribe se
 * pinta siempre como TEXTO (textContent), nunca como HTML.
 */
import '@fontsource-variable/jost/wght.css';
import { sb } from './cliente';
import { pendientes, olvidarPendientes } from '../sesion';
import { iniciarSolicitud } from '../solicitud';
import { listaDetalles, type Detalles } from '../detalles';
import { contarVisita } from '../visitas';

// ── tipos de lo que entrega mi_cuenta() ──────────────────────────────────
interface SolicitudMia {
    id: string; creada: string; tipo: string;
    largo_m: number | null; alto_m: number | null; sin_medidas: boolean;
    estado: 'nueva' | 'contactada' | 'cotizada' | 'descartada';
    estimado_desde: number | null; estimado_hasta: number | null;
    detalles?: Detalles | null;           // desde la migración 20261229
}
interface Partida { description?: string; quantity?: number; unitPrice?: number }
interface Avance { id: string; fecha: string; titulo: string; nota: string | null; fase: string | null; fotos: string[] }
interface ProyectoMio {
    id?: string; avances?: Avance[];      // desde la migración 20261228
    nombre: string; estado: string | null; fase: string | null; avance: number | null;
    inicio: string | null; entrega: string | null;
    cotizacion: { fecha: string | null; entrega: string | null; partidas: Partida[] | string | null; subtotal: number | null } | null;
    modelo_ar: string | null;
}
interface MiCuenta {
    equipo?: true;
    perfil?: { nombre: string; correo: string; telefono: string | null; vinculada: boolean; creada: string } | null;
    solicitudes?: SolicitudMia[];
    proyectos?: ProyectoMio[];
}

// ── textos ───────────────────────────────────────────────────────────────
const TIPO: Record<string, string> = {
    cocina: 'Cocina', closet: 'Closet o vestidor', bano: 'Baño',
    mueble: 'Mueble a medida', interiorismo: 'Interiorismo completo',
};
/** El estado interno, dicho como le sirve al cliente. */
const ESTADO: Record<SolicitudMia['estado'], { nombre: string; nota: string }> = {
    nueva: { nombre: 'Recibida', nota: 'Un diseñador del estudio la está revisando.' },
    contactada: { nombre: 'En conversación', nota: 'Ya te escribimos para afinar detalles.' },
    cotizada: { nombre: 'Cotizada', nota: 'Tu cotización está lista. Si no la tienes, escríbenos.' },
    descartada: { nombre: 'Cerrada', nota: 'Esta solicitud ya no está activa.' },
};
const FASES: { clave: string; nombre: string }[] = [
    { clave: 'Quote', nombre: 'Cotización' },
    { clave: 'Design Review', nombre: 'Revisión de diseño' },
    { clave: 'Design Approval', nombre: 'Aprobación' },
    { clave: 'Material Request', nombre: 'Materiales' },
    { clave: 'Production', nombre: 'Producción' },
    { clave: 'Installation', nombre: 'Instalación' },
    { clave: 'Delivery', nombre: 'Entrega' },
];

const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-MX');
const folioDe = (id: string) => 'MA-' + id.replace(/-/g, '').slice(0, 6).toUpperCase();
const fecha = (iso: string | null) => {
    if (!iso) return null;
    // una fecha sin hora (2027-01-10) es un día del calendario, no un instante en UTC
    const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + 'T12:00:00') : new Date(iso);
    return isNaN(d.getTime()) ? null : d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
};

/** Los errores de Supabase Auth, dichos en español y con qué hacer. */
export function errorDeAuth(e: { message?: string; code?: string; status?: number } | null | undefined): string {
    const m = (e?.message ?? '').toLowerCase(), c = e?.code ?? '';
    if (c === 'invalid_credentials' || m.includes('invalid login')) return 'Correo o contraseña incorrectos.';
    if (c === 'email_not_confirmed' || m.includes('not confirmed')) return 'Falta confirmar tu correo: abre el enlace que te mandamos al registrarte.';
    if (c === 'user_already_exists' || m.includes('already registered')) return 'Ese correo ya tiene cuenta. Entra con tu contraseña o recupérala.';
    if (c === 'email_address_not_authorized' || m.includes('not authorized')) return 'Todavía no podemos mandar correos a esa dirección. Escríbenos por WhatsApp y te abrimos la cuenta.';
    if (c === 'weak_password' || m.includes('password should')) return 'Esa contraseña es muy débil: usa 8 caracteres o más.';
    if (c === 'over_email_send_rate_limit' || m.includes('rate limit') || e?.status === 429) return 'Se pidieron demasiados correos seguidos. Espera unos minutos e inténtalo de nuevo.';
    if (c === 'signup_disabled' || m.includes('signups not allowed')) return 'El registro está cerrado por ahora. Escríbenos por WhatsApp.';
    if (c === 'same_password') return 'Esa ya era tu contraseña: elige una distinta.';
    if (m.includes('failed to fetch') || m.includes('network')) return 'No hay conexión con el servidor. Revisa tu internet e inténtalo otra vez.';
    return e?.message ? `No se pudo: ${e.message}` : 'No se pudo completar. Inténtalo otra vez.';
}

// ── piezas de DOM ────────────────────────────────────────────────────────
const $ = <T extends HTMLElement>(sel: string, raiz: ParentNode = document) => raiz.querySelector<T>(sel)!;
const el = <K extends keyof HTMLElementTagNameMap>(
    etiqueta: K, clase?: string, texto?: string | null,
): HTMLElementTagNameMap[K] => {
    const e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
};

function mostrar(vista: string) {
    document.querySelectorAll<HTMLElement>('[data-vista]').forEach(v => { v.hidden = v.dataset.vista !== vista; });
    const activa = $(`[data-vista="${vista}"]`);
    if (activa.tabIndex === -1) activa.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
}

function error(clave: string, mensaje: string | null) {
    const e = $(`[data-error="${clave}"]`);
    e.textContent = mensaje ?? '';
    e.hidden = !mensaje;
}

/** Deshabilita el botón de enviar mientras `tarea` corre, y lo regresa pase lo que pase. */
async function ocupado(form: HTMLFormElement, tarea: () => Promise<void>) {
    const b = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
    if (b.disabled) return;
    b.disabled = true;
    try { await tarea(); } finally { b.disabled = false; }
}

const valor = (form: HTMLFormElement, n: string) => (new FormData(form).get(n) ?? '').toString().trim();
const AQUI = location.origin + location.pathname;

// ── panel ────────────────────────────────────────────────────────────────
function pintarSolicitudes(lista: SolicitudMia[]) {
    const caja = $('[data-solicitudes]');
    caja.replaceChildren();
    if (!lista.length) {
        const vacio = el('div', 'panel__vacio');
        vacio.append(el('p', '', 'Aún no tienes solicitudes. Cuéntanos tu proyecto y aquí verás en qué va.'));
        const a = el('a', 'enlace', 'Cotizar un proyecto');
        a.href = '#cotizar';
        vacio.append(a);
        caja.append(vacio);
        return;
    }
    const ul = el('ul', 'filas');
    for (const s of lista) {
        const li = el('li', 'fila');
        li.dataset.solicitud = s.id;
        const cabeza = el('div', 'fila__cabeza');
        cabeza.append(el('p', 'mono', `${folioDe(s.id)}, ${fecha(s.creada) ?? ''}`));
        cabeza.append(el('h3', '', TIPO[s.tipo] ?? s.tipo));
        const medidas = s.sin_medidas ? 'Medidas por confirmar'
            : [s.largo_m && `${s.largo_m} m de largo`, s.alto_m && `${s.alto_m} m de alto`].filter(Boolean).join(', ');
        if (medidas) cabeza.append(el('p', 'fila__dato', medidas));
        const opciones = listaDetalles(s.tipo, s.detalles).map(([n, v]) => `${n}: ${v.toLowerCase().replace(/\bmdf\b/, 'MDF')}`);
        if (opciones.length) cabeza.append(el('p', 'fila__dato', opciones.join('. ') + '.'));
        li.append(cabeza);

        const dinero = el('div', 'fila__dinero');
        if (s.estimado_desde !== null) {
            dinero.append(el('p', 'mono', 'Precio básico en MDF'));
            dinero.append(el('p', 'fila__cifra', s.estimado_hasta
                ? `Entre ${pesos(s.estimado_desde)} y ${pesos(s.estimado_hasta)} MXN + IVA`
                : `Desde ${pesos(s.estimado_desde)} MXN + IVA`));
        }
        li.append(dinero);

        const estado = ESTADO[s.estado] ?? ESTADO.nueva;
        const e = el('div', 'fila__estado');
        const chapa = el('span', 'estado', estado.nombre);
        chapa.dataset.estado = s.estado;
        e.append(chapa, el('p', 'fila__dato', estado.nota));
        li.append(e);
        ul.append(li);
    }
    caja.append(ul);
}

/** Las partidas llegan como arreglo (jsonb) o como texto JSON, según la base. */
function partidasDe(c: NonNullable<ProyectoMio['cotizacion']>): Partida[] {
    let p = c.partidas;
    if (typeof p === 'string') { try { p = JSON.parse(p); } catch { p = null; } }
    return Array.isArray(p) ? p : [];
}

// ── avances con fotos ────────────────────────────────────────────────────
/** Las fotos viven en un bucket privado: se piden con ligas que caducan en una hora. */
async function firmarFotos(rutas: string[]): Promise<Map<string, string>> {
    if (!sb || !rutas.length) return new Map();
    const { data, error: e } = await sb.storage.from('avances').createSignedUrls(rutas, 3600);
    if (e) { console.warn('No se pudieron abrir las fotos:', e.message); return new Map(); }
    return new Map((data ?? []).filter(d => d.path && d.signedUrl).map(d => [d.path!, d.signedUrl]));
}

const galeria: { fotos: { src: string; texto: string }[]; i: number } = { fotos: [], i: 0 };
function verFoto(i: number) {
    const d = $<HTMLDialogElement>('[data-galeria]'), n = galeria.fotos.length;
    galeria.i = (i + n) % n;
    const f = galeria.fotos[galeria.i], img = $<HTMLImageElement>('[data-galeria-foto]', d);
    img.src = f.src;
    img.alt = f.texto;
    $('[data-galeria-texto]', d).textContent = n > 1 ? `${f.texto} (${galeria.i + 1} de ${n})` : f.texto;
    d.querySelectorAll<HTMLElement>('[data-galeria-paso]').forEach(b => { b.hidden = n < 2; });
    if (!d.open) d.showModal();
}

function pintarAvances(avances: Avance[]): HTMLElement {
    const sec = el('section', 'avances');
    sec.append(el('h4', '', 'Avances'));
    if (!avances.length) {
        sec.append(el('p', 'fila__dato', 'Aquí van a aparecer las fotos y notas del taller conforme avance tu proyecto.'));
        return sec;
    }
    const ol = el('ol', 'avances__lista');
    const cajas = new Map<string, HTMLElement>();
    avances.forEach((a, n) => {
        const li = el('li', 'avance');
        li.dataset.avance = a.id;
        const fase = FASES.find(f => f.clave === a.fase)?.nombre;
        li.append(el('p', 'avance__fecha', [fecha(a.fecha), fase].filter(Boolean).join(', ')));
        const cuerpo = el('div', 'avance__cuerpo');
        cuerpo.append(el('h5', '', a.titulo));
        if (a.nota) cuerpo.append(el('p', 'avance__nota', a.nota));
        if (a.fotos.length) {
            const g = el('div', 'avance__fotos');
            g.classList.toggle('avance__fotos--una', a.fotos.length === 1);
            a.fotos.forEach((ruta, i) => {
                const b = el('button');
                b.type = 'button';
                b.disabled = true;
                b.setAttribute('aria-label', `Ampliar foto ${i + 1} de ${a.fotos.length}: ${a.titulo}`);
                cajas.set(ruta, b);
                g.append(b);
            });
            cuerpo.append(g);
        }
        li.append(cuerpo);
        if (n > 2) li.hidden = true;
        ol.append(li);
    });
    sec.append(ol);
    if (avances.length > 3) {
        const mas = el('button', 'enlace', avances.length === 4 ? 'Ver el avance anterior' : `Ver los ${avances.length - 3} avances anteriores`);
        mas.type = 'button';
        mas.addEventListener('click', () => { ol.querySelectorAll('li').forEach(li => { li.hidden = false; }); mas.remove(); });
        sec.append(mas);
    }
    firmarFotos([...cajas.keys()]).then(ligas => avances.forEach(a => {
        const fotos = a.fotos.filter(f => ligas.has(f)).map(f => ({ ruta: f, src: ligas.get(f)!, texto: a.titulo }));
        fotos.forEach((f, i) => {
            const b = cajas.get(f.ruta) as HTMLButtonElement, img = el('img');
            img.src = f.src;
            img.alt = '';
            img.loading = 'lazy';
            b.append(img);
            b.disabled = false;
            b.addEventListener('click', () => { galeria.fotos = fotos; verFoto(i); });
        });
        // una foto que ya no existe no deja un hueco gris
        a.fotos.filter(f => !ligas.has(f)).forEach(f => cajas.get(f)?.remove());
    }));
    return sec;
}

function pintarProyectos(lista: ProyectoMio[], vinculada: boolean) {
    const caja = $('[data-proyectos]');
    caja.replaceChildren();
    if (!lista.length) {
        const vacio = el('div', 'panel__vacio');
        vacio.append(el('p', '', vinculada
            ? 'Todavía no hay un proyecto en marcha a tu nombre. Cuando arranque, aquí verás su avance fase por fase.'
            : 'Cuando tu proyecto arranque, el estudio lo liga a esta cuenta y aquí verás fotos y notas de cada avance, tu cotización y tu diseño en 3D.'));
        caja.append(vacio);
        return;
    }
    for (const p of lista) {
        const art = el('article', 'proyecto');
        const cabeza = el('header', 'proyecto__cabeza');
        cabeza.append(el('h3', '', p.nombre));
        const terminado = p.estado === 'Completed';
        const indice = terminado ? FASES.length - 1 : FASES.findIndex(f => f.clave === p.fase);
        const dato = [
            terminado ? 'Entregado' : indice >= 0 ? `En ${FASES[indice].nombre.toLowerCase()}` : null,
            !terminado && p.avance ? `${Math.min(100, p.avance)}% de avance` : null,
            fecha(p.entrega) && !terminado ? `Entrega estimada: ${fecha(p.entrega)}` : null,
        ].filter(Boolean).join('. ');
        if (dato) cabeza.append(el('p', 'mono', dato));
        art.append(cabeza);

        if (indice >= 0) {
            const ol = el('ol', 'fases');
            ol.setAttribute('aria-label', 'Fases del proyecto');
            FASES.forEach((f, i) => {
                const li = el('li', i < indice || terminado ? 'es-hecha' : i === indice ? 'es-actual' : '', f.nombre);
                if (i === indice && !terminado) li.setAttribute('aria-current', 'step');
                ol.append(li);
            });
            art.append(ol);
        }

        if (p.avances) art.append(pintarAvances(p.avances));

        const pie = el('div', 'proyecto__pie');
        if (p.modelo_ar) {
            // el visor 3D/AR vive en la plataforma: /?ar=<id>, sin sesión
            const a = el('a', 'boton boton--chico', 'Ver mi diseño en 3D y en mi espacio');
            a.href = '/?ar=' + encodeURIComponent(p.modelo_ar);
            a.target = '_blank';
            a.rel = 'noopener';
            pie.append(a);
        }
        if (p.cotizacion) {
            const partidas = partidasDe(p.cotizacion).filter(x => x && x.description);
            if (partidas.length) {
                const det = el('details', 'cotizacion');
                det.append(el('summary', 'enlace', 'Ver mi cotización'));
                const tabla = el('table');
                const thead = el('thead'), trh = el('tr');
                for (const t of ['Concepto', 'Cant.', 'Precio', 'Importe']) trh.append(el('th', '', t));
                thead.append(trh);
                const tbody = el('tbody');
                let subtotal = 0;
                for (const x of partidas) {
                    const cant = Number(x.quantity) || 0, precio = Number(x.unitPrice) || 0;
                    subtotal += cant * precio;
                    const tr = el('tr');
                    tr.append(el('td', '', x.description!), el('td', '', String(cant)),
                        el('td', '', pesos(precio)), el('td', '', pesos(cant * precio)));
                    tbody.append(tr);
                }
                tabla.append(thead, tbody);
                det.append(tabla);
                // el subtotal se suma de las partidas, igual que en el PDF
                det.append(el('p', 'cotizacion__total', `Subtotal ${pesos(subtotal)} MXN + IVA`));
                const notas = [p.cotizacion.fecha && `Fecha: ${fecha(p.cotizacion.fecha) ?? p.cotizacion.fecha}`,
                    p.cotizacion.entrega && `Tiempo de entrega: ${p.cotizacion.entrega}`].filter(Boolean).join('. ');
                if (notas) det.append(el('p', 'mono', notas));
                pie.append(det);
            }
        }
        if (pie.childElementCount) art.append(pie);
        caja.append(art);
    }
}

function pintarPanel(c: MiCuenta) {
    const perfil = c.perfil!;
    $('[data-saludo]').textContent = `Hola, ${perfil.nombre.split(' ')[0]}.`;
    $('[data-correo]').textContent = perfil.correo;
    const datos = $<HTMLFormElement>('[data-form="datos"]');
    (datos.elements.namedItem('nombre') as HTMLInputElement).value = perfil.nombre;
    (datos.elements.namedItem('telefono') as HTMLInputElement).value = perfil.telefono ?? '';
    pintarProyectos(c.proyectos ?? [], perfil.vinculada);
    pintarSolicitudes(c.solicitudes ?? []);
}

// ── cotizar sin salir de la cuenta ───────────────────────────────────────
// La vista sigue al hash (#cotizar), así el botón "atrás" del teléfono regresa
// al panel y no al sitio.
let abierta: MiCuenta | null = null;
let cotizador: ReturnType<typeof iniciarSolicitud> | null = null;

function abrirPanel(c: MiCuenta) {
    const entro = !abierta;
    abierta = c;
    pintarPanel(c);
    if (entro) cotizador?.reiniciar();     // otra persona en el mismo navegador
    segunHash();
}

function segunHash() {
    if (!abierta?.perfil) return;
    if (location.hash !== '#cotizar') {
        mostrar('panel');
        if (location.hash === '#solicitudes') $('#t-solicitudes').scrollIntoView();
        return;
    }
    if (!cotizador) {
        cotizador = iniciarSolicitud($<HTMLFormElement>('form[data-solicitud]'), {
            contacto: () => ({
                nombre: abierta?.perfil?.nombre ?? '',
                telefono: abierta?.perfil?.telefono ?? '',
                correo: abierta?.perfil?.correo ?? '',
            }),
            alGuardar: async () => {
                const r = await sb!.rpc('mi_cuenta');
                if (!r.error && (r.data as MiCuenta | null)?.perfil) { abierta = r.data as MiCuenta; pintarPanel(abierta); }
            },
        });
    } else if (cotizador.enviada()) cotizador.reiniciar();
    else cotizador.ponerContacto();
    mostrar('cotizar');
}

// ── sesión ───────────────────────────────────────────────────────────────
let cargando = false;

/** Con sesión abierta: trae la cuenta, la crea si es la primera vez, y pinta. */
async function abrirCuenta() {
    if (!sb || cargando) return;
    cargando = true;
    try {
        const { data: { session } } = await sb.auth.getSession();
        if (!session) { mostrar('acceso'); return; }

        let { data, error: e } = await sb.rpc('mi_cuenta');
        if (e) {
            // la función no existe: falta la migración 20261219_cuentas_cliente.sql
            if (e.code === 'PGRST202' || /mi_cuenta|schema cache/i.test(e.message)) { mostrar('apagado'); return; }
            throw e;
        }
        let cuenta = data as MiCuenta | null;
        if (!cuenta) { await sb.auth.signOut(); mostrar('acceso'); return; }
        if (cuenta.equipo) { mostrar('equipo'); return; }

        if (!cuenta.perfil) {
            // primera entrada tras confirmar el correo: el nombre viene del registro
            const meta = session.user.user_metadata ?? {};
            const nombre = String(meta.nombre ?? '').trim();
            if (nombre.length < 2) { mostrar('completar'); return; }
            const r = await sb.rpc('guardar_mi_cuenta', { p_nombre: nombre, p_telefono: String(meta.telefono ?? '') });
            if (r.error) throw r.error;
            cuenta = r.data as MiCuenta;
        }

        // solicitudes que mandó en este navegador antes de tener cuenta
        const ids = pendientes();
        if (ids.length) {
            const r = await sb.rpc('reclamar_solicitudes', { p_ids: ids });
            if (!r.error) {
                olvidarPendientes();
                if (Number(r.data) > 0) {
                    const otra = await sb.rpc('mi_cuenta');
                    if (!otra.error && otra.data) cuenta = otra.data as MiCuenta;
                }
            }
        }
        error('panel', null);
        abrirPanel(cuenta);
    } catch (e: any) {
        console.error('No se pudo abrir la cuenta:', e);
        if (document.querySelector<HTMLElement>('[data-vista="panel"]')!.hidden) mostrar('acceso');
        error(document.querySelector<HTMLElement>('[data-vista="panel"]')!.hidden ? 'entrar' : 'panel',
            'No pudimos abrir tu cuenta: ' + errorDeAuth(e));
    } finally {
        cargando = false;
    }
}

function iniciar() {
    window.addEventListener('hashchange', segunHash);
    contarVisita('cuenta');
    const g = $<HTMLDialogElement>('[data-galeria]');
    g.addEventListener('click', e => {
        const paso = (e.target as HTMLElement).closest<HTMLElement>('[data-galeria-paso]');
        if (paso) verFoto(galeria.i + Number(paso.dataset.galeriaPaso));
        else if (e.target === g || (e.target as HTMLElement).closest('[data-galeria-cerrar]')) g.close();
    });
    g.addEventListener('keydown', e => {
        const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (d && galeria.fotos.length > 1) verFoto(galeria.i + d);
    });
    if (!sb) {
        $('[data-apagado-texto]').textContent = 'El sitio no está conectado a la base de datos (faltan las variables de Supabase).';
        document.querySelectorAll<HTMLElement>('[data-vista="apagado"] [data-salir]').forEach(b => { b.hidden = true; });
        mostrar('apagado');
        return;
    }
    const cliente = sb;

    // ── pestañas ──
    const pestanas = document.querySelectorAll<HTMLButtonElement>('[data-pestana]');
    const elegir = (cual: string) => pestanas.forEach(b => {
        const activa = b.dataset.pestana === cual;
        b.setAttribute('aria-selected', String(activa));
        $(`#panel-${b.dataset.pestana}`).hidden = !activa;
    });
    pestanas.forEach(b => b.addEventListener('click', () => elegir(b.dataset.pestana!)));
    if (new URLSearchParams(location.search).get('modo') === 'crear') elegir('crear');

    // ── entrar ──
    const fEntrar = $<HTMLFormElement>('[data-form="entrar"]');
    fEntrar.addEventListener('submit', e => {
        e.preventDefault();
        ocupado(fEntrar, async () => {
            const correo = valor(fEntrar, 'correo').toLowerCase(), clave = (new FormData(fEntrar).get('clave') ?? '').toString();
            if (!correo || !clave) { error('entrar', 'Escribe tu correo y tu contraseña.'); return; }
            error('entrar', null);
            const { error: err } = await cliente.auth.signInWithPassword({ email: correo, password: clave });
            if (err) { error('entrar', errorDeAuth(err)); return; }
            await abrirCuenta();
        });
    });

    $('[data-olvide]').addEventListener('click', async () => {
        const correo = valor(fEntrar, 'correo').toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) { error('entrar', 'Escribe tu correo arriba y vuelve a pulsar "Olvidé mi contraseña".'); return; }
        error('entrar', null);
        const { error: err } = await cliente.auth.resetPasswordForEmail(correo, { redirectTo: AQUI });
        if (err) { error('entrar', errorDeAuth(err)); return; }
        $('[data-correo-titulo]').textContent = 'Revisa tu correo.';
        $('[data-correo-texto]').textContent = `Si ${correo} tiene cuenta, le llegó un enlace para elegir una contraseña nueva. Puede tardar un par de minutos; revisa también el correo no deseado.`;
        mostrar('correo');
    });

    // ── crear cuenta ──
    const fCrear = $<HTMLFormElement>('[data-form="crear"]');
    fCrear.addEventListener('submit', e => {
        e.preventDefault();
        ocupado(fCrear, async () => {
            const nombre = valor(fCrear, 'nombre'), correo = valor(fCrear, 'correo').toLowerCase();
            const telefono = valor(fCrear, 'telefono'), clave = (new FormData(fCrear).get('clave') ?? '').toString();
            const digitos = telefono.replace(/\D/g, '');
            if (nombre.length < 2) { error('crear', 'Escribe tu nombre.'); return; }
            if (telefono && (digitos.length < 10 || digitos.length > 13)) { error('crear', 'Escribe tu WhatsApp a 10 dígitos, o déjalo vacío.'); return; }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) { error('crear', 'Revisa tu correo: no parece completo.'); return; }
            if (clave.length < 8) { error('crear', 'La contraseña necesita 8 caracteres o más.'); return; }
            if (!(fCrear.elements.namedItem('acepto') as HTMLInputElement).checked) { error('crear', 'Para crear tu cuenta necesitamos que aceptes los términos y el aviso de privacidad.'); return; }
            error('crear', null);
            const { data, error: err } = await cliente.auth.signUp({
                email: correo, password: clave,
                options: { emailRedirectTo: AQUI, data: { nombre, telefono, acepto_terminos: new Date().toISOString() } },
            });
            if (err) { error('crear', errorDeAuth(err)); return; }
            if (data.session) { await abrirCuenta(); return; }
            // Con un correo que ya tiene cuenta, Supabase contesta "listo" pero no
            // manda nada; se reconoce porque el usuario llega sin identidades.
            if (data.user?.identities?.length === 0) { error('crear', errorDeAuth({ code: 'user_already_exists' })); return; }
            $('[data-correo-titulo]').textContent = 'Revisa tu correo.';
            $('[data-correo-texto]').textContent = `Te mandamos un enlace a ${correo} para confirmar tu cuenta. Ábrelo desde este mismo dispositivo. Puede tardar un par de minutos; revisa también el correo no deseado.`;
            mostrar('correo');
        });
    });

    // ── contraseña nueva ──
    const fClave = $<HTMLFormElement>('[data-form="clave"]');
    fClave.addEventListener('submit', e => {
        e.preventDefault();
        ocupado(fClave, async () => {
            const d = new FormData(fClave), a = (d.get('clave') ?? '').toString(), b = (d.get('clave2') ?? '').toString();
            if (a.length < 8) { error('clave', 'La contraseña necesita 8 caracteres o más.'); return; }
            if (a !== b) { error('clave', 'Las dos contraseñas no coinciden.'); return; }
            error('clave', null);
            const { error: err } = await cliente.auth.updateUser({ password: a });
            if (err) { error('clave', errorDeAuth(err)); return; }
            recuperando = false;
            await abrirCuenta();
        });
    });

    // ── nombre que falta / editar datos ──
    const guardarDatos = (form: HTMLFormElement, clave: string, pideAceptar: boolean) => form.addEventListener('submit', e => {
        e.preventDefault();
        ocupado(form, async () => {
            const nombre = valor(form, 'nombre'), telefono = valor(form, 'telefono');
            const digitos = telefono.replace(/\D/g, '');
            if (nombre.length < 2) { error(clave, 'Escribe tu nombre.'); return; }
            if (telefono && (digitos.length < 10 || digitos.length > 13)) { error(clave, 'Escribe tu WhatsApp a 10 dígitos, o déjalo vacío.'); return; }
            if (pideAceptar && !(form.elements.namedItem('acepto') as HTMLInputElement).checked) { error(clave, 'Necesitamos que aceptes los términos y el aviso de privacidad.'); return; }
            error(clave, null);
            const r = await cliente.rpc('guardar_mi_cuenta', { p_nombre: nombre, p_telefono: telefono });
            if (r.error) { error(clave, r.error.message || 'No se guardó. Inténtalo otra vez.'); return; }
            // el nombre también va en la sesión: la portada lo usa para rellenar la solicitud
            cliente.auth.updateUser({ data: { nombre, telefono } }).catch(() => {});
            abrirPanel(r.data as MiCuenta);
            if (!pideAceptar) {
                const ok = $('[data-datos-ok]');
                ok.hidden = false;
                setTimeout(() => { ok.hidden = true; }, 2500);
            }
        });
    });
    guardarDatos($<HTMLFormElement>('[data-form="completar"]'), 'completar', true);
    guardarDatos($<HTMLFormElement>('[data-form="datos"]'), 'datos', false);

    // ── salir / volver ──
    document.querySelectorAll<HTMLButtonElement>('[data-salir]').forEach(b => b.addEventListener('click', async () => {
        await cliente.auth.signOut();
        mostrar('acceso');
    }));
    $('[data-volver]').addEventListener('click', () => mostrar('acceso'));

    // ── arranque ──
    // Si se llegó por el correo de "contraseña nueva", primero se pide la
    // contraseña; si no, se abre la cuenta (o el formulario de entrada).
    let recuperando = /(^|[#&?])type=recovery(&|$)/.test(location.hash + location.search);
    cliente.auth.onAuthStateChange(evento => {
        // nada de llamadas a Supabase dentro del aviso: se difieren
        if (evento === 'PASSWORD_RECOVERY') { recuperando = true; setTimeout(() => mostrar('clave'), 0); }
        else if (evento === 'SIGNED_OUT') {
            abierta = null;
            cotizador?.reiniciar();
            setTimeout(() => mostrar('acceso'), 0);
        }
        // supabase-js repite SIGNED_IN al volver a la pestaña: si la cuenta ya
        // está abierta no se repinta, para no borrar lo que se esté escribiendo
        else if (evento === 'SIGNED_IN' && !recuperando && !abierta) setTimeout(abrirCuenta, 0);
    });
    cliente.auth.getSession().then(({ data: { session } }) => {
        if (recuperando) { mostrar(session ? 'clave' : 'acceso'); return; }
        if (session) abrirCuenta(); else mostrar('acceso');
    });
}

iniciar();
