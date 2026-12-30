/** Tarifa publicada y envío del proyecto. El anónimo sólo puede leer una e insertar el otro. */
import type { Proyecto, Resultado } from '../../lib/fabrica/motor';
import { NOMBRE_MUEBLE } from '../../lib/fabrica/motor';
import { TARIFA_PROPUESTA, type Medicion, type Servicios, type Tarifa } from '../../lib/fabrica/tarifa';
import { folioDe, TIPOS_FOTO } from '../solicitud';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const llave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const cabeceras = { apikey: llave ?? '', Authorization: `Bearer ${llave}` };

/** null si el estudio no la ha publicado completa: sin tarifa no se enseña precio. */
export async function cargarTarifa(): Promise<Tarifa | null> {
    if (!url || !llave) return null;
    try {
        const r = await fetch(`${url}/rest/v1/tarifa_fabricantes?select=clave,precio&activo=is.true`, { headers: cabeceras });
        if (!r.ok) return null;
        const t = Object.fromEntries((await r.json() as any[]).map(f => [f.clave, Number(f.precio)]));
        return Object.keys(TARIFA_PROPUESTA).every(c => Number.isFinite(t[c])) ? t as Tarifa : null;
    } catch { return null; }
}

export type ServiciosPedidos = Servicios & { material: 'propio' | 'cotizar' };
export interface Envio {
    id: string; proyecto: Proyecto | null; servicios: ServiciosPedidos; total_visto: number | null; notas: string | null; foto_path: string | null;
    nombre: string; telefono: string; correo: string | null; ciudad: string | null; consentimiento: string;
}

export async function enviar(e: Envio, foto: File | null): Promise<{ guardado: boolean; fotoSubida: boolean }> {
    if (!url || !llave) return { guardado: false, fotoSubida: false };
    let fotoSubida = false;
    try {
        if (foto) {
            const ruta = `${e.id}/referencia.${TIPOS_FOTO[foto.type]}`;
            const r = await fetch(`${url}/storage/v1/object/solicitudes/${ruta}`, {
                method: 'POST', headers: { ...cabeceras, 'Content-Type': foto.type, 'x-upsert': 'false' }, body: foto,
            }).catch(() => null);
            if (r?.ok) { fotoSubida = true; e.foto_path = ruta; }
        }
        // sin proyecto y sin croquis no hay nada que guardar: va por WhatsApp
        if (!e.proyecto && !e.foto_path) return { guardado: false, fotoSubida };
        const r = await fetch(`${url}/rest/v1/proyectos_fabricante`, {
            method: 'POST', headers: { ...cabeceras, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(e),
        });
        if (!r.ok) console.warn('El proyecto no se guardó:', r.status, await r.text());
        return { guardado: r.ok, fotoSubida };
    } catch (x) {
        console.warn('El proyecto no se guardó:', x);
        return { guardado: false, fotoSubida };
    }
}

const cm = (mm: number) => (Math.round(mm) / 10).toLocaleString('es-MX', { maximumFractionDigits: 1 });

export function mensaje(e: Envio, r: Resultado | null, m: Medicion | null, conFoto: boolean): string {
    const l = [`Hola, soy ${e.nombre}. Mandé un proyecto en la página de fabricantes (${folioDe(e.id)}).`];
    if (e.proyecto && r && m) {
        l.push('', e.proyecto.nombre);
        e.proyecto.muros.forEach((muro, i) => {
            const piso = r.armados.filter(a => a.muro === i && a.z === 0).map(a => `${NOMBRE_MUEBLE[a.mueble.tipo].toLowerCase()} ${cm(a.mueble.ancho)}`);
            l.push(`${muro.nombre}${muro.isla ? '' : `, ${cm(muro.largo)} × ${cm(muro.alto)} cm`}: ${piso.join(', ')}${muro.aereos.length ? ', con alacenas' : ''}`);
        });
        l.push(`${m.piezas} piezas, ${m.hojas} hojas, ${m.cantoM.toFixed(0)} m de encintado`);
    } else l.push('Quiero que dibujen mi proyecto a partir del croquis.');
    const pide = ['despiece', e.servicios.corte && 'corte', e.servicios.encintado && 'encintado', e.servicios.renders > 0 && `${e.servicios.renders} renders`, e.servicios.cotizacion && 'cotización formal'].filter(Boolean);
    l.push(`Necesito: ${pide.join(', ')}. ${e.servicios.material === 'propio' ? 'Yo pongo el material.' : 'Cotícenme el material.'}`);
    if (e.notas) l.push('', e.notas);
    if (conFoto) l.push('', 'Les mando mi croquis por aquí.');
    return l.join('\n');
}
