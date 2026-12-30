/**
 * Lee un proyecto que viene de fuera (la base, el navegador) sin confiar en él:
 * lo arma de nuevo campo por campo, con topes. Lo que no se entiende se cae.
 */
import { ANCHOS, type Apertura, type FilaAerea, type Mueble, type Muro, type Proyecto, type TipoMueble } from './motor';

const num = (v: unknown, min: number, max: number, si: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : si;
const quiza = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? num(v, min, max, min) : undefined);
const entero = (v: unknown, min: number, max: number) => { const n = quiza(v, min, max); return n === undefined ? undefined : Math.round(n); };
const texto = (v: unknown, max = 60) => (typeof v === 'string' ? v.slice(0, max) : '');
const lista = (v: unknown, max: number): any[] => (Array.isArray(v) ? v.slice(0, max).filter(x => x && typeof x === 'object') : []);

function mueble(v: any): Mueble | null {
    if (typeof v.tipo !== 'string' || !Object.hasOwn(ANCHOS, v.tipo)) return null;
    const tipo = v.tipo as TipoMueble, [a, b] = ANCHOS[tipo];
    const m: Mueble = { tipo, ancho: num(v.ancho, a, b, a) };
    const o: Partial<Mueble> = {
        alto: quiza(v.alto, 700, 2400), prof: quiza(v.prof, tipo === 'alacena' ? 250 : tipo === 'isla' ? 700 : 300, tipo === 'isla' ? 3000 : 1200),
        puertas: entero(v.puertas, 1, 6), cajones: entero(v.cajones, 2, 5), entrepanos: entero(v.entrepanos, 0, 6),
        corte: quiza(v.corte, 500, 1500), horno: quiza(v.horno, 300, 800), micro: quiza(v.micro, 0, 600), gabinete: quiza(v.gabinete, 200, 900),
    };
    for (const [k, x] of Object.entries(o)) if (x !== undefined) (m as any)[k] = x;
    if (v.fijo === true) m.fijo = true;
    return m;
}
const muebles = (v: unknown) => lista(v, 20).map(mueble).filter((m): m is Mueble => !!m);

export function leerProyecto(v: any): Proyecto | null {
    if (!v || typeof v !== 'object') return null;
    const muros = lista(v.muros, 8).map((m, i): Muro => {
        const isla = m.isla === true, g = m.planta;
        return {
            nombre: texto(m.nombre) || `Muro ${i + 1}`, ...(isla ? { isla } : {}),
            largo: num(m.largo, 300, 12000, 3000), alto: num(m.alto, 900, 4000, 2400),
            piso: muebles(m.piso),
            aereos: lista(m.aereos, 3).map((f): FilaAerea => ({ alto: num(f.alto, 250, 1200, 700), muebles: muebles(f.muebles).filter(x => x.tipo === 'alacena'), ...(f.frente2 === true ? { frente2: true } : {}) })),
            ...(m.alturaAereo === undefined ? {} : { alturaAereo: num(m.alturaAereo, 1200, 1900, 1500) }),
            cenefa: m.cenefa !== false,
            ...(m.costados && typeof m.costados === 'object' ? { costados: { izq: m.costados.izq === true, der: m.costados.der === true } } : {}),
            ...(g && [0, 90, 180, 270].includes(g.giro) ? { planta: { x: num(g.x, -20000, 20000, 0), y: num(g.y, -20000, 20000, 0), giro: g.giro } } : {}),
        };
    });
    if (!muros.length) return null;
    return {
        nombre: texto(v.nombre, 80) || 'Proyecto',
        apertura: (['jaladera', 'gola', 'push'].includes(v.apertura) ? v.apertura : 'jaladera') as Apertura,
        led: v.led === true, espFrente: [15, 18, 19].includes(v.espFrente) ? v.espFrente : 15, veta: v.veta === true,
        colorCasco: texto(v.colorCasco), colorFrente: texto(v.colorFrente), colorFrente2: texto(v.colorFrente2),
        muros,
    };
}
