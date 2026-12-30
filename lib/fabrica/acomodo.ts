/**
 * Acomodo de piezas en hojas para router CNC.
 *
 * El router corta por el contorno de cada pieza: no necesita atravesar la hoja
 * de lado a lado como la sierra, así que las piezas se acomodan libres
 * (rectángulos máximos) y se prueban varios órdenes hasta usar menos hojas.
 */
import { HOJA_ANCHO, HOJA_LARGO, type Material, type Pieza } from './motor';

/** diámetro de la fresa: es lo que se pierde entre pieza y pieza */
export const FRESA = 6.35;
/** orilla de la hoja que no se usa */
export const MARGEN = 5;

export interface Puesta { pieza: Pieza; x: number; y: number; w: number; h: number; girada: boolean }
export interface Hoja { material: Material; espesor: number; puestas: Puesta[]; uso: number }

interface Rect { x: number; y: number; w: number; h: number }
const W = HOJA_LARGO - 2 * MARGEN + FRESA, H = HOJA_ANCHO - 2 * MARGEN + FRESA;

function acomodarEn(piezas: Pieza[], regla: 'corto' | 'abajo'): Puesta[][] {
    const hojas: { libres: Rect[]; puestas: Puesta[] }[] = [];
    for (const pieza of piezas) {
        const w = pieza.largo + FRESA, h = pieza.ancho + FRESA;
        const formas = pieza.veta ? [[w, h, false]] as const : [[w, h, false], [h, w, true]] as const;
        let mejor: { i: number; r: Rect; w: number; h: number; girada: boolean; nota: number } | null = null;
        for (let i = 0; i < hojas.length && !mejor; i++) {
            for (const r of hojas[i].libres) for (const [fw, fh, girada] of formas) {
                if (fw > r.w + 1e-6 || fh > r.h + 1e-6) continue;
                const nota = regla === 'corto' ? Math.min(r.w - fw, r.h - fh) * 1e4 + Math.max(r.w - fw, r.h - fh) : (r.y + fh) * 1e4 + r.x;
                if (!mejor || nota < mejor.nota) mejor = { i, r, w: fw, h: fh, girada, nota };
            }
        }
        if (!mejor) {
            const forma = formas.find(([fw, fh]) => fw <= W + 1e-6 && fh <= H + 1e-6);
            if (!forma) throw new Error(`${pieza.mueble}, ${pieza.nombre}: ${pieza.largo} × ${pieza.ancho} mm no cabe en la hoja.`);
            hojas.push({ libres: [{ x: 0, y: 0, w: W, h: H }], puestas: [] });
            mejor = { i: hojas.length - 1, r: hojas[hojas.length - 1].libres[0], w: forma[0], h: forma[1], girada: forma[2], nota: 0 };
        }
        const hoja = hojas[mejor.i], { x, y } = mejor.r, { w: pw, h: ph } = mejor;
        hoja.puestas.push({ pieza, x: MARGEN + x, y: MARGEN + y, w: pw - FRESA, h: ph - FRESA, girada: mejor.girada });
        const nuevos: Rect[] = [];
        for (const r of hoja.libres) {
            if (x >= r.x + r.w || x + pw <= r.x || y >= r.y + r.h || y + ph <= r.y) { nuevos.push(r); continue; }
            if (x > r.x) nuevos.push({ ...r, w: x - r.x });
            if (x + pw < r.x + r.w) nuevos.push({ ...r, x: x + pw, w: r.x + r.w - x - pw });
            if (y > r.y) nuevos.push({ ...r, h: y - r.y });
            if (y + ph < r.y + r.h) nuevos.push({ ...r, y: y + ph, h: r.y + r.h - y - ph });
        }
        hoja.libres = nuevos.filter((a, i) => a.w > 30 && a.h > 30 && !nuevos.some((b, j) =>
            i !== j && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
            && (j < i || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h)));
    }
    return hojas.map(h => h.puestas);
}

export function acomodar(piezas: Pieza[]): Hoja[] {
    const grupos = new Map<string, Pieza[]>();
    for (const q of piezas) {
        const k = `${q.material}|${q.espesor}`;
        grupos.set(k, [...(grupos.get(k) ?? []), q]);
    }
    const salida: Hoja[] = [];
    for (const [k, grupo] of grupos) {
        const [material, espesor] = k.split('|');
        const ordenes: ((a: Pieza, b: Pieza) => number)[] = [
            (a, b) => b.largo * b.ancho - a.largo * a.ancho,
            (a, b) => Math.max(b.largo, b.ancho) - Math.max(a.largo, a.ancho) || b.ancho - a.ancho,
            (a, b) => b.ancho - a.ancho || b.largo - a.largo,
            (a, b) => (b.largo + b.ancho) - (a.largo + a.ancho),
        ];
        let mejor: Puesta[][] | null = null, notaMejor = Infinity;
        for (const orden of ordenes) for (const regla of ['corto', 'abajo'] as const) {
            const r = acomodarEn([...grupo].sort(orden), regla);
            // a igualdad de hojas gana la que deja la última más vacía (retazo útil)
            const nota = r.length + area(r[r.length - 1]) / (HOJA_LARGO * HOJA_ANCHO);
            if (nota < notaMejor) { mejor = r; notaMejor = nota; }
        }
        for (const puestas of mejor!) {
            salida.push({ material: material as Material, espesor: Number(espesor), puestas, uso: area(puestas) / (HOJA_LARGO * HOJA_ANCHO) });
        }
    }
    const orden: Material[] = ['casco', 'frente', 'frente2', 'fondo'];
    return salida.sort((a, b) => orden.indexOf(a.material) - orden.indexOf(b.material));
}
const area = (ps: Puesta[]) => ps.reduce((s, q) => s + q.w * q.h, 0);
