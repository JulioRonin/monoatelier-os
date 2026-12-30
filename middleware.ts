/**
 * El dominio público abre el sitio; todo lo demás, la plataforma.
 *
 *   www.monoatelier.org/          →  /sitio/
 *   www.monoatelier.org/cuenta/   →  /sitio/cuenta/     (la dirección no cambia)
 *   www.monoatelier.org/?ar=<id>  →  el visor de diseños de clientes, tal cual
 *   monoatelieros.vercel.app      →  la plataforma, como siempre
 *
 * Es middleware y no una reescritura en vercel.json porque "/" es un archivo
 * de verdad (el index.html de la plataforma), y ésas sólo se aplican cuando no
 * hay archivo.
 */
import { next, rewrite } from '@vercel/functions';

const DOMINIO = /^(www\.)?monoatelier\.org$/;
const PAGINAS = ['cuenta', 'ar', 'terminos', 'privacidad', 'fabricantes'];

export const config = {
    runtime: 'nodejs',
    matcher: ['/', '/index.html', '/sitio', '/sitio/', '/sitio/:path*', '/sitio/:path*/', '/cuenta', '/cuenta/', '/ar', '/ar/',
        '/terminos', '/terminos/', '/privacidad', '/privacidad/', '/fabricantes', '/fabricantes/'],
};

export default function middleware(request: Request): Response {
    const url = new URL(request.url);
    const host = (request.headers.get('host') ?? url.host).split(':')[0].toLowerCase();
    // en una vista previa, ?como-dominio enseña lo que haría monoatelier.org
    const prueba = process.env.VERCEL_ENV === 'preview' && url.searchParams.has('como-dominio');
    if (!DOMINIO.test(host) && !prueba) return next();

    const ruta = url.pathname;
    const ir = (a: string) => new Response(null, { status: 308, headers: { location: `https://${host}${a}${url.search}` } });

    // una sola dirección por página: /sitio/cuenta/ → /cuenta/
    if (ruta === '/sitio' || ruta.startsWith('/sitio/')) {
        // "/sitio//otro.com" no puede volverse "//otro.com", que es otro sitio
        return ir('/' + ruta.slice(6).replace(/^\/+/, '').replace(/index\.html$/, ''));
    }
    if (ruta === '/index.html') return ir('/');
    if (ruta === '/') {
        if (url.searchParams.has('ar')) return next();
        url.pathname = '/sitio/';
        return rewrite(url);
    }
    const pagina = ruta.replace(/\//g, '');
    if (!PAGINAS.includes(pagina)) return next();
    // sin la diagonal final se romperían los enlaces relativos
    if (!ruta.endsWith('/')) return ir(ruta + '/');
    url.pathname = `/sitio/${pagina}/`;
    return rewrite(url);
}
