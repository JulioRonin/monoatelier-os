/**
 * ¿Quien visita el sitio tiene sesión de cliente?
 *
 * La portada no carga supabase-js (pesa más que toda la página). Sólo si en
 * este navegador ya hay una sesión guardada se descarga, para renovar el
 * token si hace falta y saber a nombre de quién va la solicitud.
 */
import { LLAVE_SESION } from './cuenta/llaves';

export interface SesionCliente {
    token: string;
    nombre: string;
    telefono: string;
    correo: string;
}

export async function sesionCliente(): Promise<SesionCliente | null> {
    try {
        if (!localStorage.getItem(LLAVE_SESION)) return null;
        const { sb } = await import('./cuenta/cliente');
        if (!sb) return null;
        const { data: { session } } = await sb.auth.getSession();
        if (!session) return null;
        const meta = session.user.user_metadata ?? {};
        return {
            token: session.access_token,
            nombre: String(meta.nombre ?? ''),
            telefono: String(meta.telefono ?? ''),
            correo: session.user.email ?? '',
        };
    } catch {
        return null;
    }
}

// ── solicitudes mandadas sin sesión, por si después se crea la cuenta ─────
const LLAVE_PENDIENTES = 'mono-solicitudes';

export function recordarSolicitud(id: string) {
    try {
        const ids = pendientes();
        if (!ids.includes(id)) localStorage.setItem(LLAVE_PENDIENTES, JSON.stringify([...ids, id].slice(-20)));
    } catch { /* sin almacenamiento: no pasa nada, sólo no se podrá reclamar */ }
}

export function pendientes(): string[] {
    try {
        const v = JSON.parse(localStorage.getItem(LLAVE_PENDIENTES) || '[]');
        return Array.isArray(v) ? v.filter(x => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x)) : [];
    } catch {
        return [];
    }
}

export function olvidarPendientes() {
    try { localStorage.removeItem(LLAVE_PENDIENTES); } catch { /* nada */ }
}
