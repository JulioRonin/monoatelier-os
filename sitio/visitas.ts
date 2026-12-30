/**
 * Cuenta una visita real: alguien que tuvo la página a la vista unos segundos.
 *
 * Se guarda un número al azar por navegador (para no contar dos veces a la
 * misma persona), la página, el sitio de donde llegó y si es teléfono o
 * computadora. Ni IP, ni nombre, ni correo. No cuentan los robots, las vistas
 * previas, ni quien es del equipo (abre el sitio con ?equipo=1 una vez y ese
 * navegador deja de contar). La base hace el resto: ver registrar_visita().
 */
import { esPublico } from './publico';

const LLAVE = 'mono-visitante', EQUIPO = 'mono-equipo';
const ROBOT = /bot|crawl|spider|slurp|headless|lighthouse|preview/i;

function esDelEquipo(): boolean {
    const q = new URLSearchParams(location.search).get('equipo');
    if (q === '1') localStorage.setItem(EQUIPO, '1');
    if (q === '0') localStorage.removeItem(EQUIPO);
    if (localStorage.getItem(EQUIPO)) return true;
    // en monoatelieros.vercel.app el sitio comparte dominio con la plataforma
    return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k));
}

function origen(): string | null {
    const campana = new URLSearchParams(location.search).get('utm_source');
    if (campana) return campana;
    try {
        const h = new URL(document.referrer).hostname.replace(/^(www|m|l|lm)\./, '');
        return esPublico(h) ? null : h;
    } catch { return null; }
}

export function contarVisita(pagina: 'inicio' | 'cuenta' | 'ar' | 'fabricantes') {
    try {
        const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
        const llave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
        const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
        if (esDelEquipo() || !url || !llave || !esPublico()) return;
        if (nav.webdriver || ROBOT.test(nav.userAgent) || nav.globalPrivacyControl) return;

        let visitante = localStorage.getItem(LLAVE);
        if (!visitante) localStorage.setItem(LLAVE, visitante = crypto.randomUUID());
        const tactil = matchMedia('(pointer: coarse)').matches, lado = Math.min(screen.width, screen.height);
        const cuerpo = JSON.stringify({
            p_visitante: visitante, p_pagina: pagina, p_origen: origen(),
            p_dispositivo: !tactil ? 'computadora' : lado < 600 ? 'telefono' : 'tableta',
        });

        let vista = 0;
        const reloj = setInterval(() => {
            if (document.hidden || ++vista < 3) return;
            clearInterval(reloj);
            fetch(`${url}/rest/v1/rpc/registrar_visita`, {
                method: 'POST', keepalive: true, body: cuerpo,
                headers: { apikey: llave, Authorization: `Bearer ${llave}`, 'Content-Type': 'application/json' },
            }).catch(() => { /* no contar una visita no es problema de quien visita */ });
        }, 1000);
    } catch { /* sin almacenamiento no se puede distinguir a nadie: no se cuenta */ }
}
