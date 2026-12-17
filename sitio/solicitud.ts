/**
 * Solicitud de cotización del sitio público.
 *
 * Cuatro pasos y un envío. La solicitud se guarda en `solicitudes_web`
 * (Supabase) con la llave pública: la RLS sólo le deja INSERTAR, nunca leer,
 * así que desde el sitio nadie puede ver las solicitudes de otros. Se usa
 * fetch directo y no supabase-js para no cargarle 100 kB a la portada.
 *
 * Regla: una solicitud nunca se pierde. Si Supabase no responde (o falta la
 * migración), el resumen completo se ofrece por WhatsApp.
 */

import { cargarPrecios, estimar, cifra, detalle, type Estimado, type PrecioPublico } from './estimador';
import { sesionCliente, recordarSolicitud, type SesionCliente } from './sesion';

const WHATSAPP = '526565736505';
const MAX_FOTO = 8 * 1024 * 1024;
const TIPOS_FOTO: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const NOMBRE_TIPO: Record<string, string> = {
    cocina: 'Cocina',
    closet: 'Closet o vestidor',
    bano: 'Baño',
    mueble: 'Mueble a medida',
    interiorismo: 'Interiorismo completo',
};
const NOMBRE_ETAPA: Record<string, string> = {
    obra_nueva: 'Obra nueva', remodelacion: 'Remodelación', habitado: 'Ya habitado',
};
const NOMBRE_INVERSION: Record<string, string> = {
    hasta_100: 'Hasta $100 mil', '100_250': '$100 a $250 mil',
    '250_500': '$250 a $500 mil', mas_500: 'Más de $500 mil',
};

export interface Solicitud {
    id: string;
    tipo: string;
    largo_m: number | null;
    alto_m: number | null;
    sin_medidas: boolean;
    etapa: string | null;
    inversion: string | null;
    descripcion: string | null;
    foto_path: string | null;
    nombre: string;
    telefono: string;
    correo: string | null;
    ciudad: string | null;
    origen: string | null;
    consentimiento: string;
}

/** "3,20", "3.2 m", " 320cm" → metros. null si no es un número usable. */
export function aMetros(texto: string): number | null {
    const t = texto.trim().toLowerCase().replace(',', '.');
    if (!t) return null;
    const m = t.match(/^(\d+(?:\.\d+)?)\s*(m|mts?|metros?|cm|mm)?$/);
    if (!m) return null;
    let n = Number(m[1]);
    if (m[2] === 'cm') n /= 100;
    else if (m[2] === 'mm') n /= 1000;
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** Deja sólo dígitos; un celular mexicano son 10 (con o sin 52 / 521 delante). */
export function telefonoValido(texto: string): boolean {
    const d = texto.replace(/\D/g, '');
    return d.length >= 10 && d.length <= 13;
}

export const folioDe = (id: string) => 'MA-' + id.replace(/-/g, '').slice(0, 6).toUpperCase();

function uuid(): string {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** El mismo resumen que se guarda, en texto: es lo que viaja por WhatsApp. */
export function resumen(s: Solicitud, conFoto: boolean, estimado: Estimado | null = null): string {
    const lineas = [
        `Hola, soy ${s.nombre}. Quiero cotizar con Mono Atelier.`,
        '',
        `Solicitud ${folioDe(s.id)}`,
        `Espacio: ${NOMBRE_TIPO[s.tipo] ?? s.tipo}`,
    ];
    if (s.sin_medidas) lineas.push('Medidas: aún no las tengo');
    else {
        if (s.largo_m) lineas.push(`Largo de muros: ${s.largo_m} m`);
        if (s.alto_m) lineas.push(`Altura: ${s.alto_m} m`);
    }
    if (s.etapa) lineas.push(`Etapa: ${NOMBRE_ETAPA[s.etapa] ?? s.etapa}`);
    if (s.inversion) lineas.push(`Inversión prevista: ${NOMBRE_INVERSION[s.inversion] ?? s.inversion}`);
    if (s.ciudad) lineas.push(`Ciudad: ${s.ciudad}`);
    if (estimado) lineas.push(`Estimado que vi en el sitio: ${cifra(estimado)}${estimado.largo === null && estimado.unidad === 'ml' ? ' por metro lineal' : ''}`);
    if (s.descripcion) lineas.push('', s.descripcion);
    if (conFoto) lineas.push('', 'Les mando mi foto de referencia por aquí.');
    return lineas.join('\n');
}

const enlaceWhatsApp = (texto: string) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}`;

interface Resultado { guardada: boolean; fotoSubida: boolean; }

async function guardar(s: Solicitud, foto: File | null, sesion: SesionCliente | null): Promise<Resultado> {
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    const llave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    if (!url || !llave) return { guardada: false, fotoSubida: false };
    // con sesión de cliente la solicitud viaja a su nombre y queda en su cuenta
    const cabeceras = { apikey: llave, Authorization: `Bearer ${sesion?.token ?? llave}` };

    // la foto primero: si falla, la solicitud se guarda igual y se dice
    let fotoSubida = false;
    if (foto) {
        const ruta = `${s.id}/referencia.${TIPOS_FOTO[foto.type]}`;
        try {
            const r = await fetch(`${url}/storage/v1/object/solicitudes/${ruta}`, {
                method: 'POST',
                headers: { ...cabeceras, 'Content-Type': foto.type, 'x-upsert': 'false' },
                body: foto,
            });
            if (r.ok) { fotoSubida = true; s.foto_path = ruta; }
            else console.warn('La foto no subió:', r.status, await r.text());
        } catch (e) {
            console.warn('La foto no subió:', e);
        }
    }

    const r = await fetch(`${url}/rest/v1/solicitudes_web`, {
        method: 'POST',
        headers: { ...cabeceras, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(s),
    });
    if (!r.ok) {
        console.warn('La solicitud no se guardó:', r.status, await r.text());
        return { guardada: false, fotoSubida };
    }
    return { guardada: true, fotoSubida };
}

export function iniciarSolicitud(form: HTMLFormElement) {
    const PASOS = 4;
    let paso = 1;
    let enviando = false;

    const $ = <T extends HTMLElement>(sel: string) => form.querySelector<T>(sel)!;
    const campo = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
    const atras = $<HTMLButtonElement>('[data-atras]');
    const siguiente = $<HTMLButtonElement>('[data-siguiente]');
    const enviar = $<HTMLButtonElement>('[data-enviar]');
    const avance = $('[data-avance]');
    const textoPaso = $('[data-paso-texto]');
    const subir = $('[data-subir]');
    const entradaFoto = campo('foto');

    const error = (clave: string, mensaje: string | null) => {
        const el = $(`[data-error="${clave}"]`);
        el.textContent = mensaje ?? '';
        el.hidden = !mensaje;
    };

    const mostrar = (n: number, enfocar = true) => {
        paso = n;
        form.querySelectorAll<HTMLElement>('[data-paso]').forEach(f => { f.hidden = Number(f.dataset.paso) !== n; });
        atras.hidden = n === 1;
        siguiente.hidden = n === PASOS;
        enviar.hidden = n !== PASOS;
        avance.style.width = `${(n / PASOS) * 100}%`;
        textoPaso.textContent = `Paso ${n} de ${PASOS}`;
        if (enfocar) {
            const primero = form.querySelector<HTMLElement>(`[data-paso="${n}"] :is(input:not([type=file]):not([tabindex="-1"]), select, textarea)`);
            primero?.focus({ preventScroll: true });
        }
    };

    // ── foto ──────────────────────────────────────────────────────────────
    let foto: File | null = null;
    const elegirFoto = (f: File | null) => {
        error('foto', null);
        if (f && !TIPOS_FOTO[f.type]) {
            const heic = /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);
            error('foto', heic
                ? 'Las fotos HEIC del iPhone no se pueden leer. Ábrela en Fotos, compártela como JPG (o tómale captura) y súbela de nuevo.'
                : 'Ese archivo no es una imagen JPG, PNG o WEBP.');
            f = null;
        } else if (f && f.size > MAX_FOTO) {
            error('foto', `La foto pesa ${(f.size / 1048576).toFixed(1)} MB y el máximo son 8 MB. Mándala por WhatsApp al terminar.`);
            f = null;
        }
        foto = f;
        if (!f) entradaFoto.value = '';
        const vista = $<HTMLImageElement>('[data-vista]');
        if (vista.src) URL.revokeObjectURL(vista.src);
        subir.querySelector<HTMLElement>('.subir__vacio')!.hidden = !!f;
        subir.querySelector<HTMLElement>('.subir__lleno')!.hidden = !f;
        if (f) {
            vista.src = URL.createObjectURL(f);
            $('[data-archivo]').textContent = f.name;
        }
    };
    entradaFoto.addEventListener('change', () => elegirFoto(entradaFoto.files?.[0] ?? null));
    subir.addEventListener('dragover', e => { e.preventDefault(); subir.classList.add('es-arrastre'); });
    subir.addEventListener('dragleave', () => subir.classList.remove('es-arrastre'));
    subir.addEventListener('drop', e => {
        e.preventDefault();
        subir.classList.remove('es-arrastre');
        elegirFoto(e.dataTransfer?.files?.[0] ?? null);
    });

    // "aún no tengo medidas" apaga los dos campos
    const sinMedidas = campo('sin_medidas');
    sinMedidas.addEventListener('change', () => {
        campo('largo').disabled = campo('alto').disabled = sinMedidas.checked;
        error('medidas', null);
        pintarEstimado();
    });

    const valor = (n: string) => (new FormData(form).get(n) ?? '').toString().trim();

    // ── cotización estimada ───────────────────────────────────────────────
    // Aparece sola en el paso de medidas si ese tipo de espacio tiene precio
    // publicado. Si no lo tiene (o la tabla no responde) no se enseña nada.
    let precios: PrecioPublico[] = [];
    const cajaEstimado = $('[data-estimado]');
    const estimadoActual = (): Estimado | null => {
        const largo = sinMedidas.checked ? null : aMetros(valor('largo'));
        return estimar(precios, valor('tipo'), largo !== null && largo <= 60 ? largo : null);
    };
    const pintarEstimado = () => {
        const e = estimadoActual();
        cajaEstimado.hidden = !e;
        if (!e) return;
        $('[data-estimado-cifra]').textContent = cifra(e);
        $('[data-estimado-detalle]').textContent =
            detalle(e, precios, valor('tipo')) + (e.incluye ? ` ${e.incluye.replace(/\.?$/, '.')}` : '');
    };
    cargarPrecios().then(p => { precios = p; pintarEstimado(); });

    // ── sesión de cliente: rellena el contacto y liga la solicitud ────────
    let sesion: SesionCliente | null = null;
    sesionCliente().then(s => {
        sesion = s;
        if (!s) return;
        for (const [n, v] of [['nombre', s.nombre], ['telefono', s.telefono], ['correo', s.correo]] as const) {
            if (v && !campo(n).value) campo(n).value = v;
        }
    });
    form.addEventListener('input', e => {
        if (['largo', 'tipo', 'sin_medidas'].includes((e.target as HTMLInputElement).name)) pintarEstimado();
    });

    // ── validación por paso ───────────────────────────────────────────────

    const validar = (n: number): boolean => {
        if (n === 1) {
            const ok = !!valor('tipo');
            error('tipo', ok ? null : 'Elige el espacio que quieres transformar.');
            return ok;
        }
        if (n === 2) {
            if (sinMedidas.checked) { error('medidas', null); return true; }
            const largo = valor('largo'), alto = valor('alto');
            if (!largo && !alto) {
                error('medidas', 'Escribe al menos el largo aproximado, o marca que aún no tienes medidas.');
                return false;
            }
            for (const [nombre, v, tope] of [['largo', largo, 60], ['altura', alto, 8]] as const) {
                if (!v) continue;
                const m = aMetros(v);
                if (m === null) { error('medidas', `No entendí ${nombre === 'largo' ? 'el largo' : 'la altura'}: escríbelo en metros, por ejemplo 3.20`); return false; }
                if (m > tope) { error('medidas', `${m} m de ${nombre} parece demasiado. ¿Lo escribiste en centímetros? Usa metros: 3.20`); return false; }
            }
            error('medidas', null);
            return true;
        }
        if (n === 4) {
            if (valor('nombre').length < 2) { error('contacto', 'Escribe tu nombre.'); campo('nombre').focus(); return false; }
            if (!telefonoValido(valor('telefono'))) { error('contacto', 'Escribe tu WhatsApp a 10 dígitos.'); campo('telefono').focus(); return false; }
            const correo = valor('correo');
            if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) { error('contacto', 'Revisa tu correo: no parece completo.'); campo('correo').focus(); return false; }
            if (!campo('acepto').checked) { error('contacto', 'Para enviarla necesitamos que aceptes el aviso de privacidad.'); return false; }
            error('contacto', null);
            return true;
        }
        return true;
    };

    siguiente.addEventListener('click', () => { if (validar(paso)) mostrar(paso + 1); });
    atras.addEventListener('click', () => mostrar(paso - 1));
    // Enter en un campo avanza de paso en vez de enviar a medias
    form.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
        if (paso < PASOS) { e.preventDefault(); siguiente.click(); }
    });

    // ── envío ─────────────────────────────────────────────────────────────
    form.addEventListener('submit', async e => {
        e.preventDefault();
        if (enviando) return;
        for (let n = 1; n <= PASOS; n++) {
            if (!validar(n)) { mostrar(n, false); return; }
        }
        // la trampa llena = robot: se le dice que sí y no se guarda nada
        const esRobot = valor('sitio_web') !== '';

        const solicitud: Solicitud = {
            id: uuid(),
            tipo: valor('tipo'),
            largo_m: sinMedidas.checked ? null : aMetros(valor('largo')),
            alto_m: sinMedidas.checked ? null : aMetros(valor('alto')),
            sin_medidas: sinMedidas.checked,
            etapa: valor('etapa') || null,
            inversion: valor('inversion') || null,
            descripcion: valor('descripcion') || null,
            foto_path: null,
            nombre: valor('nombre'),
            telefono: valor('telefono'),
            correo: valor('correo') || null,
            ciudad: valor('ciudad') || null,
            origen: (document.referrer || location.href).slice(0, 300),
            consentimiento: new Date().toISOString(),
        };

        enviando = true;
        enviar.disabled = true;
        enviar.firstChild!.textContent = 'Enviando ';
        let r: Resultado = { guardada: false, fotoSubida: false };
        try {
            // se pide otra vez por si el token caducó mientras llenaba el formulario
            if (sesion) sesion = await sesionCliente();
            r = esRobot ? { guardada: true, fotoSubida: !!foto } : await guardar(solicitud, foto, sesion);
        } catch (err) {
            console.warn('La solicitud no se guardó:', err);
        }
        enviando = false;

        const faltaFoto = !!foto && !r.fotoSubida;
        const estimado = estimadoActual();
        const finEstimado = $('[data-fin-estimado]');
        finEstimado.hidden = !estimado;
        if (estimado) {
            finEstimado.textContent = `Inversión estimada: ${cifra(estimado)}` +
                (estimado.largo === null && estimado.unidad === 'ml' ? ' por metro lineal' : '');
        }
        const fin = $('[data-fin]');
        form.querySelectorAll<HTMLElement>('[data-paso], .solicitud__pie, .solicitud__paso, .solicitud__avance')
            .forEach(el => { el.hidden = true; el.style.display = 'none'; });
        $('[data-fin-titulo]').textContent = r.guardada
            ? `Gracias, ${solicitud.nombre.split(' ')[0]}. Ya la tenemos.`
            : 'Falta un paso: envíala por WhatsApp.';
        $('[data-fin-texto]').textContent = r.guardada
            ? (faltaFoto
                ? 'Tu solicitud quedó registrada, pero la foto no subió. Mándanosla por WhatsApp con el botón de abajo y la unimos a tu solicitud.'
                : 'Un diseñador del estudio revisa tu solicitud y te escribe por WhatsApp. Si quieres adelantar la conversación, escríbenos tú.')
            : 'No pudimos registrar tu solicitud en línea. No se perdió nada: el botón abre WhatsApp con todo lo que escribiste, listo para enviar.';
        // seguimiento: con sesión ya está en su cuenta; sin sesión, se recuerda
        // en este navegador para unirla cuando la cree
        const finCuenta = $('[data-fin-cuenta]');
        finCuenta.replaceChildren();
        finCuenta.hidden = !r.guardada || esRobot;
        if (r.guardada && !esRobot) {
            const a = document.createElement('a');
            if (sesion) {
                a.href = './cuenta/';
                a.textContent = 'Ver en mi cuenta';
                finCuenta.append('Ya quedó en tu cuenta. ', a, '.');
            } else {
                recordarSolicitud(solicitud.id);
                a.href = './cuenta/?modo=crear';
                a.textContent = 'Crea tu cuenta';
                finCuenta.append(a, ' para seguir esta solicitud y el avance de tu proyecto.');
            }
        }
        const folio = $('[data-fin-folio]');
        folio.textContent = `Solicitud ${folioDe(solicitud.id)}`;
        folio.hidden = !r.guardada;
        const wa = $<HTMLAnchorElement>('[data-fin-whatsapp]');
        wa.href = enlaceWhatsApp(resumen(solicitud, faltaFoto || (!r.guardada && !!foto), estimado));
        wa.firstChild!.textContent = r.guardada && !faltaFoto ? 'Continuar por WhatsApp ' : 'Enviar por WhatsApp ';
        fin.hidden = false;
        fin.focus({ preventScroll: true });
        fin.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });

    mostrar(1, false);
}
