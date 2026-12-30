/**
 * Motor de despiece para el servicio a fabricantes.
 *
 * Son las reglas de armado de Mono Atelier (mono-forge/CLAUDE.md) escritas para
 * correr en el navegador: el sitio despieza una cocina al momento, sin servidor
 * y sin ningún modelo de IA.
 *
 * Cada pieza nace como una CAJA en el espacio (dónde va y cuánto ocupa) y de
 * esa caja salen su largo, su ancho y su espesor. El modelo 3D y la lista de
 * corte son el mismo dato, así que no pueden contradecirse: si dos piezas se
 * encimaran en el dibujo, la prueba del motor falla (prueba-fabrica.mjs).
 *
 * Todo en milímetros. En cada mueble: x a lo largo del muro, y del muro hacia
 * el cuarto, z hacia arriba.
 */

// ── constantes del taller (las de mono_forge/constants.py) ────────────────
export const T = 15;                    // tablero de casco
export const T_FONDO = 3;
export const ZOCLO = 100;
export const ZOCLO_RETRANQUEO = 60;
export const ALTO_BASE = 900;           // piso → tope del mueble, sin cubierta
export const PROF_BASE = 600;
export const PROF_AEREO = 350;
export const GAP = 3;                   // luz entre frentes
export const MAX_SIN_DIVISOR = 900;
export const TIRA = 100;
export const TIRA_TARJA = 80;
export const RIEL = 120;
export const HOLGURA_CORREDERA = 13;
export const CAJA_MENOS_FRENTE = 70;
export const GOLA_HUECO = 45;           // catalog/golas.csv, GOL-ALU-C-45
export const LED_W_M = 14.4;
export const ALTURA_AEREO = 1500;       // piso → abajo de la primera fila de alacenas
const CORREDERAS = [300, 350, 400, 450, 500];

export const HOJA_LARGO = 2440;
export const HOJA_ANCHO = 1220;

export type Apertura = 'jaladera' | 'gola' | 'push';
/** casco = interiores; frente = lo que se ve; frente2 = segundo color; fondo = 3 mm */
export type Material = 'casco' | 'frente' | 'frente2' | 'fondo';

export interface Barreno { tipo: 'cazoleta' | 'soporte'; /** mm desde el canto de abajo, sobre el largo */ u: number; /** mm sobre el ancho */ v: number; d: number }
export interface Calado { u: number; v: number; largo: number; ancho: number }

export interface Pieza {
    mueble: string;
    nombre: string;
    material: Material;
    largo: number;
    ancho: number;
    espesor: number;
    /** la veta corre a lo largo de la pieza y no se puede girar en la hoja */
    veta: boolean;
    /** cuántos cantos largos y cuántos cortos llevan cinta (0, 1 o 2) */
    cantoL: 0 | 1 | 2;
    cantoA: 0 | 1 | 2;
    barrenos: Barreno[];
    calados: Calado[];
    /** esquina más chica y tamaño, en el marco del mueble */
    caja: { x: number; y: number; z: number; sx: number; sy: number; sz: number };
    nota?: string;
}

export interface Herraje { clave: string; nombre: string; cantidad: number; unidad: 'pza' | 'par' | 'm' | 'jgo' }

export type TipoMueble =
    | 'base' | 'tarja' | 'cajonera' | 'especiero' | 'hueco' | 'relleno'
    | 'torre' | 'despensa' | 'refrigerador' | 'isla' | 'lavado'
    | 'alacena';

export interface Mueble {
    tipo: TipoMueble;
    ancho: number;
    /** torre, despensa, refrigerador y lavado */
    alto?: number;
    prof?: number;
    puertas?: number;
    cajones?: number;
    entrepanos?: number;
    /** despensa: alto de las puertas de abajo cuando va partida en dos */
    corte?: number;
    /** torre: altos de los nichos */
    horno?: number;
    micro?: number;
    /** refrigerador: alto del gabinete de arriba */
    gabinete?: number;
    /** el ancho no se mueve al ajustar al muro */
    fijo?: boolean;
}

export interface FilaAerea { alto: number; muebles: Mueble[]; frente2?: boolean }

export interface Muro {
    nombre: string;
    /** isla: no tiene muro ni plafón que llenar */
    isla?: boolean;
    largo: number;
    /** piso a plafón */
    alto: number;
    piso: Mueble[];
    /** de abajo hacia arriba; arrancan después del último mueble alto del inicio */
    aereos: FilaAerea[];
    alturaAereo?: number;
    /** cierra con tablero lo que falte hasta el plafón */
    cenefa: boolean;
    /** qué costados de la corrida quedan a la vista: se cortan del color de los frentes */
    costados?: { izq?: boolean; der?: boolean };
    /** dónde va en la planta: esquina de arranque y giro. Sin esto se acomoda solo */
    planta?: { x: number; y: number; giro: 0 | 90 | 180 | 270 };
}

export interface Proyecto {
    nombre: string;
    apertura: Apertura;
    led: boolean;
    /** grosor de puertas y frentes */
    espFrente: 15 | 18 | 19;
    /** nombres comerciales, en palabras de quien pide */
    colorCasco?: string;
    colorFrente?: string;
    colorFrente2?: string;
    /** el tablero de los frentes tiene veta */
    veta: boolean;
    muros: Muro[];
}

/** Un mueble ya resuelto y puesto en su muro. */
export interface Armado {
    id: string;
    muro: number;
    mueble: Mueble;
    x: number;
    z: number;
    alto: number;
    prof: number;
    piezas: Pieza[];
    herrajes: Herraje[];
    notas: string[];
}

export interface Resultado { armados: Armado[]; piezas: Pieza[]; herrajes: Herraje[]; avisos: string[] }

export const NOMBRE_MUEBLE: Record<TipoMueble, string> = {
    base: 'Mueble bajo', tarja: 'Mueble de tarja', cajonera: 'Cajonera', especiero: 'Especiero extraíble',
    hueco: 'Hueco libre', relleno: 'Relleno', torre: 'Torre de hornos', despensa: 'Despensa',
    refrigerador: 'Nicho de refrigerador', isla: 'Isla', lavado: 'Cierre de área de lavado', alacena: 'Alacena',
};

/** Anchos que se pueden construir. El divisor entra solo arriba de 900. */
export const ANCHOS: Record<TipoMueble, [number, number]> = {
    base: [300, 1200], tarja: [600, 1200], cajonera: [300, 900], especiero: [150, 300],
    hueco: [100, 1500], relleno: [20, 200], torre: [600, 760], despensa: [300, 1200],
    refrigerador: [700, 1200], isla: [700, 900], lavado: [700, 2400], alacena: [250, 1200],
};
export const ES_ALTO = new Set<TipoMueble>(['torre', 'despensa', 'refrigerador', 'lavado']);

const r1 = (n: number) => Math.round(n * 10) / 10;

export function bisagras(alto: number): number {
    return alto < 900 ? 2 : alto < 1600 ? 3 : alto < 2000 ? 4 : 5;
}
export function corredera(prof: number, espFrente: number): number {
    const c = CORREDERAS.filter(n => n <= prof - espFrente - 25);
    if (!c.length) throw new Error(`Un cajón necesita más fondo: ${prof} mm no admite ninguna corredera estándar.`);
    return c[c.length - 1];
}
/** Cuántas puertas pide un ancho si nadie lo dijo. */
export const puertasPara = (ancho: number) => (ancho > 600 ? 2 : 1);

// ── constructor de un mueble ──────────────────────────────────────────────

type Eje = 'x' | 'y' | 'z';

class Obra {
    piezas: Pieza[] = [];
    herrajes: Herraje[] = [];
    notas: string[] = [];
    constructor(public id: string, public p: Proyecto) {}

    /** Una pieza a partir de su caja. `largo` es el eje sobre el que corre su largo. */
    pieza(nombre: string, material: Material, x: number, y: number, z: number, sx: number, sy: number, sz: number,
          largo: Eje, cantoL: 0 | 1 | 2 = 0, cantoA: 0 | 1 | 2 = 0, veta = false): Pieza {
        const lado: Record<Eje, number> = { x: sx, y: sy, z: sz };
        const ejes: Eje[] = ['x', 'y', 'z'];
        const canto = ejes.reduce((a, b) => (lado[b] < lado[a] ? b : a));
        const otro = ejes.find(e => e !== canto && e !== largo)!;
        const pz: Pieza = {
            mueble: this.id, nombre, material,
            largo: r1(lado[largo]), ancho: r1(lado[otro]), espesor: r1(lado[canto]),
            veta, cantoL, cantoA, barrenos: [], calados: [],
            caja: { x, y, z, sx, sy, sz },
        };
        if (!(pz.largo > 0 && pz.ancho > 0 && pz.espesor > 0)) {
            throw new Error(`${this.id}: con esas medidas "${nombre}" queda en ${pz.largo} × ${pz.ancho} mm.`);
        }
        this.piezas.push(pz);
        return pz;
    }
    herraje(clave: string, nombre: string, cantidad: number, unidad: Herraje['unidad'] = 'pza') {
        if (cantidad > 0) this.herrajes.push({ clave, nombre, cantidad, unidad });
    }

    /** Una fila de puertas que cubre de x0 a x1 y de z0 a z1. */
    puertas(n: number, x0: number, x1: number, y: number, z0: number, z1: number, opc: {
        material?: Material; nombre?: string; divisor?: boolean; golaVertical?: boolean; sinGola?: boolean;
    } = {}): Pieza[] {
        const e = this.p.espFrente, gola = this.p.apertura === 'gola' && !opc.sinGola;
        // gola horizontal: el frente pierde el alto del hueco; vertical: entre las puertas
        const alto = z1 - z0 - GAP - (gola && !opc.golaVertical ? GOLA_HUECO : 0);
        // la luz de 3 mm es de toda la fila y se reparte entre orillas y puertas
        const luz = GAP / (n + 1);
        const menos = gola && opc.golaVertical ? (n === 1 ? GOLA_HUECO : GOLA_HUECO / 2) : 0;
        const paso = (x1 - x0 - GAP) / n, ancho = paso - menos;
        const nb = bisagras(alto), hechas: Pieza[] = [];
        for (let i = 0; i < n; i++) {
            const izquierda = n === 1 || i % 2 === 0;    // de qué lado van las bisagras
            const x = x0 + luz * (i + 1) + i * paso + (izquierda ? 0 : menos);
            const pz = this.pieza(`${opc.nombre ?? 'puerta'}${n > 1 ? ` ${i + 1}` : ''}`, opc.material ?? 'frente',
                x, y, z0 + GAP / 2, ancho, e, alto, 'z', 2, 2, this.p.veta);
            for (let k = 0; k < nb; k++) {
                pz.barrenos.push({ tipo: 'cazoleta', d: 35, u: r1(100 + k * (alto - 200) / (nb - 1)), v: izquierda ? 21.5 : r1(ancho - 21.5) });
            }
            hechas.push(pz);
        }
        const tipo = opc.divisor && n >= 2 ? 'semicurva' : 'recta';
        this.herraje(`BIS-${tipo}`, `Bisagra de cazoleta 35 mm ${tipo}`, nb * n);
        this.apertura(n, gola ? (opc.golaVertical ? alto * Math.ceil(n / 2) : x1 - x0) : 0, !!opc.sinGola);
        return hechas;
    }
    apertura(frentes: number, mmGola: number, sinGola = false) {
        if (this.p.apertura === 'gola' && !sinGola) this.herraje('GOLA', 'Perfil gola de aluminio', r1(mmGola / 1000), 'm');
        else if (this.p.apertura === 'jaladera') this.herraje('JALADERA', 'Jaladera', frentes);
        else this.herraje('PUSH', 'Expulsor push', frentes);
    }
    tornillos(uniones: number) {
        this.herraje('MINIFIX', 'Minifix con tarugo', uniones, 'jgo');
        this.herraje('TOR-45', 'Tornillo 3.5 × 45', Math.max(8, uniones));
    }
    entrepanos(n: number, x0: number, x1: number, prof: number, z0: number, z1: number, nombre = 'entrepaño') {
        const luz = (z1 - z0 - n * T) / (n + 1);
        if (n > 0 && luz < 90) throw new Error(`${this.id}: no caben ${n} entrepaños en ${Math.round(z1 - z0)} mm.`);
        for (let i = 0; i < n; i++) {
            this.pieza(`${nombre}${n > 1 ? ` ${i + 1}` : ''}`, 'casco', x0 + 1, 0, z0 + luz * (i + 1) + T * i,
                x1 - x0 - 2, prof - 20, T, 'x', 1);
        }
        this.herraje('SOPORTE', 'Soporte de entrepaño 5 mm', n * 4);
    }
    /** Barrenos de sistema 32 para que el entrepaño suba o baje: 3 alturas por entrepaño. */
    sistema32(laterales: Pieza[], n: number, prof: number, z0: number, z1: number) {
        for (const l of laterales) {
            const luz = (z1 - z0) / (n + 1);
            for (let i = 1; i <= n; i++) for (const d of [-32, 0, 32]) for (const v of [37, prof - 60]) {
                l.barrenos.push({ tipo: 'soporte', d: 5, u: r1(z0 - l.caja.z + luz * i + d), v });
            }
        }
    }
    vanos(ancho: number, divisor: boolean): [number, number][] {
        if (!divisor) return [[T, ancho - T]];
        const libre = (ancho - 3 * T) / 2;
        return [[T, T + libre], [2 * T + libre, ancho - T]];
    }

    /** Casco APOYADO: la base corre a todo el ancho y los laterales descansan sobre ella. */
    cascoApoyado(ancho: number, prof: number, alto: number, opc: { tira?: number; techo?: boolean } = {}) {
        const zl = ZOCLO + T, hl = alto - zl, tira = opc.tira ?? TIRA;
        this.pieza('base', 'casco', 0, 0, ZOCLO, ancho, prof, T, 'x', 1);
        const laterales = [
            this.pieza('lateral izquierdo', 'casco', 0, 0, zl, T, prof, hl, 'z', 1),
            this.pieza('lateral derecho', 'casco', ancho - T, 0, zl, T, prof, hl, 'z', 1),
        ];
        const divisor = ancho > MAX_SIN_DIVISOR;
        const libre = ancho - 2 * T;
        if (opc.techo) {
            this.pieza('techo', 'casco', T, 0, alto - T, libre, prof, T, 'x', 1);
        } else {
            this.pieza('refuerzo superior frente', 'casco', T, prof - tira, alto - T, libre, tira, T, 'x', 1);
            this.pieza('refuerzo superior trasero', 'casco', T, 0, alto - T, libre, tira, T, 'x');
        }
        if (divisor) {
            // va entre la base y el refuerzo de arriba, y se recorta donde pasa la tira trasera
            const [v] = this.vanos(ancho, true);
            const d = this.pieza('divisor', 'casco', v[1], T, zl, T, prof - T, hl - T, 'z', 1);
            laterales.push(d);
        }
        this.pieza('refuerzo posterior', 'casco', T, 0, zl, libre, T, tira, 'x');
        this.pieza('zoclo', 'frente', 0, prof - ZOCLO_RETRANQUEO - this.p.espFrente, 0, ancho, this.p.espFrente, ZOCLO, 'x', 1, 0, this.p.veta);
        this.pieza('fondo', 'fondo', 0, -T_FONDO, ZOCLO, ancho, T_FONDO, alto - ZOCLO, 'z');
        this.herraje('PATA', 'Pata niveladora 100 mm', divisor ? 5 : 4);
        this.tornillos(8 + (divisor ? 4 : 0));
        return { laterales, divisor, vanos: this.vanos(ancho, divisor) };
    }

    /** Casco COLGADO: techo y piso capturados entre laterales completos. */
    cascoColgado(ancho: number, prof: number, alto: number, z = 0) {
        const libre = ancho - 2 * T, divisor = ancho > MAX_SIN_DIVISOR;
        const laterales = [
            this.pieza('lateral izquierdo', 'casco', 0, 0, z, T, prof, alto, 'z', 1),
            this.pieza('lateral derecho', 'casco', ancho - T, 0, z, T, prof, alto, 'z', 1),
        ];
        this.pieza('techo', 'casco', T, 0, z + alto - T, libre, prof, T, 'x', 1);
        this.pieza('piso', 'casco', T, 0, z, libre, prof, T, 'x', 1);
        this.pieza('riel colgador', 'casco', T, 0, z + alto - T - RIEL, libre, T, RIEL, 'x');
        if (divisor) {
            const [v] = this.vanos(ancho, true);
            laterales.push(this.pieza('divisor', 'casco', v[1], T, z + T, T, prof - T, alto - 2 * T, 'z', 1));
        }
        this.pieza('fondo', 'fondo', 0, -T_FONDO, z, ancho, T_FONDO, alto, 'z');
        this.tornillos(8);
        return { laterales, divisor, vanos: this.vanos(ancho, divisor) };
    }

    cajones(altos: number[], ancho: number, prof: number, z0 = ZOCLO) {
        const e = this.p.espFrente, cor = corredera(prof, e);
        const cajaAncho = ancho - 2 * T - 2 * HOLGURA_CORREDERA, x = T + HOLGURA_CORREDERA, y = prof - cor;
        const gola = this.p.apertura === 'gola' ? GOLA_HUECO : 0;
        let z = z0;
        altos.forEach((alto, i) => {
            const n = i + 1, h = alto - CAJA_MENOS_FRENTE, zc = z + CAJA_MENOS_FRENTE / 2;
            if (h < 60) throw new Error(`${this.id}: un frente de ${Math.round(alto)} mm no deja caja de cajón.`);
            this.pieza(`cajón ${n} lateral izquierdo`, 'casco', x, y, zc, T, cor, h, 'y', 1, 1);
            this.pieza(`cajón ${n} lateral derecho`, 'casco', x + cajaAncho - T, y, zc, T, cor, h, 'y', 1, 1);
            this.pieza(`cajón ${n} frente de caja`, 'casco', x + T, prof - T, zc, cajaAncho - 2 * T, T, h, 'x', 1);
            this.pieza(`cajón ${n} trasera`, 'casco', x + T, y, zc, cajaAncho - 2 * T, T, h, 'x', 1);
            this.pieza(`cajón ${n} fondo`, 'casco', x + T, y + T, zc, cajaAncho - 2 * T, cor - 2 * T, T, 'x');
            this.pieza(`cajón ${n} frente`, 'frente', GAP / 2, prof, z + GAP / 2, ancho - GAP, e, alto - GAP - gola, 'z', 2, 2, this.p.veta);
            z += alto;
        });
        this.herraje(`COR-${cor}`, `Corredera de extensión ${cor} mm`, altos.length, 'par');
        this.herraje('TOR-16', 'Tornillo 3.5 × 16', altos.length * 12);
        this.apertura(altos.length, ancho * altos.length);
    }
}

/** Alturas de frentes: los de arriba más bajos cuando hay lugar para ollas abajo. */
export function altosCajones(n: number, total = ALTO_BASE - ZOCLO): number[] {
    if (n === 3) { const a = 200, b = Math.round((total - a) / 2); return [total - a - b, b, a]; }
    const b = Math.floor(total / n);
    return Array.from({ length: n }, (_, i) => (i === 0 ? total - b * (n - 1) : b));
}

function construir(id: string, m: Mueble, p: Proyecto, alto: number, prof: number, frente2: boolean): Obra {
    const o = new Obra(id, p), e = p.espFrente, a = m.ancho;
    const n = m.puertas ?? puertasPara(a);
    switch (m.tipo) {
        case 'hueco': break;
        case 'relleno':
            o.pieza('relleno', 'frente', 0, prof, ZOCLO, a, e, alto - ZOCLO, 'z', 2, 0, p.veta);
            break;
        case 'base': case 'tarja': {
            const tarja = m.tipo === 'tarja';
            const c = o.cascoApoyado(a, prof, ALTO_BASE, { tira: tarja ? TIRA_TARJA : TIRA });
            const ent = tarja ? 0 : m.entrepanos ?? 1;
            for (const [x0, x1] of c.vanos) o.entrepanos(ent, x0, x1, prof, ZOCLO + T + TIRA, ALTO_BASE - T);
            if (ent) o.sistema32(c.laterales, ent, prof, ZOCLO + T + TIRA, ALTO_BASE - T);
            o.puertas(n, 0, a, prof, ZOCLO, ALTO_BASE, { divisor: c.divisor });
            if (tarja) o.notas.push('Sin entrepaño y con refuerzos de 80 mm para librar el tazón. El recorte de la tarja va en la cubierta.');
            break;
        }
        case 'especiero': {
            o.cascoApoyado(a, prof, ALTO_BASE);
            const gola = p.apertura === 'gola' ? GOLA_HUECO : 0;
            o.pieza('frente', 'frente', GAP / 2, prof, ZOCLO + GAP / 2, a - GAP, e, ALTO_BASE - ZOCLO - GAP - gola, 'z', 2, 2, p.veta);
            o.herraje('ESPECIERO', `Canastilla extraíble para mueble de ${Math.round(a)} mm`, 1, 'jgo');
            o.apertura(1, a);
            o.notas.push(`La canastilla debe caber en ${Math.round(a - 2 * T)} mm libres: confirma el modelo antes de cortar.`);
            break;
        }
        case 'cajonera': {
            o.cascoApoyado(a, prof, ALTO_BASE);
            o.cajones(altosCajones(m.cajones ?? 3), a, prof);
            break;
        }
        case 'alacena': {
            const c = o.cascoColgado(a, prof, alto);
            const ent = m.entrepanos ?? (alto >= 550 ? 1 : 0);
            for (const [x0, x1] of c.vanos) o.entrepanos(ent, x0, x1, prof, T, alto - T - RIEL);
            if (ent) o.sistema32(c.laterales, ent, prof, T, alto - T - RIEL);
            // con gola el hueco va abajo: la puerta sube
            const ps = o.puertas(n, 0, a, prof, 0, alto, { divisor: c.divisor, material: frente2 ? 'frente2' : 'frente' });
            if (p.apertura === 'gola') for (const q of ps) q.caja.z += GOLA_HUECO;
            break;
        }
        case 'despensa': {
            const c = o.cascoApoyado(a, prof, alto, { techo: true });
            const z0 = ZOCLO + T, z1 = alto - T, vert = { divisor: c.divisor, golaVertical: true };
            if (m.corte) {
                // entrepaño fijo a la altura del corte: ahí se separan las puertas
                const zf = m.corte - T / 2, arriba = m.entrepanos ?? 1;
                for (const [x0, x1] of c.vanos) {
                    o.pieza('entrepaño fijo', 'casco', x0, T, zf, x1 - x0, prof - T, T, 'x', 1);
                    o.entrepanos(arriba, x0, x1, prof, zf + T, z1, 'entrepaño de arriba');
                    o.entrepanos(1, x0, x1, prof, z0 + TIRA, zf, 'entrepaño de abajo');
                }
                o.sistema32(c.laterales, arriba, prof, zf + T, z1);
                o.sistema32(c.laterales, 1, prof, z0 + TIRA, zf);
                o.puertas(n, 0, a, prof, ZOCLO, m.corte, { ...vert, nombre: 'puerta de abajo' });
                o.puertas(n, 0, a, prof, m.corte, alto, { ...vert, nombre: 'puerta de arriba' });
            } else {
                const ent = m.entrepanos ?? 4;
                for (const [x0, x1] of c.vanos) o.entrepanos(ent, x0, x1, prof, z0 + TIRA, z1);
                o.sistema32(c.laterales, ent, prof, z0 + TIRA, z1);
                o.puertas(n, 0, a, prof, ZOCLO, alto, vert);
            }
            break;
        }
        case 'torre': {
            const horno = m.horno ?? 600, micro = m.micro ?? 400;
            o.cascoApoyado(a, prof, alto, { techo: true });
            const abajo = 800, sobra = alto - T - (abajo + T + horno + T + (micro ? micro + T : 0));
            if (sobra < 150) throw new Error(`${id}: con hornos de ${horno} y ${micro} mm la torre necesita más alto.`);
            let z = abajo;
            o.pieza('entrepaño fijo de horno', 'casco', T, T, z, a - 2 * T, prof - T, T, 'x', 1);
            z += T + horno;
            o.pieza(micro ? 'entrepaño fijo de microondas' : 'entrepaño fijo de arriba', 'casco', T, T, z, a - 2 * T, prof - T, T, 'x', 1);
            z += T;
            if (micro) {
                z += micro;
                o.pieza('entrepaño fijo de arriba', 'casco', T, T, z, a - 2 * T, prof - T, T, 'x', 1);
                z += T;
            }
            o.puertas(n, 0, a, prof, ZOCLO, abajo + T, { nombre: 'puerta de abajo' });
            o.puertas(n, 0, a, prof, z - T, alto, { nombre: 'puerta de arriba', sinGola: true });
            if (p.apertura === 'gola') o.herraje('PUSH', 'Expulsor push', n);
            o.notas.push(`Nichos de ${horno} mm${micro ? ` y ${micro} mm` : ''} de alto por ${Math.round(a - 2 * T)} mm libres: revisa la ficha de tus aparatos y deja su ventilación.`);
            break;
        }
        case 'refrigerador': {
            const g = m.gabinete ?? 300, zg = alto - g;
            o.pieza('costado izquierdo', 'frente', 0, 0, 0, e, prof, alto, 'z', 1, 0, p.veta);
            o.pieza('costado derecho', 'frente', a - e, 0, 0, e, prof, alto, 'z', 1, 0, p.veta);
            const x0 = e, x1 = a - e, w = x1 - x0;
            o.pieza('techo', 'casco', x0, 0, alto - T, w, prof, T, 'x', 1);
            o.pieza('piso', 'casco', x0, 0, zg, w, prof, T, 'x', 1);
            o.pieza('riel colgador', 'casco', x0, 0, alto - T - TIRA, w, T, TIRA, 'x');
            o.pieza('fondo', 'fondo', 0, -T_FONDO, zg, a, T_FONDO, g, 'x');
            o.puertas(n, 0, a, prof, zg, alto, { sinGola: true });
            if (p.apertura === 'gola') o.herraje('PUSH', 'Expulsor push', n);
            o.tornillos(8);
            o.notas.push(`Queda un hueco de ${Math.round(w)} mm de ancho por ${Math.round(zg)} mm de alto para el refrigerador.`);
            break;
        }
        case 'isla': {
            // cajonera en una cabecera, respaldo a lo largo y costado en la otra
            const largo = prof, y0 = largo - PROF_BASE;
            o.cascoApoyado(a, PROF_BASE, ALTO_BASE);
            o.cajones(altosCajones(m.cajones ?? 3), a, PROF_BASE);
            for (const q of o.piezas) q.caja.y += y0;
            // tapas a la vista de la cajonera
            o.pieza('tapa izquierda', 'frente', -e, y0, 0, e, PROF_BASE + e, ALTO_BASE, 'z', 2, 0, p.veta);
            o.pieza('tapa derecha', 'frente', a, y0, 0, e, PROF_BASE + e, ALTO_BASE, 'z', 2, 0, p.veta);
            o.pieza('tapa trasera', 'frente', 0, y0 - T_FONDO - e, 0, a, e, ALTO_BASE, 'z', 0, 0, p.veta);
            o.pieza('respaldo', 'frente', 0, e, 0, e, y0 - T_FONDO - 2 * e, ALTO_BASE, 'y', 1, 0, p.veta);
            o.pieza('costado', 'frente', -e, 0, 0, a + 2 * e, e, ALTO_BASE, 'z', 2, 0, p.veta);
            o.pieza('travesaño de cubierta', 'frente', a - e, e, ALTO_BASE - TIRA, e, y0 - T_FONDO - 2 * e, TIRA, 'y', 1, 0, p.veta);
            o.tornillos(12);
            break;
        }
        case 'lavado': {
            // puertas al frente con rejilla cortada arriba, y un costado fijo
            const np = m.puertas ?? (a > 1200 ? 4 : 2), poste = 100;
            o.pieza('costado fijo', 'frente', 0, 0, 0, e, prof, alto, 'z', 1, 0, p.veta);
            o.pieza('poste derecho', 'frente', a - e, prof - poste, 0, e, poste, alto, 'z', 1, 0, p.veta);
            o.pieza('travesaño', 'frente', e, prof - poste, alto - e, a - 2 * e, poste, e, 'x', 1, 0, p.veta);
            if (np > 2) o.pieza('poste central', 'frente', a / 2 - e / 2, prof - poste, 0, e, poste, alto - e, 'z', 1, 0, p.veta);
            for (const q of o.puertas(np, 0, a, prof, 20, alto, { nombre: 'puerta ventilada', golaVertical: true })) {
                for (let i = 0; i < 6; i++) q.calados.push({ u: q.largo - 120 - i * 40, v: 60, largo: 12, ancho: q.ancho - 120 });
            }
            o.tornillos(8);
            break;
        }
    }
    if (p.led && (m.tipo === 'alacena' || m.tipo === 'despensa')) {
        o.herraje('LED', 'Tira LED con perfil y difusor', r1((a - 40) / 1000), 'm');
    }
    return o;
}

// ── un proyecto completo ──────────────────────────────────────────────────

export function resolver(p: Proyecto): Resultado {
    const armados: Armado[] = [], avisos: string[] = [];
    p.muros.forEach((muro, im) => {
        const letra = String.fromCharCode(65 + im);
        const poner = (id: string, m: Mueble, x: number, z: number, alto: number, prof: number, f2 = false) => {
            const [min, max] = ANCHOS[m.tipo];
            if (m.ancho < min - 0.5 || m.ancho > max + 0.5) {
                throw new Error(`${id} (${NOMBRE_MUEBLE[m.tipo].toLowerCase()}): el ancho va de ${min} a ${max} mm y tiene ${Math.round(m.ancho)}.`);
            }
            const o = construir(id, m, p, alto, prof, f2);
            armados.push({ id, muro: im, mueble: m, x, z, alto, prof, piezas: o.piezas, herrajes: o.herrajes, notas: o.notas });
        };

        let x = 0, inicioAereo = 0, enAltos = true;
        const altoTorre = altoDeAltos(muro);
        muro.piso.forEach((m, i) => {
            const alto = ES_ALTO.has(m.tipo) ? m.alto ?? altoTorre : m.tipo === 'relleno' && enAltos && i > 0 ? altoTorre : ALTO_BASE;
            const prof = m.prof ?? (m.tipo === 'isla' ? 2000 : PROF_BASE);
            if (!muro.isla && alto > muro.alto) avisos.push(`${muro.nombre}: hay un mueble de ${Math.round(alto)} mm y el plafón está a ${Math.round(muro.alto)} mm.`);
            poner(`${letra}${i + 1}`, m, x, 0, alto, prof);
            x += m.ancho;
            if (ES_ALTO.has(m.tipo) && enAltos) inicioAereo = x; else enAltos = false;
        });
        if (x > muro.largo + 0.5) avisos.push(`${muro.nombre}: los muebles suman ${Math.round(x)} mm y el espacio mide ${Math.round(muro.largo)}.`);
        else if (!muro.isla && muro.piso.length && x < muro.largo - 0.5) avisos.push(`${muro.nombre}: sobran ${Math.round(muro.largo - x)} mm sin mueble.`);

        let z = muro.alturaAereo ?? ALTURA_AEREO;
        muro.aereos.forEach((fila, f) => {
            let xa = inicioAereo;
            fila.muebles.forEach((m, i) => {
                poner(`${letra}${String.fromCharCode(97 + f)}${i + 1}`, m, xa, z, fila.alto, m.prof ?? PROF_AEREO, fila.frente2);
                xa += m.ancho;
            });
            if (xa > muro.largo + 0.5) avisos.push(`${muro.nombre}: las alacenas suman ${Math.round(xa)} mm y el espacio mide ${Math.round(muro.largo)}.`);
            z += fila.alto;
        });
        if (muro.aereos.length && z > muro.alto + 0.5) avisos.push(`${muro.nombre}: las alacenas llegan a ${Math.round(z)} mm y el plafón está a ${Math.round(muro.alto)} mm.`);

        // costados a la vista: los que se marcaron y los de un mueble alto junto a uno bajo
        const filas = [armados.filter(a => a.muro === im && a.z === 0), ...muro.aereos.map((_, f) => armados.filter(a => a.muro === im && a.id.startsWith(`${letra}${String.fromCharCode(97 + f)}`)))];
        for (const fila of filas) fila.forEach((a, i) => {
            const antes = fila[i - 1], despues = fila[i + 1];
            const seVe = { izquierdo: antes ? antes.alto < a.alto - 1 : muro.costados?.izq, derecho: despues ? despues.alto < a.alto - 1 : muro.costados?.der };
            for (const q of a.piezas) if ((q.nombre === 'lateral izquierdo' && seVe.izquierdo) || (q.nombre === 'lateral derecho' && seVe.derecho)) {
                q.material = 'frente';
                q.veta = p.veta;
                q.nota = 'a la vista';
            }
        });

        // cenefa: una para los muebles altos y otra para las alacenas
        if (muro.cenefa && !muro.isla) {
            const tapar = (id: string, x0: number, ancho: number, desde: number, prof: number) => {
                const falta = muro.alto - desde;
                if (ancho <= 0 || falta < 15) return;
                const o = new Obra(id, p), tramos = Math.ceil(ancho / 2400);
                for (let i = 0; i < tramos; i++) {
                    o.pieza(`cenefa${tramos > 1 ? ` ${i + 1}` : ''}`, 'frente', (ancho / tramos) * i, prof, 0, ancho / tramos, p.espFrente, falta, 'x', 1, 0, p.veta);
                }
                armados.push({ id, muro: im, mueble: { tipo: 'relleno', ancho }, x: x0, z: desde, alto: falta, prof, piezas: o.piezas, herrajes: [], notas: [] });
            };
            const altos = armados.filter(a => a.muro === im && ES_ALTO.has(a.mueble.tipo));
            let i = 0;
            // tramos seguidos de la misma altura llevan una sola cenefa
            while (i < altos.length) {
                let j = i;
                while (j + 1 < altos.length && altos[j + 1].alto === altos[i].alto && Math.abs(altos[j + 1].x - altos[j].x - altos[j].mueble.ancho) < 1) j++;
                tapar(`${letra}-cenefa${i ? i + 1 : ''}`, altos[i].x, altos[j].x + altos[j].mueble.ancho - altos[i].x, altos[i].alto, altos[i].prof);
                i = j + 1;
            }
            const ultima = muro.aereos[muro.aereos.length - 1];
            if (ultima?.muebles.length) tapar(`${letra}-cenefa-alacenas`, inicioAereo, ultima.muebles.reduce((s, m) => s + m.ancho, 0), z, PROF_AEREO);
        }
    });

    const piezas = armados.flatMap(a => a.piezas);
    for (const q of piezas) {
        if (q.largo > HOJA_LARGO - 10 || q.ancho > HOJA_ANCHO - 10) {
            avisos.push(`${q.mueble}, ${q.nombre}: mide ${q.largo} × ${q.ancho} mm y no sale de una hoja de ${HOJA_LARGO} × ${HOJA_ANCHO}.`);
        }
    }
    const suma = new Map<string, Herraje>();
    for (const h of armados.flatMap(a => a.herrajes)) {
        const ya = suma.get(h.clave);
        if (ya) ya.cantidad = r1(ya.cantidad + h.cantidad); else suma.set(h.clave, { ...h });
    }
    const led = suma.get('LED');
    if (led) suma.set('FUENTE', { clave: 'FUENTE', nombre: `Fuente LED de ${Math.ceil(led.cantidad * LED_W_M * 1.25 / 10) * 10} W o más`, cantidad: 1, unidad: 'pza' });
    return { armados, piezas, herrajes: [...suma.values()], avisos };
}

/** Los muebles altos llegan a 2100 o a lo que deje el plafón. */
export function altoDeAltos(muro: Pick<Muro, 'alto'>): number {
    return Math.min(2100, Math.floor((muro.alto - 20) / 10) * 10);
}

/** Metros de cinta de una pieza. */
export const cantoDe = (q: Pieza) => (q.largo * q.cantoL + q.ancho * q.cantoA) / 1000;
/** Los muebles que se diseñan (los huecos, rellenos y cenefas no cuentan). */
export const mueblesDe = (r: Resultado) => r.armados.filter(a => a.mueble.tipo !== 'hueco' && a.mueble.tipo !== 'relleno');
/** Metros de cubierta: se cotiza con el marmolero, no se corta aquí. */
export const cubiertaDe = (r: Resultado) => r.armados
    .filter(a => ['base', 'tarja', 'cajonera', 'especiero'].includes(a.mueble.tipo)).reduce((s, a) => s + a.mueble.ancho, 0) / 1000;
