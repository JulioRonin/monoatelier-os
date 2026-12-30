/**
 * Lo que cambia de un proyecto a otro: qué se le pregunta a una cocina, a un
 * closet, a un baño… y qué de eso NO entra en el precio básico.
 *
 * Es la única lista: la usan el formulario, el resumen de WhatsApp, la cuenta
 * del cliente y la pantalla Solicitudes. Para agregar una opción basta
 * escribirla aquí. No se debe cambiar el `valor` de una que ya se usó: es lo
 * que quedó guardado en las solicitudes.
 */

export type Detalles = Record<string, string | string[]>;

interface Opcion {
    valor: string;
    nombre: string;
    /** no está en el precio básico: con qué palabras se le avisa al cliente */
    aparte?: string;
}
export interface Grupo {
    clave: string;
    pregunta: string;
    /** etiqueta corta para resúmenes */
    corto: string;
    /** se pueden elegir varias */
    varias?: boolean;
    opciones: Opcion[];
}

const LUZ: Opcion = { valor: 'luz', nombre: 'Luz integrada', aparte: 'luz integrada' };
const CRISTAL: Opcion = { valor: 'cristal', nombre: 'Gabinetes con cristal', aparte: 'gabinetes con cristal' };

const HERRAJES: Grupo = {
    clave: 'herrajes', pregunta: 'Herrajes', corto: 'Herrajes', opciones: [
        { valor: 'comunes', nombre: 'Comunes' },
        { valor: 'cierre_lento', nombre: 'Cierre lento', aparte: 'herrajes de cierre lento' },
    ],
};
const JALADERAS: Grupo = {
    clave: 'jaladeras', pregunta: 'Para abrir', corto: 'Jaladeras', opciones: [
        { valor: 'con', nombre: 'Con jaladeras' },
        { valor: 'sin', nombre: 'Sin jaladeras a la vista' },
    ],
};
const CUBIERTA: Grupo = {
    clave: 'cubierta', pregunta: 'Cubierta', corto: 'Cubierta', opciones: [
        { valor: 'cotizar', nombre: 'Quiero que la coticen', aparte: 'cubierta' },
        { valor: 'propia', nombre: 'Yo la consigo' },
    ],
};
const MATERIAL: Grupo = {
    clave: 'material', pregunta: 'Material', corto: 'Material', opciones: [
        { valor: 'mdf', nombre: 'MDF' },
        { valor: 'madera', nombre: 'Madera', aparte: 'madera' },
        { valor: 'por_definir', nombre: 'Aún no sé' },
    ],
};

export const GRUPOS: Record<string, Grupo[]> = {
    cocina: [
        { clave: 'forma', pregunta: 'Forma', corto: 'Forma', opciones: [
            { valor: 'lineal', nombre: 'Lineal' }, { valor: 'l', nombre: 'En L' }, { valor: 'u', nombre: 'En U' }] },
        { clave: 'lleva', pregunta: '¿Qué te gustaría que lleve?', corto: 'Lleva', varias: true, opciones: [
            { valor: 'isla', nombre: 'Isla', aparte: 'isla' },
            { valor: 'torre_horno', nombre: 'Torre para horno', aparte: 'torre para horno' },
            CRISTAL, LUZ] },
        CUBIERTA, HERRAJES, JALADERAS, MATERIAL,
    ],
    closet: [
        { clave: 'estilo', pregunta: 'Tipo de closet', corto: 'Tipo', opciones: [
            { valor: 'muro', nombre: 'De muro a muro' }, { valor: 'vestidor', nombre: 'Vestidor' }, { valor: 'modular', nombre: 'Modular' }] },
        { clave: 'fondo', pregunta: 'Fondo', corto: 'Fondo', opciones: [
            { valor: 'con', nombre: 'Con fondo' }, { valor: 'sin', nombre: 'Sin fondo, se ve el muro' }] },
        { clave: 'puertas', pregunta: 'Puertas', corto: 'Puertas', opciones: [
            { valor: 'abatibles', nombre: 'Abatibles' }, { valor: 'corredizas', nombre: 'Corredizas' }, { valor: 'sin', nombre: 'Abierto, sin puertas' }] },
        { clave: 'lleva', pregunta: '¿Qué te gustaría que lleve?', corto: 'Lleva', varias: true, opciones: [
            { valor: 'cajones', nombre: 'Cajonera' }, { valor: 'zapatera', nombre: 'Zapatera' },
            { valor: 'espejo', nombre: 'Espejo', aparte: 'espejo' }, LUZ] },
        HERRAJES, JALADERAS, MATERIAL,
    ],
    bano: [
        { clave: 'montaje', pregunta: 'Mueble de lavabo', corto: 'Mueble', opciones: [
            { valor: 'suspendido', nombre: 'Suspendido' }, { valor: 'piso', nombre: 'Apoyado en el piso' }] },
        { clave: 'lleva', pregunta: '¿Qué te gustaría que lleve?', corto: 'Lleva', varias: true, opciones: [
            { valor: 'torre', nombre: 'Torre de guardado', aparte: 'torre de guardado' },
            { valor: 'espejo', nombre: 'Espejo', aparte: 'espejo' }, LUZ] },
        CUBIERTA, HERRAJES, JALADERAS, MATERIAL,
    ],
    mueble: [
        { clave: 'pieza', pregunta: '¿Qué mueble es?', corto: 'Pieza', opciones: [
            { valor: 'tv', nombre: 'Centro de TV' }, { valor: 'librero', nombre: 'Librero' },
            { valor: 'escritorio', nombre: 'Escritorio' }, { valor: 'comedor', nombre: 'Comedor' },
            { valor: 'bar', nombre: 'Bar' }, { valor: 'recepcion', nombre: 'Recepción' }, { valor: 'otro', nombre: 'Otro' }] },
        { clave: 'lleva', pregunta: '¿Qué te gustaría que lleve?', corto: 'Lleva', varias: true, opciones: [
            { valor: 'cajones', nombre: 'Cajones' }, { valor: 'puertas', nombre: 'Puertas' },
            { valor: 'cristal', nombre: 'Cristal', aparte: 'cristal' }, LUZ] },
        HERRAJES, JALADERAS, MATERIAL,
    ],
    interiorismo: [
        { clave: 'espacios', pregunta: '¿Qué espacios incluye?', corto: 'Espacios', varias: true, opciones: [
            { valor: 'cocina', nombre: 'Cocina' }, { valor: 'closets', nombre: 'Closets' }, { valor: 'banos', nombre: 'Baños' },
            { valor: 'sala', nombre: 'Sala y comedor' }, { valor: 'oficina', nombre: 'Oficina o local' }] },
        { clave: 'servicio', pregunta: '¿Qué necesitas?', corto: 'Servicio', opciones: [
            { valor: 'diseno', nombre: 'Sólo el diseño' }, { valor: 'completo', nombre: 'Diseño y fabricación' }] },
        HERRAJES, MATERIAL,
    ],
};

/**
 * Qué cubre el precio básico que se anuncia. `incluye` es lo que el estudio
 * escribió en Precios → Estimador; si sólo dice "sin cubierta" no se repite.
 */
export function basicoDe(tipo: string, incluye: string | null): string {
    const extra = (incluye ?? '').trim().replace(/\.$/, '');
    const soloCubierta = /^(mueble )?sin cubierta$/i.test(extra);
    const sinCubierta = soloCubierta || tipo === 'cocina' || tipo === 'bano';
    return `Mueble en MDF con herrajes comunes${sinCubierta ? ', sin cubierta' : ''}.${extra && !soloCubierta ? ` ${extra}.` : ''}`;
}

const elegidas = (g: Grupo, d: Detalles | null | undefined): Opcion[] => {
    const v = d?.[g.clave];
    const valores = Array.isArray(v) ? v : [v];
    return g.opciones.filter(o => valores.includes(o.valor));
};

/** [["Forma", "En L"], ["Lleva", "Isla, Torre para horno"]…]. Ignora lo que no conoce. */
export function listaDetalles(tipo: string, d: Detalles | null | undefined): [string, string][] {
    return (GRUPOS[tipo] ?? [])
        .map((g): [string, string] => [g.corto, elegidas(g, d).map(o => o.nombre).join(', ')])
        .filter(([, v]) => v);
}

/** Lo elegido que no entra en el precio básico. La madera va por separado. */
export function aparteDe(tipo: string, d: Detalles | null | undefined): string[] {
    return (GRUPOS[tipo] ?? []).flatMap(g => elegidas(g, d)).flatMap(o => o.aparte && o.valor !== 'madera' ? [o.aparte] : []);
}

/** "isla, torre para horno y cubierta" */
export const enLista = (x: string[]) => x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} y ${x[x.length - 1]}`;
