import '@fontsource-variable/jost/wght.css';
import type { ModelViewerElement } from '@google/model-viewer';
import { aparato, navegadorPrestado } from '../escena/ar';
import { ligaAR } from '../publico';
import { contarVisita } from '../visitas';
import glbReal from '../escena/modelos/bar-ar.glb?url';
import glbMesa from '../escena/modelos/bar-mesa.glb?url';
import usdzReal from '../escena/modelos/bar-ar.usdz?url';
import usdzMesa from '../escena/modelos/bar-mesa.usdz?url';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const cual = aparato(), prestado = navegadorPrestado();
const caso = cual === 'computadora' ? 'computadora' : prestado ? 'prestado' : 'listo';
$(`[data-caso="${caso}"]`).hidden = false;
document.documentElement.dataset.aparato = cual;

// ── el modelo se puede girar aquí mismo: si la cámara falla, algo se ve ───
let visor: ModelViewerElement | null = null;
const cargado = import('@google/model-viewer').then(() => {
    visor = document.createElement('model-viewer') as ModelViewerElement;
    const atributos: Record<string, string> = {
        src: glbReal, alt: 'El bar en 3D. Arrastra para girarlo.', 'camera-controls': '', 'touch-action': 'pan-y',
        ar: '', 'ar-modes': 'scene-viewer webxr', 'ar-placement': 'floor', 'ar-scale': 'auto',
        'camera-orbit': '-34deg 78deg auto', 'shadow-intensity': '1', 'tone-mapping': 'agx', exposure: '1.1', 'interaction-prompt': 'none',
    };
    for (const [k, v] of Object.entries(atributos)) visor.setAttribute(k, v);
    // sin su propio botón: el nuestro está abajo, con la explicación
    const nada = document.createElement('i');
    nada.slot = 'ar-button';
    visor.append(nada);
    visor.addEventListener('load', () => { $('[data-modelo] img').hidden = true; visor!.dataset.listo = ''; });
    visor.addEventListener('ar-status', e => { if ((e as CustomEvent).detail.status === 'failed') falla(); });
    $('[data-modelo]').append(visor);
}).catch(e => console.warn('El modelo 3D no cargó:', e));

function falla() {
    const p = $('[data-falla]');
    p.textContent = cual === 'ios'
        ? 'Tu iPhone no pudo abrir la cámara. Prueba esta página en Safari.'
        : 'Tu teléfono no pudo abrir la cámara. Actualiza la app de Google y "Servicios de Google Play para RA" en Play Store, y vuelve a intentarlo. Mientras, puedes girar el bar aquí arriba.';
    p.hidden = false;
}

// ── tamaño ────────────────────────────────────────────────────────────────
const CONSEJO = {
    real: $('[data-consejo]').textContent!,
    mesa: 'Una maqueta de unos 30 centímetros. Apunta a una mesa con luz y mueve el teléfono despacio hasta que aparezca.',
};
const ios = $<HTMLAnchorElement>('[data-lanzar-ios]'), android = $<HTMLButtonElement>('[data-lanzar-android]');
const tamano = (t: 'real' | 'mesa') => {
    $('[data-consejo]').textContent = CONSEJO[t];
    ios.href = t === 'real' ? usdzReal : usdzMesa;
    cargado.then(() => { if (visor) visor.src = t === 'real' ? glbReal : glbMesa; });
};
document.querySelectorAll<HTMLInputElement>('[name="tamano"]').forEach(r => r.addEventListener('change', () => tamano(r.value as 'real' | 'mesa')));
tamano('real');

if (caso === 'listo' && cual === 'ios') ios.hidden = false;
if (caso === 'listo' && cual === 'android') {
    android.hidden = false;
    android.addEventListener('click', async () => {
        $('[data-falla]').hidden = true;
        if (!visor) await cargado;
        if (!visor) { falla(); return; }
        try { await visor.activateAR(); } catch { falla(); }
    });
}

if (caso === 'prestado') {
    $('[data-prestado]').textContent = cual === 'ios'
        ? 'Esta app no puede abrir la cámara. Toca el menú y elige "Abrir en Safari", o copia la dirección y pégala ahí.'
        : 'Esta app no puede abrir la cámara. Ábrelo en Chrome.';
    if (cual === 'android') {
        const chrome = $<HTMLAnchorElement>('[data-chrome]');
        chrome.href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
        chrome.hidden = false;
        $('[data-copiar]').className = 'enlace';
    }
    $('[data-copiar]').addEventListener('click', async e => {
        const b = e.currentTarget as HTMLButtonElement;
        try { await navigator.clipboard.writeText(ligaAR()); b.textContent = 'Copiada'; } catch { b.textContent = ligaAR(); }
    });
}

if (caso === 'computadora') {
    import('qrcode').then(async ({ default: QR }) => {
        const liga = ligaAR();
        $('[data-qr]').innerHTML = await QR.toString(liga, { type: 'svg', margin: 0, color: { dark: '#0C0431', light: '#FFFFFF' } });
        $('[data-qr]').dataset.liga = liga;
    });
}

contarVisita('ar');
