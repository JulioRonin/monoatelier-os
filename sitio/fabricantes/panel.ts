/**
 * El panel para otros fabricantes: medidas → muebles → acabados → despiece.
 *
 * Todo se calcula aquí, en el navegador, con el motor de lib/fabrica. No hay
 * modelo de IA ni servidor de por medio: por eso se actualiza al mover un
 * ancho y no cuesta nada por visita. La lista completa se entrega después de
 * confirmar; en pantalla sólo se enseña la de un mueble.
 */
import '@fontsource-variable/jost/wght.css';
import { ANCHOS, ES_ALTO, NOMBRE_MUEBLE, puertasPara, resolver, type Mueble, type Muro, type Proyecto, type Resultado, type TipoMueble } from '../../lib/fabrica/motor';
import { acomodar, type Hoja } from '../../lib/fabrica/acomodo';
import { medir, presupuestar, type Medicion, type Presupuesto, type Tarifa } from '../../lib/fabrica/tarifa';
import { ajustarMuro, alacenasSobre, filasPara, nuevoMueble, proponer, type Deseo } from '../../lib/fabrica/propuesta';
import { alzado, cantosDe, hojaSVG, listaPorMueble, materialDe, numerar } from '../../lib/fabrica/salidas';
import { COLORES, tieneVeta } from '../../lib/fabrica/colores';
import { COCINA_EJEMPLO } from '../../lib/fabrica/ejemplo';
import { leerProyecto } from '../../lib/fabrica/leer';
import type { Escena } from '../../lib/fabrica/escena';
import { contarVisita } from '../visitas';
import { folioDe, MAX_FOTO, telefonoValido, TIPOS_FOTO, WHATSAPP } from '../solicitud';
import { cargarTarifa, enviar, mensaje, type Envio, type ServiciosPedidos } from './envio';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
type Hijo = Node | string | null | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(t: K, a: Record<string, any> = {}, ...hijos: Hijo[]): HTMLElementTagNameMap[K] {
    const e = document.createElement(t);
    for (const [k, v] of Object.entries(a)) {
        if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else if (k in e && !k.includes('-') && k !== 'list') (e as any)[k] = v;
        else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : String(v));
    }
    e.append(...hijos.filter((x): x is Node | string => !!x));
    return e;
}
/** replaceChildren, pero sin escribir "false" donde una condición no se cumplió. */
const poner = (e: Element, ...hijos: Hijo[]) => e.replaceChildren(...hijos.filter((x): x is Node | string => !!x));
const cm = (mm: number) => (Math.round(mm) / 10).toLocaleString('es-MX', { maximumFractionDigits: 1 });
const pesos = (n: number, d = 0) => '$' + n.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d });
/** "3,20" y "320.5" en centímetros → mm; null si no es un número. */
const aMm = (t: string) => { const n = Number(t.trim().replace(',', '.')); return t.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 10) : null; };

// ── estado ────────────────────────────────────────────────────────────────

const BORRADOR = 'mono-fabricante';
const inicial = (): Proyecto => ({
    nombre: 'Proyecto', apertura: 'jaladera', led: false, espFrente: 15, veta: true,
    colorCasco: 'Blanco', colorFrente: 'Encino claro', colorFrente2: 'Encino claro',
    muros: [proponer('Muro 1', 3200, 2400, new Set<Deseo>(['tarja', 'cajonera', 'alacenas'])).muro],
});
const guardado = (() => { try { return leerProyecto(JSON.parse(localStorage.getItem(BORRADOR) ?? 'null')); } catch { return null; } })();
let P: Proyecto = guardado ?? inicial();
let actual = 0, activo: string | null = null, ver: 'alzado' | '3d' | 'hojas' = 'alzado', tocado = !!guardado;
let R: Resultado, H: Hoja[], M: Medicion, Q: Presupuesto | null = null, tarifa: Tarifa | null = null, escena: Escena | null = null;
let avisoMuro: string | null = null;
const deseos = new WeakMap<Muro, Set<Deseo>>();
const servicios: ServiciosPedidos = { corte: true, encintado: true, renders: 0, cotizacion: false, material: 'propio' };

const deseosDe = (m: Muro) => {
    if (!deseos.has(m)) {
        const t = new Set(m.piso.map(x => x.tipo));
        deseos.set(m, new Set<Deseo>([...(['tarja', 'cajonera', 'torre', 'despensa', 'refrigerador', 'especiero'] as const).filter(x => t.has(x)), ...(m.aereos.length ? ['alacenas' as const] : [])]));
    }
    return deseos.get(m)!;
};
const cambiarMuro = (nuevo: Muro) => { const d = deseosDe(P.muros[actual]); P.muros[actual] = nuevo; deseos.set(nuevo, d); };

/** Rehace el despiece. Con medidas imposibles se queda el último bueno y se dice por qué. */
function calcular(): boolean {
    const aviso = $('[data-aviso]');
    let error: string | null = null;
    try {
        const r = resolver(P), hojas = acomodar(r.piezas);
        R = r; H = hojas; M = medir(r, hojas);
        error = avisoMuro ?? r.avisos[0] ?? null;
    } catch (e: any) { error = String(e?.message || e); }
    Q = tarifa && R ? presupuestar(M, tarifa, servicios) : null;
    aviso.textContent = error ?? '';
    aviso.hidden = !error;
    if (tocado) try { localStorage.setItem(BORRADOR, JSON.stringify(P)); } catch { /* sin almacenamiento: no pasa nada */ }
    return !error;
}
/** Cambió algo del proyecto. `mesa` = también hay que volver a pintar los controles. */
function cambio(mesa = true, encuadrar = false) {
    tocado = true;
    calcular();
    if (mesa) pintarMesa();
    pintarCuadre();
    pintarVista(encuadrar);
    pintarCuentas();
}

// ── controles ─────────────────────────────────────────────────────────────

const ficha = (texto: string, puesto: boolean, alCambiar: (si: boolean) => void, tipo: 'checkbox' | 'radio' = 'checkbox', nombre = '', color?: string) =>
    h('label', { className: 'fab__chip' }, h('input', { type: tipo, name: nombre, checked: puesto, onchange: (e: Event) => alCambiar((e.target as HTMLInputElement).checked) }),
        color && h('i', { style: `background:${color}` }), texto);
const casilla = (texto: string, puesto: boolean, alCambiar: (si: boolean) => void) =>
    h('label', { className: 'casilla' }, h('input', { type: 'checkbox', checked: puesto, onchange: (e: Event) => alCambiar((e.target as HTMLInputElement).checked) }), h('span', {}, texto));

const DESEOS: [Deseo, string][] = [['tarja', 'Mueble de tarja'], ['cajonera', 'Cajonera'], ['torre', 'Torre de hornos'], ['despensa', 'Despensa'], ['refrigerador', 'Refrigerador'], ['especiero', 'Especiero'], ['alacenas', 'Alacenas arriba']];
const PARA_PISO: TipoMueble[] = ['base', 'tarja', 'cajonera', 'especiero', 'torre', 'despensa', 'refrigerador', 'lavado', 'hueco'];

function pintarMesa() {
    // ── muros
    poner($('[data-muros]'), 
        ...P.muros.map((m, i) => h('button', { type: 'button', className: 'fab__chip', 'aria-pressed': String(i === actual), onclick: () => { actual = i; activo = null; avisoMuro = null; calcular(); pintarMesa(); pintarVista(); } }, m.nombre)),
        P.muros.length < 6 && h('button', { type: 'button', className: 'fab__chip fab__chip--nuevo', 'data-agrega-muro': '', onclick: () => agregarMuro(proponer(`Muro ${P.muros.filter(m => !m.isla).length + 1}`, 2400, P.muros[0].alto, new Set<Deseo>()).muro) }, 'Agregar muro'),
        P.muros.length < 6 && !P.muros.some(m => m.isla) && h('button', { type: 'button', className: 'fab__chip fab__chip--nuevo', onclick: () => agregarMuro({ nombre: 'Isla', isla: true, largo: 900, alto: 900, piso: [nuevoMueble('isla')], aereos: [], cenefa: false }) }, 'Agregar isla'),
    );
    pintarMuro();
    pintarAcabados();
}
function agregarMuro(m: Muro) { P.muros.push(m); actual = P.muros.length - 1; avisoMuro = null; cambio(true, true); }

const medida = (texto: string, valor: number, nombre: string, alCambiar: (mm: number) => void) =>
    h('label', { className: 'campo' }, h('span', {}, texto), h('input', {
        inputMode: 'decimal', value: cm(valor).replace(/,/g, ''), name: nombre,
        onchange: (e: Event) => { const v = aMm((e.target as HTMLInputElement).value); if (v !== null) alCambiar(v); else (e.target as HTMLInputElement).value = cm(valor).replace(/,/g, ''); },
    }));
const entre = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function pintarMuro() {
    const m = P.muros[actual], caja = $('[data-muro]');
    const nombre = h('label', { className: 'campo' }, h('span', {}, 'Nombre'), h('input', { value: m.nombre, maxLength: 40, onchange: (e: Event) => { m.nombre = (e.target as HTMLInputElement).value.trim() || m.nombre; cambio(); } }));
    const quitar = P.muros.length > 1 && h('button', { type: 'button', className: 'enlace fab__quitar', onclick: () => { P.muros.splice(actual, 1); actual = 0; avisoMuro = null; cambio(true, true); } }, `Quitar ${m.nombre}`);

    if (m.isla) {
        const isla = m.piso[0];
        poner(caja, 
            h('div', { className: 'fab__medidas' }, nombre,
                medida('Ancho', isla.ancho, 'isla_ancho', v => { isla.ancho = m.largo = entre(v, ...ANCHOS.isla); cambio(); }),
                medida('Largo', isla.prof ?? 1800, 'isla_largo', v => { isla.prof = entre(v, 1000, 3000); cambio(); })),
            h('h4', {}, 'Cajones en la cabecera'),
            h('div', { className: 'fab__chips' }, ...[2, 3, 4].map(n => ficha(String(n), (isla.cajones ?? 3) === n, () => { isla.cajones = n; cambio(false); }, 'radio', 'isla_cajones'))),
            quitar || '');
        return;
    }
    const d = deseosDe(m);
    const alMover = (nuevo: Partial<Muro>) => {
        const alto = nuevo.alto ?? m.alto;
        const muro = { ...m, ...nuevo, piso: m.piso.map(x => ({ ...x })) };
        // los muebles altos y las alacenas siguen al plafón
        for (const x of muro.piso) if (ES_ALTO.has(x.tipo) && alto !== m.alto) delete x.alto;
        const a = ajustarMuro(muro);
        cambiarMuro(a.muro);
        avisoMuro = a.aviso;
        cambio();
    };
    poner(caja, 
        h('div', { className: 'fab__medidas' }, nombre,
            medida('Largo', m.largo, 'largo', v => alMover({ largo: entre(v, 300, 12000) })),
            medida('Alto a plafón', m.alto, 'alto', v => alMover({ alto: entre(v, 1200, 4000) }))),
        h('h4', {}, '¿Qué quieres en este muro?'),
        h('div', { className: 'fab__chips', 'data-deseos': '' }, ...DESEOS.map(([k, t]) => ficha(t, d.has(k), si => { if (si) d.add(k); else d.delete(k); }))),
        h('button', { type: 'button', className: 'boton boton--chico fab__propuesta', 'data-proponer': '', onclick: () => {
            const { muro, fuera } = proponer(m.nombre, m.largo, m.alto, d);
            cambiarMuro({ ...muro, costados: m.costados, cenefa: m.cenefa, planta: m.planta });
            avisoMuro = fuera[0] ?? null;
            activo = null;
            cambio();
        } }, 'Proponer muebles'),
        h('h4', {}, 'Muebles, de izquierda a derecha'),
        listaMuebles(m),
        h('div', { className: 'fab__cuadre', 'data-cuadre': '', role: 'status' }),
        h('div', { className: 'fab__casillas' },
            casilla('Alacenas arriba', m.aereos.length > 0, si => {
                m.aereos = si ? filasPara(m.alto, alacenasSobre(m.piso), m.alturaAereo) : [];
                if (si) d.add('alacenas'); else d.delete('alacenas');
                avisoMuro = si && !m.aereos.length ? 'No queda alto o largo suficiente para alacenas en este muro.' : null;
                cambio();
            }),
            casilla('Cenefa hasta el plafón', m.cenefa, si => { m.cenefa = si; cambio(false); }),
            casilla('Se ve el costado izquierdo', !!m.costados?.izq, si => { m.costados = { ...m.costados, izq: si }; cambio(false); }),
            casilla('Se ve el costado derecho', !!m.costados?.der, si => { m.costados = { ...m.costados, der: si }; cambio(false); })),
        quitar || '');
    pintarCuadre();
}

const icono = (d: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${d}"/>`; return s; };

function listaMuebles(m: Muro): HTMLElement {
    const letra = String.fromCharCode(65 + actual);
    const rehacer = () => {
        const a = ajustarMuro(m);
        cambiarMuro(a.muro);
        avisoMuro = a.aviso;
        cambio();
    };
    const filas = m.piso.map((x, i) => {
        const id = `${letra}${i + 1}`, nombre = `${NOMBRE_MUEBLE[x.tipo]} ${i + 1}`;
        const tipos = PARA_PISO.includes(x.tipo) ? PARA_PISO : [...PARA_PISO, x.tipo];
        const cuantos = x.tipo === 'cajonera' ? { de: [2, 3, 4, 5], hoy: x.cajones ?? 3, uno: 'cajón', varios: 'cajones', pon: (n: number) => { x.cajones = n; } }
            : ['base', 'tarja', 'despensa', 'torre', 'refrigerador', 'lavado'].includes(x.tipo) ? { de: x.tipo === 'lavado' ? [2, 4] : [1, 2], hoy: x.puertas ?? (x.tipo === 'lavado' ? (x.ancho > 1200 ? 4 : 2) : puertasPara(x.ancho)), uno: 'puerta', varios: 'puertas', pon: (n: number) => { x.puertas = n; } } : null;
        return h('div', { className: `fab__mueble${id === activo ? ' es-activo' : ''}`, 'data-id': id, onfocusin: () => elegir(id) },
            h('select', { 'aria-label': `Tipo del mueble ${i + 1}`, onchange: (e: Event) => { m.piso[i] = nuevoMueble((e.target as HTMLSelectElement).value as TipoMueble); rehacer(); } },
                ...tipos.map(t => h('option', { value: t, selected: t === x.tipo }, NOMBRE_MUEBLE[t]))),
            h('input', {
                type: 'number', min: ANCHOS[x.tipo][0] / 10, max: ANCHOS[x.tipo][1] / 10, step: .1, value: String(Math.round(x.ancho) / 10), 'aria-label': `Ancho en centímetros, ${nombre}`,
                onchange: (e: Event) => {
                    const v = aMm((e.target as HTMLInputElement).value), [a, b] = ANCHOS[x.tipo];
                    if (v === null) { cambio(); return; }
                    x.ancho = entre(v, a, b);
                    x.fijo = true;    // lo escribió: ése se respeta y los demás se acomodan
                    rehacer();
                    if (v !== x.ancho) { avisoMuro = `${NOMBRE_MUEBLE[x.tipo]}: el ancho va de ${cm(a)} a ${cm(b)} cm.`; calcular(); }
                },
            }),
            cuantos ? h('select', { 'aria-label': `Cuántas puertas o cajones, ${nombre}`, onchange: (e: Event) => { cuantos.pon(Number((e.target as HTMLSelectElement).value)); cambio(false); } },
                ...cuantos.de.map(n => h('option', { value: n, selected: n === cuantos.hoy }, `${n} ${n === 1 ? cuantos.uno : cuantos.varios}`))) : h('span'),
            h('div', { className: 'fab__botones' },
                h('button', { type: 'button', 'aria-label': `Mover a la izquierda, ${nombre}`, disabled: i === 0, onclick: () => { [m.piso[i - 1], m.piso[i]] = [m.piso[i], m.piso[i - 1]]; activo = `${letra}${i}`; rehacer(); } }, icono('M12 4 6 10l6 6')),
                h('button', { type: 'button', 'aria-label': `Mover a la derecha, ${nombre}`, disabled: i === m.piso.length - 1, onclick: () => { [m.piso[i + 1], m.piso[i]] = [m.piso[i], m.piso[i + 1]]; activo = `${letra}${i + 2}`; rehacer(); } }, icono('m8 4 6 6-6 6')),
                h('button', { type: 'button', 'aria-label': `Quitar, ${nombre}`, disabled: m.piso.length === 1, onclick: () => { m.piso.splice(i, 1); activo = null; rehacer(); } }, icono('M5 5l10 10M15 5 5 15'))));
    });
    return h('div', {},
        h('div', { className: 'fab__lista', 'data-lista': '' }, h('div', { className: 'fab__mueble fab__cabeza', 'aria-hidden': 'true' }, h('span', {}, 'Mueble'), h('span', {}, 'Ancho, cm'), h('span'), h('span')), ...filas),
        h('button', { type: 'button', className: 'enlace', style: 'margin-top:14px', 'data-agregar': '', disabled: m.piso.length >= 16, onclick: () => { m.piso.push(nuevoMueble('base')); activo = `${letra}${m.piso.length}`; rehacer(); } }, 'Agregar mueble'));
}

function pintarCuadre() {
    const c = document.querySelector<HTMLElement>('[data-cuadre]'), m = P.muros[actual];
    if (!c || m.isla) return;
    const suma = m.piso.reduce((s, x) => s + x.ancho, 0), dif = Math.round(m.largo - suma), fijos = m.piso.some(x => x.fijo && !['especiero', 'relleno', 'hueco'].includes(x.tipo));
    c.classList.toggle('es-mal', Math.abs(dif) > 0);
    poner(c, 
        h('span', {}, dif === 0 ? `Suman ${cm(suma)} cm: llena el muro exacto` : dif > 0 ? `Sobran ${cm(dif)} cm` : `Se pasan ${cm(-dif)} cm`),
        (dif !== 0 || fijos) && h('button', { type: 'button', className: 'enlace', 'data-repartir': '', onclick: () => {
            for (const x of m.piso) if (!['especiero', 'relleno', 'hueco', 'refrigerador'].includes(x.tipo)) delete x.fijo;
            const a = ajustarMuro(m);
            cambiarMuro(a.muro);
            avisoMuro = a.aviso;
            cambio();
        } }, 'Repartir de nuevo'));
}

function pintarAcabados() {
    const colores = (titulo: string, clave: 'colorFrente' | 'colorCasco' | 'colorFrente2') => [
        h('h4', {}, titulo),
        h('div', { className: 'fab__chips' }, ...COLORES.map(c => ficha(c.nombre, P[clave] === c.nombre, () => {
            // el segundo color sigue al primero mientras no se elija otro
            if (clave === 'colorFrente' && P.colorFrente2 === P.colorFrente) P.colorFrente2 = c.nombre;
            P[clave] = c.nombre;
            if (clave === 'colorFrente') P.veta = tieneVeta(c.nombre);
            cambio(clave === 'colorFrente');
        }, 'radio', clave, c.hex))),
    ];
    const dosFilas = P.muros.some(m => m.aereos.some(f => f.frente2));
    poner($('[data-acabados]'), 
        h('h4', {}, 'Cómo abren'),
        h('div', { className: 'fab__chips' }, ...([['jaladera', 'Jaladera'], ['gola', 'Riel gola'], ['push', 'Push, sin jaladera']] as const).map(([k, t]) => ficha(t, P.apertura === k, () => { P.apertura = k; cambio(false); }, 'radio', 'apertura'))),
        ...colores('Color de puertas y frentes', 'colorFrente'),
        ...(dosFilas ? colores('Color de la fila baja de alacenas', 'colorFrente2') : []),
        ...colores('Color de interiores', 'colorCasco'),
        h('h4', {}, 'Grosor de puertas y frentes'),
        h('div', { className: 'fab__chips' }, ...([15, 18] as const).map(n => ficha(`${n} mm`, P.espFrente === n, () => { P.espFrente = n; cambio(false); }, 'radio', 'espesor'))),
        h('div', { className: 'fab__casillas', style: 'margin-top:24px' }, casilla('Iluminación LED bajo alacenas y en despensas', P.led, si => { P.led = si; cambio(false); })));
}

// ── vista ─────────────────────────────────────────────────────────────────

function elegir(id: string | null) {
    if (activo === id) return;
    activo = id;
    document.querySelectorAll<HTMLElement>('.fab__mueble[data-id]').forEach(e => e.classList.toggle('es-activo', e.dataset.id === id));
    document.querySelectorAll('[data-mueble]').forEach(g => g.classList.toggle('activo', g.getAttribute('data-mueble') === id));
}

function pintarVista(encuadrar = false) {
    if (!R) return;
    const caja = $('[data-lienzo]');
    $('[data-puertas]').hidden = ver !== '3d';
    $('[data-pista]').textContent = ver === 'alzado' ? (P.muros[actual].isla ? 'Medidas en centímetros.' : 'Arrastra los círculos de abajo para mover un ancho. Medidas en centímetros.')
        : ver === '3d' ? 'Arrastra para girar y acércate con dos dedos o la rueda.' : 'Hojas de 244 × 122 cm. El número es la etiqueta de cada pieza.';
    if (ver === 'alzado') {
        const div = h('div');
        div.innerHTML = alzado(P, R, Math.min(actual, P.muros.length - 1), activo ?? undefined);
        poner(caja, div);
        const svg = div.querySelector('svg')!;
        svg.addEventListener('click', e => {
            const g = (e.target as Element).closest('[data-mueble]');
            if (g) { elegir(g.getAttribute('data-mueble')); document.querySelector(`.fab__mueble[data-id="${activo}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        });
        if (!P.muros[actual].isla) tiradores(svg);
    } else if (ver === 'hojas') {
        const num = numerar(R);
        poner(caja, h('div', { className: 'fab__hojas', tabIndex: 0 }, ...H.map((x, i) => {
            const f = h('figure');
            f.innerHTML = hojaSVG(x, num);
            f.append(h('figcaption', {}, `Hoja ${i + 1}. ${materialDe(x.material, P, x.espesor)}, ${Math.round(x.uso * 100)}% usado`));
            return f;
        })));
    } else mostrar3d(encuadrar);
}

/** Un círculo en la cota entre mueble y mueble: al moverlo, uno crece lo que el otro cede. */
function tiradores(svg: SVGSVGElement) {
    const m = P.muros[actual], NS = 'http://www.w3.org/2000/svg', caja = svg.viewBox.baseVal, marco = svg.getBoundingClientRect();
    if (!marco.width) return;
    const px = Math.max(caja.width / marco.width, caja.height / marco.height), y = caja.height - 330 + 70;
    let x = 230;
    m.piso.slice(0, -1).forEach((a, i) => {
        x += a.ancho;
        const b = m.piso[i + 1], g = document.createElementNS(NS, 'g');
        g.setAttribute('data-tirador', String(i));
        g.innerHTML = `<circle cx="${x}" cy="${y}" r="${22 * px}" fill="transparent"/><circle cx="${x}" cy="${y}" r="${8 * px}" fill="#E1C34F" stroke="#0C0431" stroke-width="${2 * px}"/>`;
        g.addEventListener('pointerdown', ev => {
            ev.preventDefault();
            const x0 = ev.clientX, a0 = a.ancho, b0 = b.ancho, [amin, amax] = ANCHOS[a.tipo], [bmin, bmax] = ANCHOS[b.tipo];
            const mover = (e: PointerEvent) => {
                const d = entre(Math.round((e.clientX - x0) * px / 10) * 10, Math.max(amin - a0, b0 - bmax), Math.min(amax - a0, b0 - bmin));
                if (a.ancho === a0 + d) return;
                a.ancho = a0 + d; b.ancho = b0 - d;
                for (const q of [a, b]) if (q.tipo !== 'lavado') delete q.puertas;
                if (m.aereos.length) m.aereos = filasPara(m.alto, alacenasSobre(m.piso), m.alturaAereo);
                avisoMuro = null;
                cambio(false);
            };
            const soltar = () => { removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar); removeEventListener('pointercancel', soltar); if (a.ancho !== a0) { a.fijo = b.fijo = true; cambio(); } };
            addEventListener('pointermove', mover); addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);
        });
        svg.append(g);
    });
}

let cajaTres: HTMLElement | null = null;
async function mostrar3d(encuadrar: boolean) {
    const caja = $('[data-lienzo]');
    if (!cajaTres) cajaTres = h('div', { className: 'fab__tres', 'data-tres': '' });
    if (cajaTres.parentElement !== caja) { poner(caja, cajaTres); encuadrar ||= !escena; }
    if (!escena) {
        try {
            const { montarEscena } = await import('../../lib/fabrica/escena');
            if (!escena) escena = montarEscena(cajaTres);
        } catch (e) {
            console.warn(e);
            cajaTres.textContent = 'Este navegador no puede mostrar 3D. El alzado y el despiece funcionan igual.';
            return;
        }
    }
    escena.tamano();
    escena.pintar(P, R, encuadrar);
}

// ── cuentas ───────────────────────────────────────────────────────────────

function pintarCuentas() {
    if (!R) return;
    poner($('[data-cifras]'), ...([['muebles', M.muebles], ['piezas', M.piezas], ['hojas', M.hojas], ['m de cinta', Math.round(M.cantoM)]] as const)
        .map(([t, n]) => h('div', {}, h('dt', {}, t), h('dd', {}, n.toLocaleString('es-MX')))));

    const caja = $('[data-presupuesto]');
    if (Q) poner(caja, h('div', { className: 'fab-total', 'data-total': String(Q.total) },
        h('dl', {}, ...Q.renglones.map(x => h('div', {}, h('dt', {}, x.nombre), h('dd', {}, pesos(x.importe)), h('small', {}, x.cantidad)))),
        h('p', { className: 'fab-total__cifra' }, `${pesos(Q.total)} MXN + IVA`),
        Q.esMinimo && h('p', {}, 'Es el pedido mínimo: puedes agregar más muebles sin que suba hasta alcanzarlo.'),
        Q.porPasada !== null && h('p', {}, `El corte equivale a ${pesos(Q.porPasada, 2)} por cada desplazamiento que te cobraría una maderería, y aquí ya va el barrenado de bisagras.`),
        h('p', {}, 'No incluye tableros, herrajes, cubierta ni flete.')));
    else poner(caja, h('div', { className: 'fab-total' }, h('p', { className: 'fab-total__cifra' }, `${M.hojas} hojas, ${(M.corteM + M.corteFondoM + M.caladoM).toLocaleString('es-MX', { maximumFractionDigits: 0 })} m de corte`), h('p', {}, 'Mándanos tu proyecto y te respondemos con el precio.')));

    // la lista de un mueble, como muestra
    const lista = listaPorMueble(R), uno = lista.find(a => a.id === activo) ?? lista[0], faltan = M.piezas - uno.piezas.reduce((s, f) => s + f.cantidad, 0);
    poner($('[data-muestra]'), h('div', { className: 'fab-muestra' },
        h('h3', {}, `Así llega tu despiece: ${uno.tipo.toLowerCase()} de ${cm(uno.ancho)} cm`),
        h('div', { className: 'fab-muestra__tabla', tabIndex: 0 }, h('table', {},
            h('thead', {}, h('tr', {}, h('th', {}, 'Pieza'), h('th', { className: 'n' }, 'Cant.'), h('th', { className: 'n' }, 'Largo'), h('th', { className: 'n' }, 'Ancho'), h('th', {}, 'Cinta'))),
            h('tbody', {}, ...uno.piezas.map(f => h('tr', {}, h('td', {}, f.nombre), h('td', { className: 'n' }, String(f.cantidad)), h('td', { className: 'n' }, String(f.pieza.largo)), h('td', { className: 'n' }, String(f.pieza.ancho)), h('td', {}, cantosDe(f.pieza))))))),
        h('p', {}, `Medidas en milímetros. ${faltan > 0 ? `Las otras ${faltan} piezas, el acomodo en hojas y la lista de herrajes te los entregamos al confirmar el proyecto.` : ''}`)));
}

function pintarServicios() {
    const s = servicios, otra = () => { Q = tarifa ? presupuestar(M, tarifa, s) : null; pintarCuentas(); };
    poner($('[data-servicios]'), h('div', { className: 'fab__casillas', style: 'margin-top:26px' },
        h('p', { className: 'fab__ayuda' }, 'El diseño y el despiece siempre van. Lo demás lo eliges.'),
        casilla('Corte y barrenado en CNC', s.corte, si => { s.corte = si; otra(); }),
        casilla('Encintado', s.encintado, si => { s.encintado = si; otra(); }),
        casilla('Cotización formal con tu logotipo, para tu cliente', s.cotizacion, si => { s.cotizacion = si; otra(); }),
        h('label', { className: 'fab-cierre__renders' }, h('span', {}, 'Renders para tu cliente'),
            h('select', { name: 'renders', onchange: (e: Event) => { s.renders = Number((e.target as HTMLSelectElement).value); otra(); } }, ...[0, 1, 2, 3, 4, 5, 6].map(n => h('option', { value: n, selected: n === s.renders }, n === 0 ? 'Ninguno' : `${n} ${n === 1 ? 'vista' : 'vistas'}`)))),
        h('div', { className: 'fab__chips' },
            ficha('Yo pongo el material', s.material === 'propio', () => { s.material = 'propio'; }, 'radio', 'material'),
            ficha('Cotícenme el material', s.material === 'cotizar', () => { s.material = 'cotizar'; }, 'radio', 'material'))));
}

// ── envío ─────────────────────────────────────────────────────────────────

const form = $<HTMLFormElement>('[data-envio]'), campo = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
let foto: File | null = null, enviando = false;
const falla = (t: string | null) => { const e = $('[data-error]'); e.textContent = t ?? ''; e.hidden = !t; };

campo('foto').addEventListener('change', () => {
    let f = campo('foto').files?.[0] ?? null;
    falla(null);
    if (f && !TIPOS_FOTO[f.type]) { falla('Ese archivo no es una imagen JPG o PNG. Si es un PDF, mándalo por WhatsApp al terminar.'); f = null; }
    else if (f && f.size > MAX_FOTO) { falla('La imagen pesa más de 8 MB. Mándala por WhatsApp al terminar.'); f = null; }
    foto = f;
    if (!f) campo('foto').value = '';
    const vista = $<HTMLImageElement>('[data-foto-vista]');
    if (vista.src) URL.revokeObjectURL(vista.src);
    $('.subir__vacio').hidden = !!f;
    $('.subir__lleno').hidden = !f;
    if (f) { vista.src = URL.createObjectURL(f); $('[data-archivo]').textContent = f.name; }
});

form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (enviando) return;
    const v = (n: string) => campo(n).value.trim(), solo = campo('solo_croquis').checked;
    const mal = (t: string, n: string) => { falla(t); campo(n).focus(); };
    falla(null);
    if (v('nombre').length < 2) return mal('Escribe tu nombre o el de tu taller.', 'nombre');
    if (!telefonoValido(v('telefono'))) return mal('Escribe tu WhatsApp a 10 dígitos.', 'telefono');
    if (v('correo') && !/^\S+@\S+\.\S+$/.test(v('correo'))) return mal('Ese correo no parece completo.', 'correo');
    if (solo && !foto) return mal('Sube tu croquis para que podamos dibujarlo.', 'foto');
    if (!campo('acepto').checked) return mal('Falta aceptar el aviso de privacidad.', 'acepto');
    enviando = true;
    const boton = $<HTMLButtonElement>('[data-enviar]');
    boton.disabled = true;
    boton.textContent = 'Enviando…';
    if (v('proyecto')) P.nombre = v('proyecto');
    const e: Envio = {
        id: crypto.randomUUID(), proyecto: solo ? null : P, servicios: { ...servicios }, total_visto: solo || !Q ? null : Q.total, notas: v('notas') || null, foto_path: null,
        nombre: v('nombre'), telefono: v('telefono'), correo: v('correo') || null, ciudad: v('ciudad') || null, consentimiento: new Date().toISOString(),
    };
    // la trampa llena = robot: se le dice que sí y no se guarda nada
    const r = v('sitio_web') ? { guardado: true, fotoSubida: true } : await enviar(e, foto);
    const faltaFoto = !!foto && !r.fotoSubida;
    const liga = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje(e, solo ? null : R, solo ? null : M, faltaFoto))}`;
    const fin = $('[data-fin]');
    poner(fin, 
        h('h2', {}, r.guardado ? 'Recibimos tu proyecto' : 'Falta un paso'),
        h('p', {}, r.guardado ? `Tu folio es ${folioDe(e.id)}. Lo revisamos y te escribimos por WhatsApp para confirmar medidas antes de cortar.${faltaFoto ? ' El croquis no subió: mándalo por WhatsApp.' : ''}`
            : 'No pudimos guardarlo desde aquí. Mándalo por WhatsApp: el mensaje ya lleva tus medidas y tus muebles.'),
        h('a', { className: 'boton', href: liga, target: '_blank', rel: 'noopener' }, r.guardado ? 'Seguir por WhatsApp' : 'Mandar por WhatsApp'));
    $('[data-formulario]').hidden = true;
    fin.hidden = false;
    fin.focus();
    fin.scrollIntoView({ block: 'center' });
});

// ── arranque ──────────────────────────────────────────────────────────────

document.querySelectorAll<HTMLButtonElement>('[data-ver]').forEach(b => b.addEventListener('click', () => {
    ver = b.dataset.ver as typeof ver;
    document.querySelectorAll('[data-ver]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    pintarVista();
}));
$('[data-puertas]').addEventListener('click', e => {
    const b = e.currentTarget as HTMLElement, si = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(si));
    b.textContent = si ? 'Cerrar puertas' : 'Abrir puertas';
    escena?.abrir(si);
});
function verEjemplo() {
    if (tocado && !confirm('El ejemplo reemplaza lo que llevas armado. ¿Continuar?')) return;
    P = leerProyecto(JSON.parse(JSON.stringify(COCINA_EJEMPLO)))!;
    P.colorCasco = 'Blanco';
    actual = 1; activo = null; avisoMuro = null;
    tocado = false;
    calcular(); pintarMesa(); pintarCuentas();
    $<HTMLButtonElement>('[data-ver="3d"]').click();
    pintarVista(true);
    $('#panel').scrollIntoView();
}
$('[data-ejemplo]').addEventListener('click', verEjemplo);
new ResizeObserver(() => { if (ver === 'alzado') pintarVista(); }).observe($('[data-lienzo]'));

calcular();
pintarMesa();
pintarServicios();
pintarVista();
pintarCuentas();
cargarTarifa().then(t => { tarifa = t; if (t) { calcular(); pintarCuentas(); } });
contarVisita('fabricantes');
