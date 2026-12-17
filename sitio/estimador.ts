/**
 * Cotización estimada del sitio.
 *
 * Los precios vienen de `estimador_web`: la lista PÚBLICA que el estudio
 * decide anunciar (Precios → Estimador del sitio), no la lista interna. El
 * sitio sólo puede leer las filas activas. Si la tabla no responde o un tipo
 * no está publicado, simplemente no hay estimado: la solicitud sigue igual.
 *
 * La cuenta es deliberadamente simple —cantidad × precio publicado— y es la
 * misma que hace la base al guardar la solicitud (trigger solicitud_estimar).
 */

export interface PrecioPublico {
    tipo: string;
    unidad: 'ml' | 'pieza';
    precio_desde: number;
    precio_hasta: number | null;
    incluye: string | null;
}

export interface Estimado {
    /** con medida: el total; sin medida: el precio por unidad */
    desde: number;
    hasta: number | null;
    unidad: 'ml' | 'pieza';
    /** metros usados en la cuenta; null si se enseña el precio por unidad */
    largo: number | null;
    incluye: string | null;
}

export async function cargarPrecios(): Promise<PrecioPublico[]> {
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    const llave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    if (!url || !llave) return [];
    try {
        const r = await fetch(
            `${url}/rest/v1/estimador_web?select=tipo,unidad,precio_desde,precio_hasta,incluye&activo=is.true`,
            { headers: { apikey: llave, Authorization: `Bearer ${llave}` } });
        if (!r.ok) return [];
        const filas = await r.json() as any[];
        return filas
            .map(f => ({
                tipo: String(f.tipo),
                unidad: f.unidad === 'pieza' ? 'pieza' as const : 'ml' as const,
                precio_desde: Number(f.precio_desde),
                precio_hasta: f.precio_hasta === null ? null : Number(f.precio_hasta),
                incluye: f.incluye || null,
            }))
            .filter(f => Number.isFinite(f.precio_desde) && f.precio_desde > 0);
    } catch {
        return [];
    }
}

/** null si ese tipo de espacio no tiene precio publicado. */
export function estimar(precios: PrecioPublico[], tipo: string, largoM: number | null): Estimado | null {
    const p = precios.find(x => x.tipo === tipo);
    if (!p) return null;
    const hastaValido = p.precio_hasta !== null && p.precio_hasta > p.precio_desde ? p.precio_hasta : null;
    if (p.unidad === 'pieza') {
        return { desde: Math.round(p.precio_desde), hasta: hastaValido && Math.round(hastaValido), unidad: 'pieza', largo: null, incluye: p.incluye };
    }
    if (!largoM || largoM <= 0) {
        return { desde: Math.round(p.precio_desde), hasta: hastaValido && Math.round(hastaValido), unidad: 'ml', largo: null, incluye: p.incluye };
    }
    return {
        desde: Math.round(p.precio_desde * largoM),
        hasta: hastaValido && Math.round(hastaValido * largoM),
        unidad: 'ml', largo: largoM, incluye: p.incluye,
    };
}

export const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-MX');

/** "Desde $9,120 MXN + IVA" o "Entre $9,120 y $14,400 MXN + IVA". */
export function cifra(e: Estimado): string {
    const base = e.hasta ? `Entre ${pesos(e.desde)} y ${pesos(e.hasta)}` : `Desde ${pesos(e.desde)}`;
    return `${base} MXN + IVA`;
}

/** De dónde sale la cifra, para que no parezca un número mágico. */
export function detalle(e: Estimado, precios: PrecioPublico[], tipo: string): string {
    const p = precios.find(x => x.tipo === tipo)!;
    const unitario = p.precio_hasta && p.precio_hasta > p.precio_desde
        ? `${pesos(p.precio_desde)} a ${pesos(p.precio_hasta)}` : pesos(p.precio_desde);
    if (e.unidad === 'pieza') return 'Por mueble.';
    if (e.largo === null) return 'Por metro lineal de mueble. Escribe el largo y te damos el total.';
    return `${e.largo} m × ${unitario} por metro lineal.`;
}
