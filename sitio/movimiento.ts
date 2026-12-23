/**
 * El movimiento del sitio. Todo responde al scroll de quien visita; nada se
 * mueve solo. Con "reducir movimiento" activado en el sistema no se monta.
 *
 *   portada    el círculo del logotipo crece hasta que la foto llena la pantalla
 *   parallax   [data-vel] flota a otra velocidad; [data-dentro] corre dentro
 *              de su ventana, como un paisaje visto por una mirilla
 */
const limitar = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

interface Pieza { el: HTMLElement; vel: number; centro: number; alto: number; dentro: boolean }

export function iniciarMovimiento() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const portada = document.querySelector<HTMLElement>('[data-hero]');
    const ventana = portada?.querySelector<HTMLElement>('[data-ventana]');
    const logo = portada?.querySelector<HTMLElement>('[data-logo]');
    const pie = portada?.querySelector<HTMLElement>('[data-portada-pie]');
    const leyenda = portada?.querySelector<HTMLElement>('[data-leyenda]');
    const letras = [...document.querySelectorAll<SVGPathElement>('[data-letra]')].map(el => ({ el, vel: Number(el.dataset.letra) }));
    const figuras = [...document.querySelectorAll<SVGElement>('[data-figura]')].map(el => ({ el, vel: Number(el.dataset.figura) }));
    const flotantes = [...document.querySelectorAll<HTMLElement>('[data-vel], [data-dentro]')];

    let vh = innerHeight, vw = innerWidth, piezas: Pieza[] = [];
    let recorrido = 1, circulo = { x: 0, y: 0, r: 1, max: 1 };

    const medir = () => {
        vh = innerHeight; vw = innerWidth;
        if (portada && logo) {
            recorrido = Math.max(1, portada.offsetHeight - vh);
            const w = logo.offsetWidth, x = logo.offsetLeft + w * 484 / 2220, y = logo.offsetTop + w * 835 / 2220;
            circulo = { x, y, r: w * 234 / 2220, max: Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y)) + 8 };
        }
        // se mide sin el desplazamiento puesto: si no, cada medida arrastraría la anterior
        flotantes.forEach(el => { el.style.transform = 'none'; });
        piezas = flotantes.map(el => {
            const r = el.getBoundingClientRect();
            return { el, vel: Number(el.dataset.vel ?? 0), centro: r.top + scrollY + r.height / 2, alto: r.height, dentro: 'dentro' in el.dataset };
        });
    };

    const pintar = () => {
        const y = scrollY;
        if (portada && ventana && y < portada.offsetHeight) {
            const p = limitar(y / recorrido);
            const t = limitar(p / .7) ** 1.5;
            const r = circulo.r * (circulo.max / circulo.r) ** t;     // zoom parejo a la vista
            ventana.style.clipPath = t >= 1 ? 'none' : `circle(${r.toFixed(1)}px at ${circulo.x.toFixed(1)}px ${circulo.y.toFixed(1)}px)`;
            ventana.style.setProperty('--tinte', String(1 - limitar((p - .02) / .3)));
            // las unidades son las del dibujo: 1 de alto de pantalla en px del SVG
            const u = vh * 2220 / Math.max(1, logo!.offsetWidth);
            for (const l of letras) l.el.style.transform = `translateY(${(-p * l.vel * u * 1.5).toFixed(1)}px)`;
            for (const f of figuras) f.el.style.transform = `translateY(${(-p * f.vel * u).toFixed(1)}px)`;
            if (pie) { const o = 1 - limitar(p / .13); pie.style.opacity = String(o); pie.style.visibility = o ? 'visible' : 'hidden'; }
            if (leyenda) { const o = limitar((p - .7) / .14); leyenda.style.opacity = String(o); ventana.style.setProperty('--sombra', String(o)); leyenda.style.transform = `translateY(${((1 - o) * 40).toFixed(1)}px)`; }
        }
        for (const q of piezas) {
            const d = q.centro - y - vh / 2;
            if (Math.abs(d) > vh * 1.6 + q.alto) continue;
            const mueve = q.dentro ? limitar(d / vh, -1, 1) * q.alto * .07 : d * q.vel;
            q.el.style.transform = `translate3d(0, ${mueve.toFixed(1)}px, 0)`;
        }
    };

    let pedido = 0;
    const pedir = () => { pedido ||= requestAnimationFrame(() => { pedido = 0; pintar(); }); };
    const rehacer = () => { medir(); pintar(); };
    addEventListener('scroll', pedir, { passive: true });
    addEventListener('resize', rehacer);
    addEventListener('load', rehacer);
    // el acordeón y las fuentes cambian alturas más arriba: se vuelve a medir
    new ResizeObserver(rehacer).observe(document.body);
    rehacer();
}

/** Acordeón de obra: una hoja abierta siempre. Clic, teclado o pasar el cursor. */
export function iniciarAcordeon(raiz: HTMLElement) {
    const hojas = [...raiz.querySelectorAll<HTMLElement>('.hoja')];
    const abrir = (h: HTMLElement) => hojas.forEach(x => {
        x.classList.toggle('es-abierta', x === h);
        x.querySelector('.hoja__abrir')!.setAttribute('aria-expanded', String(x === h));
    });
    let espera = 0;
    for (const h of hojas) {
        h.querySelector('.hoja__abrir')!.addEventListener('click', () => abrir(h));
        h.addEventListener('pointerenter', e => {
            if (e.pointerType !== 'mouse' || innerWidth <= 860) return;
            clearTimeout(espera);
            espera = window.setTimeout(() => abrir(h), 110);   // cruzar rápido no abre todas
        });
        h.addEventListener('pointerleave', () => clearTimeout(espera));
    }
}
