/**
 * Cliente de Supabase para las cuentas del sitio.
 *
 * Usa su PROPIA llave de almacenamiento ('mono-cuenta'): mientras el sitio y
 * la plataforma compartan dominio, sin esto compartirían sesión, y la
 * plataforma cierra cualquier sesión que no sea del equipo.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export { LLAVE_SESION } from './llaves';
import { LLAVE_SESION } from './llaves';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const sb: SupabaseClient | null = url && anon
    ? createClient(url, anon, { auth: { storageKey: LLAVE_SESION, detectSessionInUrl: true } })
    : null;
