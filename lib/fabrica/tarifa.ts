/**
 * Tarifa del servicio a fabricantes.
 *
 * La maderería cobra por desplazamiento de la sierra. Un router no se desplaza
 * de lado a lado: recorre el contorno de cada pieza. Por eso el corte se cobra
 * por lo que de verdad ocupa la máquina: montar la hoja, los metros que recorre
 * la fresa y los barrenos. Para que quien pide lo pueda comparar, también se
 * cuentan los desplazamientos que habría cobrado una sierra por las mismas piezas.
 */
import { cantoDe, mueblesDe, type Pieza, type Resultado } from './motor';
import type { Hoja } from './acomodo';

export type ClaveTarifa =
    | 'hoja' | 'corte_m' | 'corte_fondo_m' | 'calado_m' | 'barreno' | 'canto_m'
    | 'diseno_mueble' | 'render' | 'cotizacion' | 'minimo';
export type Tarifa = Record<ClaveTarifa, number>;

/** Con qué arranca la tabla `tarifa_fabricantes` (20261230_servicio_fabricantes.sql). */
export const TARIFA_PROPUESTA: Tarifa = {
    hoja: 35, corte_m: 2.9, corte_fondo_m: 1.6, calado_m: 6, barreno: 0.8, canto_m: 13,
    diseno_mueble: 160, render: 550, cotizacion: 450, minimo: 900,
};

export const CONCEPTOS: Record<ClaveTarifa, { nombre: string; unidad: string; ayuda: string }> = {
    hoja: { nombre: 'Montaje de hoja', unidad: 'por hoja', ayuda: 'Subir la hoja, fijarla, poner el cero y descargar las piezas.' },
    corte_m: { nombre: 'Corte de tablero', unidad: 'por metro', ayuda: 'Contorno de cada pieza de 15 a 19 mm.' },
    corte_fondo_m: { nombre: 'Corte de fondo de 3 mm', unidad: 'por metro', ayuda: 'Una sola pasada, más rápido.' },
    calado_m: { nombre: 'Calados y ranuras', unidad: 'por metro', ayuda: 'Rejillas y recortes interiores: la fresa entra y sale muchas veces.' },
    barreno: { nombre: 'Barrenos', unidad: 'por barreno', ayuda: 'Cazoletas de bisagra y sistema 32.' },
    canto_m: { nombre: 'Encintado', unidad: 'por metro', ayuda: 'Con cinta de PVC delgada incluida.' },
    diseno_mueble: { nombre: 'Diseño y despiece', unidad: 'por mueble', ayuda: 'Modelo 3D, alzados, lista de piezas y acomodo en hojas.' },
    render: { nombre: 'Render', unidad: 'por vista', ayuda: 'Imagen realista para tu cliente.' },
    cotizacion: { nombre: 'Cotización formal con tu logotipo', unidad: 'por proyecto', ayuda: 'PDF listo para que se lo entregues a tu cliente.' },
    minimo: { nombre: 'Pedido mínimo', unidad: 'por proyecto', ayuda: 'Lo menos que se cobra por abrir un proyecto.' },
};

export interface Medicion {
    muebles: number; piezas: number; hojas: number; hojasFondo: number;
    corteM: number; corteFondoM: number; caladoM: number; barrenos: number; cantoM: number;
    /** desplazamientos que cobraría una sierra por las mismas piezas */
    pasadasSierra: number;
}

const perimetro = (q: Pieza) => 2 * (q.largo + q.ancho) / 1000;

/**
 * Pasadas de sierra: la hoja se abre en tiras y cada tira se trocea. Una pasada
 * por tira, una por pieza, y otra por cada pieza más angosta que su tira.
 */
export function pasadasSierra(piezas: Pieza[]): number {
    const grupos = new Map<string, Pieza[]>();
    for (const q of piezas) { const k = q.material + q.espesor; grupos.set(k, [...(grupos.get(k) ?? []), q]); }
    let total = 0;
    for (const g of grupos.values()) {
        const tiras: { ancho: number; usado: number }[] = [];
        for (const q of [...g].sort((a, b) => b.ancho - a.ancho || b.largo - a.largo)) {
            const t = tiras.find(t => t.ancho >= q.ancho && t.ancho - q.ancho < 60 && t.usado + q.largo + 4 <= 2440);
            total += 1;
            if (t) { t.usado += q.largo + 4; if (t.ancho - q.ancho > 0.5) total += 1; }
            else { tiras.push({ ancho: q.ancho, usado: q.largo + 4 }); total += 1; }
        }
    }
    return total;
}

export function medir(r: Resultado, hojas: Hoja[]): Medicion {
    const suma = (f: (q: Pieza) => number, cuales = (_: Pieza) => true) => r.piezas.filter(cuales).reduce((s, q) => s + f(q), 0);
    const esFondo = (q: Pieza) => q.material === 'fondo';
    return {
        muebles: mueblesDe(r).length,
        piezas: r.piezas.length,
        hojas: hojas.length,
        hojasFondo: hojas.filter(h => h.material === 'fondo').length,
        corteM: suma(perimetro, q => !esFondo(q)),
        corteFondoM: suma(perimetro, esFondo),
        caladoM: suma(q => q.calados.reduce((s, c) => s + 2 * (c.largo + c.ancho) / 1000, 0)),
        barrenos: suma(q => q.barrenos.length),
        cantoM: suma(cantoDe),
        pasadasSierra: pasadasSierra(r.piezas),
    };
}

export interface Servicios { corte: boolean; encintado: boolean; renders: number; cotizacion: boolean }
export interface Renglon { nombre: string; cantidad: string; importe: number }
export interface Presupuesto {
    renglones: Renglon[]; total: number; esMinimo: boolean;
    /** cuánto sale el corte repartido entre los desplazamientos de una sierra; null si no se pidió corte */
    porPasada: number | null;
}

const m1 = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 1 });

export function corteDe(m: Medicion, t: Tarifa): number {
    return m.hojas * t.hoja + m.corteM * t.corte_m + m.corteFondoM * t.corte_fondo_m + m.caladoM * t.calado_m + m.barrenos * t.barreno;
}

export function presupuestar(m: Medicion, t: Tarifa, s: Servicios): Presupuesto {
    const renglones: Renglon[] = [
        { nombre: 'Diseño y despiece', cantidad: `${m.muebles} ${m.muebles === 1 ? 'mueble' : 'muebles'}`, importe: Math.round(m.muebles * t.diseno_mueble) },
    ];
    const corte = corteDe(m, t);
    if (s.corte) renglones.push({ nombre: 'Corte y barrenado en CNC', cantidad: `${m.hojas} ${m.hojas === 1 ? 'hoja' : 'hojas'}, ${m1(m.corteM + m.corteFondoM + m.caladoM)} m`, importe: Math.round(corte) });
    if (s.encintado) renglones.push({ nombre: 'Encintado', cantidad: `${m1(m.cantoM)} m`, importe: Math.round(m.cantoM * t.canto_m) });
    if (s.renders > 0) renglones.push({ nombre: 'Renders', cantidad: `${s.renders} ${s.renders === 1 ? 'vista' : 'vistas'}`, importe: Math.round(s.renders * t.render) });
    if (s.cotizacion) renglones.push({ nombre: 'Cotización formal con tu logotipo', cantidad: '1', importe: Math.round(t.cotizacion) });
    const suma = renglones.reduce((a, x) => a + x.importe, 0);
    return { renglones, total: Math.max(suma, t.minimo), esMinimo: suma < t.minimo, porPasada: s.corte && m.pasadasSierra ? corte / m.pasadasSierra : null };
}

// ── costo interno del corte (sólo en la plataforma) ───────────────────────

export interface Maquina { /** m/min cortando */ avance: number; pasadas: number; minutosHoja: number; segundosBarreno: number; costoHora: number }
/** Supuestos de arranque: hay que medirlos con el router real. */
export const MAQUINA_SUPUESTA: Maquina = { avance: 5, pasadas: 2, minutosHoja: 6, segundosBarreno: 4, costoHora: 280 };

export function tiempoMaquina(m: Medicion, q: Maquina): { minutos: number; costo: number } {
    const minutos = m.hojas * q.minutosHoja + (m.corteM * q.pasadas + m.corteFondoM + m.caladoM * q.pasadas) / q.avance
        + m.barrenos * q.segundosBarreno / 60;
    return { minutos, costo: minutos / 60 * q.costoHora };
}
