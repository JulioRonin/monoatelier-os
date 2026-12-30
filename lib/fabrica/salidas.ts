/** Lo que sale del motor: alzados, hojas acomodadas, lista de piezas y DXF para el router. */
import { cantoDe, NOMBRE_MUEBLE, type Material, type Muro, type Pieza, type Proyecto, type Resultado } from './motor';
import type { Hoja, Puesta } from './acomodo';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const cm = (mm: number) => (Math.round(mm) / 10).toLocaleString('es-MX', { maximumFractionDigits: 1 });

export function materialDe(m: Material, p: Proyecto, espesor: number): string {
    const nombre = m === 'casco' ? p.colorCasco || 'Melamina blanca' : m === 'frente' ? p.colorFrente || 'Color de frentes'
        : m === 'frente2' ? p.colorFrente2 || p.colorFrente || 'Segundo color de frentes' : 'MDF para fondo';
    return `${nombre}, ${espesor} mm`;
}

export const cantosDe = (q: Pieza) => {
    const l = q.cantoL ? `${q.cantoL} ${q.cantoL === 1 ? 'largo' : 'largos'}` : '', a = q.cantoA ? `${q.cantoA} ${q.cantoA === 1 ? 'corto' : 'cortos'}` : '';
    return l && a ? (q.cantoL === 2 && q.cantoA === 2 ? 'Los 4 lados' : `${l} y ${a}`) : l || a || 'Sin cinta';
};

// ── alzado de un muro ─────────────────────────────────────────────────────

const RELLENO: Record<string, string> = { frente: '#7D88B4', frente2: '#E1C34F', casco: '#FFFFFF' };

/** Vista de frente en SVG. Con `activo` se resalta un mueble. */
export function alzado(p: Proyecto, r: Resultado, im: number, activo?: string): string {
    const muro: Muro = p.muros[im], suyos = r.armados.filter(a => a.muro === im);
    const ancho = Math.max(muro.largo, ...suyos.map(a => a.x + a.mueble.ancho)), alto = Math.max(muro.alto, ...suyos.map(a => a.z + a.alto));
    const izq = 230, abajo = 330, arriba = 60;
    const Y = (z: number) => arriba + alto - z;
    const s: string[] = [];
    const t = (x: number, y: number, texto: string, extra = '') => s.push(`<text x="${x}" y="${y}" ${extra}>${esc(texto)}</text>`);
    const linea = (x1: number, y1: number, x2: number, y2: number, clase = 'cota') => s.push(`<line class="${clase}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
    if (!muro.isla) s.push(`<rect class="muro" x="${izq}" y="${arriba}" width="${ancho}" height="${alto}"/>`);

    for (const a of suyos) {
        const X = izq + a.x;
        s.push(`<g data-mueble="${esc(a.id)}"${a.id === activo ? ' class="activo"' : ''}>`);
        if (a.mueble.tipo === 'hueco') s.push(`<rect class="hueco" x="${X}" y="${Y(900)}" width="${a.mueble.ancho}" height="900"/>`);
        // de atrás hacia adelante: lo de adelante tapa
        for (const q of [...a.piezas].filter(q => q.material !== 'fondo').sort((m, n) => (m.caja.y + m.caja.sy) - (n.caja.y + n.caja.sy))) {
            s.push(`<rect fill="${RELLENO[q.material]}" x="${X + q.caja.x}" y="${Y(a.z + q.caja.z + q.caja.sz)}" width="${q.caja.sx}" height="${q.caja.sz}"/>`);
            for (const c of q.calados) s.push(`<rect fill="#0C0431" x="${X + q.caja.x + c.v}" y="${Y(a.z + q.caja.z + c.u + c.largo)}" width="${c.ancho}" height="${c.largo}"/>`);
        }
        if (a.mueble.tipo === 'refrigerador') t(X + a.mueble.ancho / 2, Y(850), 'Refrigerador', 'class="dentro"');
        s.push(`<rect class="toque" x="${X}" y="${Y(a.z + a.alto)}" width="${a.mueble.ancho}" height="${a.alto}"/></g>`);
    }
    if (!muro.isla) linea(izq, Y(0), izq + ancho, Y(0), 'piso');

    // cotas de abajo: cada mueble de piso y el total
    const piso = suyos.filter(a => a.z === 0);
    for (const a of piso) {
        const x0 = izq + a.x, x1 = x0 + a.mueble.ancho, y = Y(0) + 70;
        linea(x0, y - 22, x0, y + 22); linea(x1, y - 22, x1, y + 22); linea(x0, y, x1, y);
        t((x0 + x1) / 2, y + 82, cm(a.mueble.ancho));
    }
    const y = Y(0) + 215;
    linea(izq, y - 22, izq, y + 22); linea(izq + muro.largo, y - 22, izq + muro.largo, y + 22); linea(izq, y, izq + muro.largo, y);
    t(izq + muro.largo / 2, y + 84, `${cm(muro.largo)} cm`, 'class="total"');
    const x = 130;
    linea(x - 22, Y(0), x + 22, Y(0)); linea(x - 22, Y(muro.alto), x + 22, Y(muro.alto)); linea(x, Y(0), x, Y(muro.alto));
    t(x - 26, Y(muro.alto / 2), cm(muro.alto), `transform="rotate(-90 ${x - 26} ${Y(muro.alto / 2)})"`);

    const W = izq + ancho + 40, H = arriba + alto + abajo;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="alzado" role="img" aria-label="Alzado de ${esc(muro.nombre)}">
<style>.alzado rect{stroke:#0C0431;stroke-width:6}.alzado .muro{fill:#F2F2F4;stroke:none}.alzado .hueco{fill:none;stroke-dasharray:30 20}.alzado .toque{fill:transparent;stroke:none}.alzado .activo .toque{stroke:#0C0431;stroke-width:22}.alzado .cota{stroke:#565072;stroke-width:5}.alzado .piso{stroke:#0C0431;stroke-width:14}.alzado text{font:500 68px 'Jost Variable',Jost,sans-serif;fill:#0C0431;text-anchor:middle}.alzado .total{font-size:80px}</style>
${s.join('\n')}</svg>`;
}

// ── una hoja acomodada ────────────────────────────────────────────────────

export function hojaSVG(h: Hoja, numeros: Map<Pieza, number>): string {
    const s = h.puestas.map(q => {
        const n = numeros.get(q.pieza) ?? 0, chico = Math.min(q.w, q.h), tam = Math.max(26, Math.min(58, chico * 0.42));
        const medidas = `${Math.round(q.pieza.largo)} × ${Math.round(q.pieza.ancho)}`;
        const cx = q.x + q.w / 2, cy = 1220 - q.y - q.h / 2, vertical = q.h > q.w * 1.3;
        const cabe = Math.max(q.w, q.h) > 330 && chico > 85;
        return `<rect x="${q.x}" y="${1220 - q.y - q.h}" width="${q.w}" height="${q.h}"/><g transform="translate(${cx} ${cy})${vertical ? ' rotate(-90)' : ''}" font-size="${tam}"><text y="${cabe ? -tam * 0.1 : tam * 0.35}" class="n">${n}</text>${cabe ? `<text y="${tam * 0.95}">${medidas}</text>` : ''}</g>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 2452 1232" class="hoja-svg" role="img" aria-label="Acomodo de ${h.puestas.length} piezas en una hoja de 2440 por 1220"><style>.hoja-svg rect{fill:#fff;stroke:#0C0431;stroke-width:4}.hoja-svg .h{fill:#D9D9DC}.hoja-svg text{font-family:'Jost Variable',Jost,sans-serif;fill:#0C0431;text-anchor:middle}.hoja-svg .n{font-weight:600}</style><rect class="h" width="2440" height="1220"/>${s}</svg>`;
}

// ── lista de piezas ───────────────────────────────────────────────────────

export interface RenglonPieza { numeros: number[]; muebles: string[]; nombre: string; cantidad: number; pieza: Pieza }

/** Numera cada pieza (la etiqueta que lleva en la hoja) en el orden de la lista. */
export function numerar(r: Resultado): Map<Pieza, number> {
    return new Map(r.piezas.map((q, i) => [q, i + 1]));
}

/** Junta las piezas iguales DENTRO de cada mueble: así se arma, mueble por mueble. */
export function listaPorMueble(r: Resultado): { id: string; tipo: string; ancho: number; piezas: RenglonPieza[]; notas: string[] }[] {
    const num = numerar(r);
    return r.armados.filter(a => a.piezas.length).map(a => {
        const filas = new Map<string, RenglonPieza>();
        for (const q of a.piezas) {
            const nombre = q.nombre.replace(/ (izquierdo|derecho|\d+)$/, '').replace(/^cajón \d+ /, 'cajón: ') + (q.nota ? ` ${q.nota}` : '');
            const k = [nombre, q.material, q.largo, q.ancho, q.espesor, q.cantoL, q.cantoA].join('|');
            const f = filas.get(k);
            if (f) { f.cantidad++; f.numeros.push(num.get(q)!); }
            else filas.set(k, { numeros: [num.get(q)!], muebles: [a.id], nombre, cantidad: 1, pieza: q });
        }
        const cenefa = a.id.includes('cenefa');
        return { id: a.id, tipo: cenefa ? 'Cenefa' : NOMBRE_MUEBLE[a.mueble.tipo], ancho: a.mueble.ancho, piezas: [...filas.values()], notas: a.notas };
    });
}

export function csvPiezas(p: Proyecto, r: Resultado, hojas: Hoja[]): string {
    const num = numerar(r), enHoja = new Map<Pieza, number>();
    hojas.forEach((h, i) => h.puestas.forEach(q => enHoja.set(q.pieza, i + 1)));
    // una celda que empieza con = + - @ la ejecutaría Excel: el nombre lo escribe un desconocido
    const c = (v: string | number) => { const t = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v); return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const filas: (string | number)[][] = [['No.', 'Mueble', 'Tipo', 'Pieza', 'Largo mm', 'Ancho mm', 'Espesor mm', 'Material', 'Veta', 'Cinta', 'Cinta m', 'Barrenos', 'Hoja']];
    for (const a of r.armados) for (const q of a.piezas) {
        filas.push([num.get(q)!, a.id, a.id.includes('cenefa') ? 'Cenefa' : NOMBRE_MUEBLE[a.mueble.tipo], q.nombre + (q.nota ? ` (${q.nota})` : ''), q.largo, q.ancho, q.espesor, materialDe(q.material, p, q.espesor),
            q.veta ? 'A lo largo' : 'Libre', cantosDe(q), Math.round(cantoDe(q) * 1000) / 1000, q.barrenos.length, enHoja.get(q) ?? '']);
    }
    // con BOM: Excel respeta los acentos
    return '\ufeff' + filas.map(f => f.map(c).join(',')).join('\r\n');
}

// ── DXF de una hoja (R12, milímetros) ─────────────────────────────────────

/** De la pieza (u a lo largo, v a lo ancho) a la hoja. */
export function enHoja(q: Puesta, u: number, v: number): [number, number] {
    return q.girada ? [q.x + v, q.y + u] : [q.x + u, q.y + v];
}

/**
 * Capas: CORTE (contorno), CALADO, CAZOLETA (Ø35, 12.5 mm de fondo), SOPORTE
 * (Ø5, 10 mm) y TEXTO (número de pieza, no se maquina). Las piezas van con la
 * cara interior hacia arriba, que es la que lleva los barrenos. El contorno es
 * la medida final: la compensación de la fresa se pone en el CAM.
 */
export function dxfHoja(h: Hoja, numeros: Map<Pieza, number>): string {
    const o: (string | number)[] = [];
    const g = (...pares: (string | number)[]) => o.push(...pares);
    g(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
    g(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 6);
    for (const [capa, color] of [['HOJA', 8], ['CORTE', 1], ['CALADO', 6], ['CAZOLETA', 5], ['SOPORTE', 3], ['TEXTO', 7]] as const) g(0, 'LAYER', 2, capa, 70, 0, 62, color, 6, 'CONTINUOUS');
    g(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
    const f = (n: number) => n.toFixed(3);
    const caja = (capa: string, x: number, y: number, w: number, a: number) => {
        g(0, 'POLYLINE', 8, capa, 66, 1, 70, 1, 10, '0.0', 20, '0.0', 30, '0.0');
        for (const [px, py] of [[x, y], [x + w, y], [x + w, y + a], [x, y + a]]) g(0, 'VERTEX', 8, capa, 10, f(px), 20, f(py), 30, '0.0');
        g(0, 'SEQEND', 8, capa);
    };
    caja('HOJA', 0, 0, 2440, 1220);
    for (const q of h.puestas) {
        caja('CORTE', q.x, q.y, q.w, q.h);
        for (const c of q.pieza.calados) {
            const [x, y] = enHoja(q, c.u, c.v);
            caja('CALADO', x, y, q.girada ? c.ancho : c.largo, q.girada ? c.largo : c.ancho);
        }
        for (const b of q.pieza.barrenos) {
            const [x, y] = enHoja(q, b.u, b.v);
            g(0, 'CIRCLE', 8, b.tipo === 'cazoleta' ? 'CAZOLETA' : 'SOPORTE', 10, f(x), 20, f(y), 30, '0.0', 40, f(b.d / 2));
        }
        g(0, 'TEXT', 8, 'TEXTO', 10, f(q.x + q.w / 2), 20, f(q.y + q.h / 2), 30, '0.0', 40, Math.min(40, Math.min(q.w, q.h) / 3).toFixed(1), 1, String(numeros.get(q.pieza) ?? ''));
    }
    g(0, 'ENDSEC', 0, 'EOF');
    return o.join('\r\n') + '\r\n';
}
