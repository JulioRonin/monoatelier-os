/**
 * Sitio público de Mono Atelier — lo poco que necesita JavaScript.
 *
 * El contenido vive en el HTML (se lee sin JS y lo indexan los buscadores).
 * Aquí se arma el comportamiento; la escena 3D se descarga sólo cuando quien
 * visita se acerca a ella (three.js pesa más que el resto del sitio junto).
 */
import '@fontsource-variable/jost/wght.css';
import { iniciarSolicitud } from './solicitud';
import { iniciarAcordeon, iniciarMovimiento } from './movimiento';
import { contarVisita } from './visitas';

// ── menú en teléfono ─────────────────────────────────────────────────────
const boton = document.querySelector<HTMLButtonElement>('[data-menu-boton]');
const menu = document.querySelector<HTMLElement>('[data-menu]');
const abrirMenu = (abierto: boolean) => {
    if (!boton || !menu) return;
    boton.setAttribute('aria-expanded', String(abierto));
    menu.hidden = !abierto;
    document.body.style.overflow = abierto ? 'hidden' : '';
};
boton?.addEventListener('click', () => abrirMenu(boton.getAttribute('aria-expanded') !== 'true'));
menu?.addEventListener('click', e => { if ((e.target as HTMLElement).closest('a')) abrirMenu(false); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') abrirMenu(false); });

iniciarMovimiento();

const acordeon = document.querySelector<HTMLElement>('[data-acordeon]');
if (acordeon) iniciarAcordeon(acordeon);

// ── solicitud de cotización ──────────────────────────────────────────────
const formulario = document.querySelector<HTMLFormElement>('[data-solicitud]');
if (formulario) {
    iniciarSolicitud(formulario);
    // "Cocinas", "Quiero algo así"…: llegan al formulario con el espacio ya elegido
    document.querySelectorAll<HTMLElement>('[data-tipo]').forEach(a => a.addEventListener('click', () => {
        const opcion = formulario.querySelector<HTMLInputElement>(`[name="tipo"][value="${a.dataset.tipo}"]`);
        if (!opcion) return;
        opcion.checked = true;
        opcion.dispatchEvent(new Event('input', { bubbles: true }));
    }));
}

// ── escena 3D: se carga al acercarse ─────────────────────────────────────
const visor = document.querySelector<HTMLElement>('[data-visor]');
if (visor) {
    const cargar = () => import('./escena/visor').then(m => m.montarVisor(visor)).catch(e => {
        console.error('No se pudo cargar la escena 3D:', e);
        const aviso = visor.querySelector<HTMLElement>('[data-aviso]');
        if (aviso) aviso.textContent = 'La escena no cargó. Recarga la página para intentarlo otra vez.';
    });
    if ('IntersectionObserver' in window) {
        const vigia = new IntersectionObserver(([e]) => {
            if (!e.isIntersecting) return;
            vigia.disconnect();
            cargar();
        }, { rootMargin: '700px 0px' });
        vigia.observe(visor);
    } else cargar();
}

contarVisita('inicio');
