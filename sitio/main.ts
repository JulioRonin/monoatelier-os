/**
 * Sitio público de Mono Atelier — lo poco que necesita JavaScript.
 *
 * El contenido vive en el HTML (se lee sin JS y lo indexan los buscadores).
 * Aquí sólo va el comportamiento: la barra, el menú, las entradas al hacer
 * scroll, la solicitud de cotización y el visor 3D, que se descarga hasta
 * que alguien lo pide (three.js pesa más que todo el resto del sitio junto).
 */
import '@fontsource/italiana/latin-400.css';
import '@fontsource-variable/jost/wght.css';
import '@fontsource/dm-mono/latin-400.css';
import { iniciarSolicitud } from './solicitud';

// ── barra: se vuelve sólida al dejar la portada ──────────────────────────
const nav = document.querySelector<HTMLElement>('[data-nav]');
const alDesplazar = () => nav?.classList.toggle('es-fija', window.scrollY > 24);
window.addEventListener('scroll', alDesplazar, { passive: true });
alDesplazar();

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

// ── entradas al hacer scroll ─────────────────────────────────────────────
const porRevelar = document.querySelectorAll<HTMLElement>('.revela');
if ('IntersectionObserver' in window) {
    const vigia = new IntersectionObserver(entradas => {
        for (const e of entradas) {
            if (!e.isIntersecting) continue;
            e.target.classList.add('es-visible');
            vigia.unobserve(e.target);
        }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    porRevelar.forEach(el => {
        // los hermanos entran escalonados, no todos de golpe
        const hermanos = el.parentElement ? [...el.parentElement.children].filter(h => h.classList.contains('revela')) : [];
        el.style.transitionDelay = `${Math.min(hermanos.indexOf(el), 5) * 90}ms`;
        vigia.observe(el);
    });
} else {
    porRevelar.forEach(el => el.classList.add('es-visible'));
}

// ── solicitud de cotización ──────────────────────────────────────────────
const formulario = document.querySelector<HTMLFormElement>('[data-solicitud]');
if (formulario) iniciarSolicitud(formulario);

// ── visor 3D: se descarga al pedirlo ─────────────────────────────────────
const visor = document.querySelector<HTMLElement>('[data-visor]');
const botonVisor = visor?.querySelector<HTMLButtonElement>('[data-visor-boton]');
botonVisor?.addEventListener('click', async () => {
    if (!visor) return;
    botonVisor.disabled = true;
    botonVisor.firstChild!.textContent = 'Cargando modelo ';
    try {
        const { montarVisor } = await import('./demo3d');
        await montarVisor(visor);
        visor.querySelector('.visor__espera')?.remove();
    } catch (e) {
        console.error('No se pudo cargar el modelo 3D:', e);
        botonVisor.disabled = false;
        botonVisor.firstChild!.textContent = 'No cargó. Reintentar ';
    }
});
