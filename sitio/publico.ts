/** Dónde vive el sitio de cara al público. */
export const PLATAFORMA = 'https://monoatelieros.vercel.app';

/** ¿Es una dirección que cualquiera puede abrir? Las vistas previas de Vercel
 *  piden sesión, y una copia local no existe fuera de esta computadora. */
export const esPublico = (host = location.hostname) =>
    /^(www\.)?monoatelier\.org$/.test(host) || host === 'monoatelieros.vercel.app';

/** La página de realidad aumentada, siempre en una dirección que un teléfono
 *  ajeno pueda abrir: antes el QR llevaba a donde estuvieras parado. */
export const ligaAR = () => esPublico()
    ? new URL('./ar/', location.href.split(/[?#]/)[0]).href
    : `${PLATAFORMA}/sitio/ar/`;
