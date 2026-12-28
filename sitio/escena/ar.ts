/**
 * Realidad aumentada con lo que cada teléfono ya trae, sin instalar nada:
 * Quick Look en iPhone y iPad (USDZ), Scene Viewer en Android (GLB).
 *
 * Aquí sólo se averigua con qué se está abriendo. Lanzarla es cosa de la
 * página /ar/, con enlaces de verdad: un toque directo es lo único que los dos
 * teléfonos aceptan siempre.
 */
export type Aparato = 'ios' | 'android' | 'computadora';

export function aparato(ua = navigator.userAgent, puntos = navigator.maxTouchPoints): Aparato {
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && puntos > 1)) return 'ios';   // el iPad dice ser Mac
    return /Android/i.test(ua) ? 'android' : 'computadora';
}

/** Instagram, Facebook, TikTok y compañía abren las páginas en un navegador
 *  propio que no sabe lanzar la realidad aumentada. */
export function navegadorPrestado(ua = navigator.userAgent): boolean {
    if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|TikTok|musical_ly|BytedanceWebview|Snapchat|Pinterest|LinkedInApp|Twitter/i.test(ua)) return true;
    if (/Android/i.test(ua)) return /; wv\)/.test(ua);
    return /iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua);
}
