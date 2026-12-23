/**
 * Realidad aumentada con lo que cada teléfono ya trae, sin instalar nada:
 * Quick Look en iPhone y iPad (USDZ), Scene Viewer en Android (GLB).
 */
import glb from './modelos/bar-ar.glb?url';
import usdz from './modelos/bar-ar.usdz?url';

export type Telefono = 'ios' | 'android' | null;

export function telefono(): Telefono {
    const a = document.createElement('a');
    if (a.relList?.supports?.('ar')) return 'ios';
    return /android/i.test(navigator.userAgent) ? 'android' : null;
}

export function abrirAR(cual: 'ios' | 'android') {
    const a = document.createElement('a');
    if (cual === 'ios') {
        a.rel = 'ar';
        a.href = usdz;
        a.append(document.createElement('img'));      // Quick Look exige una imagen dentro del enlace
    } else {
        const archivo = new URL(glb, location.href).href;
        const respaldo = encodeURIComponent(location.href.split('#')[0]);
        a.href = `intent://arvr.google.com/scene-viewer/1.0?file=${encodeURIComponent(archivo)}`
            + `&mode=ar_preferred&resizable=false&title=${encodeURIComponent('Bar, Mono Atelier')}`
            + '#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;'
            + `S.browser_fallback_url=${respaldo};end;`;
    }
    a.style.display = 'none';
    document.body.append(a);
    a.click();
    a.remove();
}
