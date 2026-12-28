/**
 * La escena del bar, en tres modos:
 *
 *   recorrido  la visita guiada: la cámara camina de parada en parada por el
 *            modelo en vivo y, al llegar, la imagen se vuelve el render de esa
 *            misma cámara. Paradas, textos y cámaras: recorrido.json
 *   modelo   three.js en vivo: se gira, se abren puertas, se cambian acabados
 *   render   cuadros hechos en Blender (Cycles) sobre el mismo arco; al girar
 *            se pasa de uno a otro, así que lo hiperrealista también se recorre
 *
 * Los encuadres salen de camara.json y recorrido.json, los mismos que usó
 * Blender: por eso al cambiar de modo el bar no brinca. Todo lo genera sitio/escena/bar.py.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import CAMARA from './modelos/camara.json';
import PARADAS from './recorrido.json';
import modeloUrl from './modelos/bar.glb?url';
import entornoUrl from './modelos/entorno.hdr?url';
import { aparato } from './ar';
import { ligaAR } from '../publico';

const CUADROS = Object.entries(import.meta.glob('./cuadros/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .sort(([a], [b]) => a.localeCompare(b)).map(([, url]) => url);

const FOTOS = Object.fromEntries(Object.entries(import.meta.glob('./recorrido/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
    .map(([ruta, url]) => [ruta.split('/').pop()!.replace('.webp', ''), url]));

type Modo = 'recorrido' | 'modelo' | 'render';
interface Vista { p: THREE.Vector3; t: THREE.Vector3; fov: number }
// Blender (Z arriba) → three (Y arriba): (x, y, z) → (x, z, −y)
const aThree = ([x, y, z]: number[]) => new THREE.Vector3(x, z, -y);
const PUNTOS: Vista[] = PARADAS.map(p => ({ p: aThree(p.pos), t: aThree(p.objetivo), fov: p.fov }));

const rad = THREE.MathUtils.degToRad;
const limitar = THREE.MathUtils.clamp;

export async function montarVisor(visor: HTMLElement) {
    const $ = <T extends HTMLElement>(s: string) => visor.querySelector<T>(s)!;
    const marco = $('[data-marco]'), poster = $<HTMLImageElement>('[data-poster]'), aviso = $('[data-aviso]');
    const lienzo = $<HTMLCanvasElement>('[data-lienzo-render]'), ajustes = $('[data-ajustes]');
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ── cámara: un ángulo sobre el arco, compartido por los dos modos ──────
    let az = CAMARA.az_min + (CAMARA.az_max - CAMARA.az_min) * 16 / (CAMARA.cuadros - 1);
    let meta = az, impulso = 0, el = CAMARA.elevacion, metaEl = el;
    let modo: Modo = 'recorrido';
    let enVista = true, sucio = true;

    const decir = (t: string | null) => { if (t) aviso.textContent = t; aviso.classList.toggle('es-oculto', !t); };

    // ── arrastre, con inercia corta ────────────────────────────────────────
    let toque: { x: number; y: number; t: number } | null = null, usado = false, inicioX = 0;
    marco.addEventListener('pointerdown', e => {
        toque = { x: e.clientX, y: e.clientY, t: e.timeStamp };
        inicioX = e.clientX;
        impulso = 0;
        marco.setPointerCapture(e.pointerId);
    });
    marco.addEventListener('pointermove', e => {
        if (!toque || modo === 'recorrido') return;
        const k = 74 / Math.max(420, marco.clientWidth), dx = (e.clientX - toque.x) * k;
        meta = limitar(meta + dx, CAMARA.az_min, CAMARA.az_max);
        if (modo === 'modelo' && e.pointerType === 'mouse') metaEl = limitar(metaEl + (e.clientY - toque.y) * .06, 1, 26);
        impulso = dx / Math.max(8, e.timeStamp - toque.t) * 16;
        toque = { x: e.clientX, y: e.clientY, t: e.timeStamp };
        if (!usado && Math.abs(dx) > 0) { usado = true; decir(null); }
        sucio = true;
    });
    const soltar = () => { toque = null; sucio = true; };
    marco.addEventListener('pointerup', e => {
        // en el recorrido, deslizar pasa de parada
        const dx = e.clientX - inicioX;
        if (toque && modo === 'recorrido' && Math.abs(dx) > 48) pasar(dx < 0 ? 1 : -1);
        soltar();
    });
    marco.addEventListener('pointercancel', soltar);
    marco.addEventListener('dragstart', e => e.preventDefault());
    marco.addEventListener('keydown', e => {
        const paso = { ArrowLeft: -6, ArrowRight: 6 }[e.key];
        if (!paso) return;
        e.preventDefault();
        if (modo === 'recorrido') { pasar(paso > 0 ? 1 : -1); return; }
        meta = limitar(meta + paso, CAMARA.az_min, CAMARA.az_max);
        usado = true; decir(null); sucio = true;
    });

    // ── modo render: el cuadro más cercano al ángulo ───────────────────────
    const fotos: (HTMLImageElement | null)[] = CUADROS.map(() => null);
    const ctx = lienzo.getContext('2d')!;
    let pintado = -1, pidiendo = false;
    const indice = () => Math.round((az - CAMARA.az_min) / (CAMARA.az_max - CAMARA.az_min) * (CUADROS.length - 1));
    const pedirFoto = async (i: number) => {
        if (fotos[i]) return;
        const im = new Image();
        im.src = CUADROS[i];
        await im.decode();
        fotos[i] = im;
        if (modo === 'render') sucio = true;
    };
    const pedirTodas = async () => {
        if (pidiendo) return;
        pidiendo = true;
        const c = indice();
        await pedirFoto(c);
        // de lo que se está viendo hacia afuera, de tres en tres
        const orden = CUADROS.map((_, i) => i).sort((a, b) => Math.abs(a - c) - Math.abs(b - c));
        let fallas = 0;
        while (orden.length) await Promise.all(orden.splice(0, 3).map(i => pedirFoto(i).catch(() => { fallas++; })));
        if (fallas) pidiendo = false;      // al volver a entrar al modo se reintenta
    };
    const pintarRender = () => {
        const i = indice();
        let mejor = -1;
        fotos.forEach((f, k) => { if (f && (mejor < 0 || Math.abs(k - i) < Math.abs(mejor - i))) mejor = k; });
        if (mejor < 0 || mejor === pintado) return;
        const f = fotos[mejor]!;
        if (lienzo.width !== f.naturalWidth) { lienzo.width = f.naturalWidth; lienzo.height = f.naturalHeight; }
        ctx.drawImage(f, 0, 0);
        pintado = mejor;
        lienzo.dataset.cuadro = String(mejor);
    };

    // ── modo modelo ────────────────────────────────────────────────────────
    let vivo: ReturnType<typeof crear> | null = null;
    function crear() {
        const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        renderer.toneMapping = THREE.AgXToneMapping;
        renderer.toneMappingExposure = 1.12;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        const escena = new THREE.Scene();
        escena.background = new THREE.Color(0xb9b4ac);
        const camara = new THREE.PerspectiveCamera(CAMARA.fov_v, 1.6, .05, 40);
        return { renderer, escena, camara, puertas: [] as { o: THREE.Object3D; abre: number; ang: number }[], abiertas: false };
    }
    const encuadrar = () => {
        if (!vivo) return;
        const w = marco.clientWidth, h = marco.clientHeight;
        if (!w || !h) return;
        vivo.camara.aspect = w / h;
        vivo.renderer.setSize(w, h, false);
        sucio = true;
    };
    const orbita = (): Vista => {
        const a = rad(az), e = rad(el), d = CAMARA.distancia, [ox, oy, oz] = CAMARA.objetivo;
        return {
            p: aThree([ox - d * Math.cos(e) * Math.sin(a), oy - d * Math.cos(e) * Math.cos(a), oz + d * Math.sin(e)]),
            t: aThree(CAMARA.objetivo), fov: CAMARA.fov_v,
        };
    };
    let cam: Vista = PUNTOS[0];
    let viaje: { de: Vista; a: () => Vista; t: number; dura: number; fin?: () => void } | null = null;
    const viajar = (a: () => Vista, dura: number, fin?: () => void) => {
        sucio = true;
        if (quieto || !vivo) { viaje = null; cam = a(); fin?.(); return; }
        viaje = { de: cam, a, t: 0, dura, fin };
    };
    const andar = (dt: number) => {
        if (!viaje) { if (modo !== 'recorrido') cam = orbita(); return; }
        viaje.t = Math.min(1, viaje.t + dt / viaje.dura);
        const u = viaje.t, k = u * u * u * (u * (u * 6 - 15) + 10), b = viaje.a();
        cam = {
            p: viaje.de.p.clone().lerp(b.p, k), t: viaje.de.t.clone().lerp(b.t, k),
            fov: THREE.MathUtils.lerp(viaje.de.fov, b.fov, k),
        };
        sucio = true;
        if (u >= 1) { const { fin } = viaje; viaje = null; fin?.(); }
    };
    const mover = () => {
        const c = vivo!.camara, t = Math.tan(rad(cam.fov) / 2);
        // igual que object-fit: cover sobre un cuadro de 1.6: si el marco es más
        // ancho que el render se recorta arriba y abajo; si es más angosto, a los lados
        c.fov = c.aspect > CAMARA.aspecto ? THREE.MathUtils.radToDeg(2 * Math.atan(t * CAMARA.aspecto / c.aspect)) : cam.fov;
        c.updateProjectionMatrix();
        c.position.copy(cam.p);
        c.lookAt(cam.t);
    };

    const materiales: Record<string, THREE.MeshStandardMaterial> = {};
    // la textura es la misma; cada acabado la entinta
    const MADERAS: Record<string, [number, number, number]> = { ambar: [.92, .80, .70], nogal: [.40, .40, .46], ebano: [.115, .13, .17] };
    let piedraBlanca: THREE.Texture | null = null, piedraNegra: THREE.Texture | null = null;

    async function cargarModelo() {
        vivo = crear();
        const { renderer, escena } = vivo;
        const [gltf, hdr] = await Promise.all([
            new GLTFLoader().loadAsync(modeloUrl),
            new HDRLoader().loadAsync(entornoUrl),
        ]);
        const pm = new THREE.PMREMGenerator(renderer);
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        escena.environment = pm.fromEquirectangular(hdr).texture;
        escena.environmentRotation.y = Math.PI / 2;      // el panorama se tomó mirando a la contrabarra
        escena.environmentIntensity = .85;
        hdr.dispose(); pm.dispose();

        const max = renderer.capabilities.getMaxAnisotropy();
        gltf.scene.traverse(o => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            const mat = m.material as THREE.MeshPhysicalMaterial;
            materiales[mat.name] = mat;
            if (mat.map) mat.map.anisotropy = Math.min(8, max);
            const luz = ['led', 'anillo', 'foco'].includes(mat.name), vidrio = ['vidrio', 'ambar', 'oscuro'].includes(mat.name);
            if (luz) { mat.emissiveIntensity = mat.name === 'led' ? 3.2 : 5; mat.toneMapped = true; }
            if (vidrio) {
                // vidrio barato: transparencia y reflejo, sin el pase extra de refracción
                mat.transmission = 0; mat.transparent = true; mat.depthWrite = false; mat.roughness = .06; mat.metalness = 0;
                mat.opacity = { vidrio: .24, ambar: .86, oscuro: .95 }[mat.name as 'vidrio']!;
                if (mat.name === 'vidrio') mat.color.set(0x4a5256);
                if (mat.name === 'ambar') mat.color.set(0x6b2a06);
                if (mat.name === 'oscuro') mat.color.set(0x1a0d08);
            }
            m.castShadow = !luz && !vidrio && !/^(sala|lampara)/.test(m.name);
            m.receiveShadow = !luz && !vidrio;
        });
        escena.add(gltf.scene);

        const llave = new THREE.SpotLight(0xfff1df, 74, 14, .62, .9, 1.7);
        llave.position.set(-2.6, 3.9, 3.7);
        llave.target.position.set(.3, .4, .4);
        llave.castShadow = true;
        llave.shadow.mapSize.set(2048, 2048);
        llave.shadow.radius = 7; llave.shadow.bias = -.0004; llave.shadow.normalBias = .02;
        escena.add(llave, llave.target);
        // las tiras LED: luces de área, delgadas y largas como las de verdad
        RectAreaLightUniformsLib.init();
        const tira = (ancho: number, x: number, y: number, z: number, hx: number, hy: number, hz: number, fuerza: number) => {
            const l = new THREE.RectAreaLight(0xffa25a, fuerza, ancho, .05);
            l.position.set(x, y, z);
            l.lookAt(hx, hy, hz);
            escena.add(l);
        };
        tira(2.8, .16, .985, 1.63, .16, .55, 1.585, 26);            // bajo la cubierta de la barra
        for (const y of [1.35, 1.75, 2.17]) tira(1.45, .36, y, -.50, .36, y - .5, -.50, 13);

        const grados: Record<string, number> = { puerta_izq_sup: 104, puerta_izq_inf: 88, puerta_der_sup: -100, puerta_der_inf: -84 };
        for (const [n, g] of Object.entries(grados)) {
            const o = gltf.scene.getObjectByName(n);
            if (o) vivo.puertas.push({ o, abre: rad(-g), ang: 0 });
        }

        materiales.madera?.color.setRGB(...MADERAS.ambar);
        piedraBlanca = materiales.piedra?.map ?? null;
        marco.append(renderer.domElement);
        renderer.domElement.classList.add('es-oculto');
        renderer.domElement.setAttribute('aria-hidden', 'true');
        encuadrar();
        new ResizeObserver(encuadrar).observe(marco);
        mover();
        await renderer.compileAsync(escena, vivo.camara).catch(() => { });
        renderer.render(escena, vivo.camara);
    }

    let original = true;      // los renders se hicieron con los acabados del proyecto real
    // ── acabados ───────────────────────────────────────────────────────────
    const negativa = (t: THREE.Texture) => {
        // la placa negra es el negativo de la blanca: mismas vetas, al revés
        const im = t.image as HTMLImageElement | ImageBitmap, c = document.createElement('canvas');
        c.width = c.height = 1024;
        const g = c.getContext('2d')!;
        g.drawImage(im as CanvasImageSource, 0, 0, 1024, 1024);
        g.globalCompositeOperation = 'difference';
        g.fillStyle = '#ededee'; g.fillRect(0, 0, 1024, 1024);
        g.globalCompositeOperation = 'color-dodge';
        g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, 1024, 1024);
        const n = new THREE.CanvasTexture(c);
        n.colorSpace = THREE.SRGBColorSpace; n.wrapS = n.wrapT = THREE.RepeatWrapping; n.flipY = t.flipY; n.anisotropy = t.anisotropy;
        n.repeat.copy(t.repeat); n.offset.copy(t.offset);
        return n;
    };
    visor.querySelectorAll<HTMLInputElement>('[data-muestras] input').forEach(r => r.addEventListener('change', () => {
        if (r.name === 'madera' && materiales.madera) {
            materiales.madera.color.setRGB(...MADERAS[r.value]);
        } else if (r.name === 'piedra' && materiales.piedra && piedraBlanca) {
            piedraNegra ??= negativa(piedraBlanca);
            materiales.piedra.map = r.value === 'negra' ? piedraNegra : piedraBlanca;
            materiales.piedra.needsUpdate = true;
        }
        original = !visor.querySelector('[data-muestras] input:checked:not([value="ambar"]):not([value="blanca"])');
        sucio = true;
    }));

    const bPuertas = $<HTMLButtonElement>('[data-puertas]');
    const puertas = (abiertas: boolean) => {
        if (vivo) vivo.abiertas = abiertas;
        bPuertas.setAttribute('aria-pressed', String(abiertas));
        bPuertas.textContent = abiertas ? 'Cerrar puertas' : 'Abrir puertas';
        sucio = true;
    };
    bPuertas.addEventListener('click', () => {
        if (!vivo) return;
        puertas(!vivo.abiertas);
        if (vivo.abiertas && meta > 62) meta = 50;      // de perfil las puertas taparían el bar
        sucio = true;
    });

    // ── cambio de modo ─────────────────────────────────────────────────────
    const botones = visor.querySelectorAll<HTMLButtonElement>('[data-modo-boton]');
    const cambiar = async (a: Modo) => {
        const antes = modo;
        modo = a;
        visor.dataset.modo = a;
        botones.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.modoBoton === a)));
        ajustes.hidden = a !== 'modelo';
        guia.hidden = a !== 'recorrido';
        if (a !== 'render') lienzo.classList.add('es-oculto');
        if (a === 'recorrido') {
            decir(null);
            irA(parada);
        } else if (a === 'modelo') {
            pausar();
            quitarFoto();
            if (antes === 'recorrido') { puertas(false); viajar(orbita, 1.3); }
            decir(usado ? null : 'Arrastra para girar');
        } else {
            pausar();
            metaEl = CAMARA.elevacion;            // los cuadros se hicieron a esta altura
            if (!fotos[indice()]) decir('Cargando el render…');
            try { await pedirFoto(indice()); } catch { decir('El render no cargó. Vuelve a intentarlo.'); return; }
            if (modo !== 'render') return;
            viaje = null;
            pintarRender();
            lienzo.hidden = false;
            lienzo.classList.remove('es-oculto');
            quitarFoto();
            decir(usado ? null : 'Arrastra para girar');
            pedirTodas();
        }
        sucio = true;
    };
    botones.forEach(b => b.addEventListener('click', () => { if (b.dataset.modoBoton !== modo) cambiar(b.dataset.modoBoton as Modo); }));

    // ── recorrido guiado ───────────────────────────────────────────────────
    const guia = $('[data-guia]'), foto = $<HTMLImageElement>('[data-foto-parada]');
    const bAuto = $<HTMLButtonElement>('[data-guia-auto]'), bAtras = $<HTMLButtonElement>('[data-guia-atras]'), bSigue = $<HTMLButtonElement>('[data-guia-sigue]');
    const puntos = PARADAS.map((p, i) => {
        const li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', `${i + 1} de ${PARADAS.length}: ${p.titulo}`);
        b.addEventListener('click', () => { pausar(); irA(i); });
        li.append(b);
        return li;
    });
    $('[data-guia-puntos]').replaceChildren(...puntos);
    const ESPERA = 7;                       // segundos en cada parada cuando avanza solo
    let parada = 0, auto = false, espera = 0;

    const pintarGuia = () => {
        const p = PARADAS[parada];
        $('[data-guia-titulo]').textContent = p.titulo;
        $('[data-guia-texto]').textContent = p.texto;
        puntos.forEach((li, i) => {
            li.classList.toggle('es-vista', i < parada);
            (li.firstChild as HTMLElement).toggleAttribute('aria-current', i === parada);
        });
        bAtras.disabled = parada === 0;
        bSigue.textContent = parada === PARADAS.length - 1 ? 'Volver al inicio' : 'Siguiente';
        visor.dataset.parada = p.clave;
    };
    const pintarAuto = () => {
        bAuto.textContent = auto ? 'Pausar' : 'Reproducir';
        guia.classList.toggle('es-auto', auto);
    };
    const pausar = () => { auto = false; espera = 0; pintarAuto(); };
    bAuto.addEventListener('click', () => {
        if (auto) { pausar(); return; }
        auto = true; espera = 0; pintarAuto();
        irA(parada === PARADAS.length - 1 ? 0 : parada + 1);
    });
    const pasar = (n: number) => {
        pausar();
        irA(n > 0 ? (parada + 1) % PARADAS.length : Math.max(0, parada - 1));
    };
    bAtras.addEventListener('click', () => pasar(-1));
    bSigue.addEventListener('click', () => pasar(1));

    const quitarFoto = () => { foto.classList.add('es-oculto'); delete visor.dataset.foto; };
    const bajarFoto = async (i: number) => { const im = new Image(); im.src = FOTOS[PARADAS[i].clave]; await im.decode(); };
    /** Ya en su lugar: la imagen en vivo se vuelve el render de esa cámara. */
    const llegar = async (i: number) => {
        espera = 0;
        if (vivo && !original) return;      // con otros acabados se queda en vivo
        try { await bajarFoto(i); } catch { return; }
        if (modo !== 'recorrido' || parada !== i || viaje) return;
        foto.src = FOTOS[PARADAS[i].clave];
        foto.alt = `Render del bar: ${PARADAS[i].titulo.toLowerCase()}`;
        foto.hidden = false;
        await foto.decode().catch(() => { });
        if (modo !== 'recorrido' || parada !== i || viaje) return;
        foto.classList.remove('es-oculto');
        visor.dataset.foto = PARADAS[i].clave;
        bajarFoto((i + 1) % PARADAS.length).catch(() => { });
    };
    const irA = (i: number) => {
        parada = i;
        pintarGuia();
        if (vivo && !quieto) quitarFoto();
        puertas(PARADAS[i].puertas);
        const lejos = cam.p.distanceTo(PUNTOS[i].p);
        viajar(() => PUNTOS[i], limitar(1.2 + lejos * .35, 1.4, 2.8), () => llegar(i));
    };

    // ── realidad aumentada ─────────────────────────────────────────────────
    const dialogo = document.querySelector<HTMLDialogElement>('[data-dialogo-ar]');
    $('[data-ar]').addEventListener('click', async () => {
        pausar();
        // en el teléfono, a la página que lanza la cámara con un toque directo
        if (aparato() !== 'computadora') { location.href = new URL('./ar/', location.href.split(/[?#]/)[0]).href; return; }
        if (!dialogo) return;
        const caja = dialogo.querySelector<HTMLElement>('[data-qr]')!;
        if (!caja.childElementCount) {
            const { default: QR } = await import('qrcode');
            const liga = ligaAR();
            caja.innerHTML = await QR.toString(liga, { type: 'svg', margin: 0, color: { dark: '#0C0431', light: '#FFFFFF' } });
            caja.dataset.liga = liga;
        }
        dialogo.showModal();
    });
    dialogo?.querySelector('[data-cerrar-ar]')?.addEventListener('click', () => dialogo.close());
    dialogo?.addEventListener('click', e => { if (e.target === dialogo) dialogo.close(); });

    // ── ciclo: sólo dibuja si algo cambió y se está viendo ─────────────────
    new IntersectionObserver(([e]) => { enVista = e.isIntersecting; sucio ||= enVista; }).observe(marco);
    // Todo avanza por tiempo, no por cuadro: en un teléfono lento las puertas
    // tardan lo mismo en abrir, sólo se ven menos pasos.
    const NITIDO = Math.min(devicePixelRatio, 2);
    let antes = 0, escala = 1, lentos = 0, seguido = false;
    const nitidez = (e: number) => { escala = e; vivo?.renderer.setPixelRatio(NITIDO * e); };
    const cuadro = (ahora: number) => {
        requestAnimationFrame(cuadro);
        const dt = Math.min(1, (ahora - antes) / 1000);
        antes = ahora;
        if (!enVista || document.hidden) { seguido = false; return; }
        if (modo === 'recorrido' && auto && !viaje && (espera += Math.min(dt, .5)) > ESPERA) {
            if (parada < PARADAS.length - 1) irA(parada + 1); else pausar();
        }
        const avance = (ritmo: number) => quieto ? 1 : 1 - Math.exp(-dt * ritmo);
        if (!toque && Math.abs(impulso) > .01) {
            const n = dt * 60;
            meta = limitar(meta + impulso * n, CAMARA.az_min, CAMARA.az_max);
            impulso *= .92 ** n;
            sucio = true;
        }
        if (Math.abs(meta - az) > .01 || Math.abs(metaEl - el) > .01) {
            const k = avance(15);
            az += (meta - az) * k; el += (metaEl - el) * k; sucio = true;
        }
        for (const p of vivo?.puertas ?? []) {
            const fin = vivo!.abiertas ? p.abre : 0;
            if (Math.abs(fin - p.ang) < .001) continue;
            p.ang += (fin - p.ang) * avance(5.5);
            p.o.rotation.y = p.ang;
            sucio = true;
        }
        andar(dt);
        if (!sucio) {
            seguido = false; lentos = 0;
            // ya nada se mueve: se repinta una vez con toda la nitidez
            if (escala < 1 && modo !== 'render' && !toque) { nitidez(1); vivo?.renderer.render(vivo.escena, vivo.camara); }
            return;
        }
        // si no da los 24 cuadros por segundo, se mueve con menos resolución
        if (seguido && modo !== 'render' && dt > .042) { if (++lentos >= 3 && escala > .45) { nitidez(escala * .72); lentos = 0; } }
        else lentos = 0;
        seguido = true;
        sucio = false;
        visor.dataset.angulo = az.toFixed(1);
        if (modo === 'render') pintarRender();
        else if (vivo) { mover(); vivo.renderer.render(vivo.escena, vivo.camara); }
    };

    // el póster ya es un render: se ve bien mientras baja el modelo
    decir('Cargando el modelo…');
    try {
        await cargarModelo();
        vivo!.renderer.domElement.classList.remove('es-oculto');
        // los renders van encima del modelo
        marco.append(foto, lienzo, aviso);
        pintarGuia();
        await llegar(0);
        poster.classList.add('es-oculto');
        decir(null);
        auto = !quieto; pintarAuto();
        visor.dataset.listo = '';
    } catch (e) {
        // sin WebGL (o sin red) queda lo hiperrealista, que son imágenes
        console.warn('El modelo en vivo no está disponible:', e);
        vivo = null;
        marco.append(foto, lienzo, aviso);
        botones.forEach(b => { if (b.dataset.modoBoton === 'modelo') b.disabled = true; });
        await cambiar('recorrido');
        poster.classList.add('es-oculto');
        visor.dataset.listo = '';
    }
    requestAnimationFrame(cuadro);
}
