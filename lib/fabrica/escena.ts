/**
 * El proyecto en 3D: cada pieza del despiece es una caja en su lugar. Encima
 * se ponen los volúmenes que no se cortan (cubierta, aparatos, muros) sólo
 * para que se entienda el espacio.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ALTO_BASE, PROF_BASE, T, type Armado, type Proyecto, type Resultado } from './motor';
import { plantaDe } from './propuesta';
import { colorDe } from './colores';

/** Veta dibujada: líneas largas y finas sobre el color del tablero. */
function veta(hex: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 1024;
    const g = c.getContext('2d')!;
    g.fillStyle = hex;
    g.fillRect(0, 0, 512, 1024);
    let s = 7;
    const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 260; i++) {
        const x = azar() * 512, a = 1 + azar() * 9, fase = azar() * 6;
        g.strokeStyle = azar() > .5 ? `rgba(0,0,0,${.03 + azar() * .1})` : `rgba(255,235,205,${.015 + azar() * .05})`;
        g.lineWidth = .5 + azar() * 2.2;
        g.beginPath();
        for (let y = 0; y <= 1024; y += 32) g.lineTo(x + Math.sin(y / 1024 * Math.PI * 2 + fase) * a, y);
        g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

export interface Escena { pintar: (p: Proyecto, r: Resultado, encuadrar?: boolean) => void; abrir: (si: boolean) => void; mirar: (pos: number[], a: number[]) => void; foto: () => string; tamano: () => void; cerrar: () => void }

export function montarEscena(caja: HTMLElement): Escena {
    const render = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    render.setPixelRatio(Math.min(devicePixelRatio, 2));
    render.shadowMap.enabled = true;
    render.shadowMap.type = THREE.PCFSoftShadowMap;
    render.toneMapping = THREE.ACESFilmicToneMapping;
    render.toneMappingExposure = .95;
    caja.append(render.domElement);
    const escena = new THREE.Scene();
    escena.background = new THREE.Color('#ECECEF');
    const pmrem = new THREE.PMREMGenerator(render);
    escena.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
    escena.environmentIntensity = .5;
    const camara = new THREE.PerspectiveCamera(38, 1, .05, 60);
    const mando = new OrbitControls(camara, render.domElement);
    mando.enableDamping = true;
    mando.maxPolarAngle = Math.PI / 2 - .02;
    const sol = new THREE.DirectionalLight('#FFF4E4', 2.1);
    sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048);
    sol.shadow.bias = -.0004;
    sol.shadow.normalBias = .02;
    escena.add(sol, sol.target);

    let mundo = new THREE.Group(), puertas: { o: THREE.Object3D; giro: number; avance: number }[] = [], abierto = false, sucio = true, vivo = true;
    /** muros con su cara al cuarto: el que da la espalda a la cámara se esconde */
    let deMuro: THREE.Group[] = [];
    const frente = new THREE.Vector3(), hacia = new THREE.Vector3();
    const cubo = new THREE.BoxGeometry(1, 1, 1);
    escena.add(mundo);

    const desechar = () => {
        mundo.traverse(o => {
            const m = o as THREE.Mesh;
            if (m.geometry && m.geometry !== cubo) m.geometry.dispose();
            for (const x of ([] as THREE.Material[]).concat((m.material as any) ?? [])) { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); }
        });
        escena.remove(mundo);
    };

    const pintar = (p: Proyecto, r: Resultado, encuadrar = true) => {
        desechar();
        mundo = new THREE.Group();
        puertas = [];
        const mm = .001, mate = (color: string, rough = .75, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
        const cFrente = colorDe(p.colorFrente, '#C6A67C'), cDos = colorDe(p.colorFrente2, cFrente);
        const mat = {
            casco: mate(colorDe(p.colorCasco, '#F1F0EC'), .7), fondo: mate('#E9E8E4', .8),
            frente: p.veta ? new THREE.MeshStandardMaterial({ map: veta(cFrente), roughness: .55 }) : mate(cFrente, .5),
            frente2: mate(cDos, .5), piedra: mate('#1C1C1F', .22), aparato: mate('#17181A', .16, .3), acero: mate('#B9BCC0', .3, .85),
            muro: mate('#F4F3F1', .95), piso: mate('#D8D5CF', .8), jaladera: mate('#2A2A2C', .35, .6), led: new THREE.MeshBasicMaterial({ color: '#FFE3B0' }),
        };
        const bloque = (g: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, sombra = true) => {
            // motor (x muro, y fondo, z alto) → three (x, y alto, z fondo)
            const o = new THREE.Mesh(cubo, m);
            o.scale.set(sx * mm, sz * mm, sy * mm);
            o.position.set((x + sx / 2) * mm, (z + sz / 2) * mm, (y + sy / 2) * mm);
            o.castShadow = o.receiveShadow = sombra;
            g.add(o);
            return o;
        };
        /** Caja con la veta a escala real y a lo largo de la pieza. */
        const tablero = (sx: number, sy: number, sz: number, acostada: boolean) => {
            const geo = new THREE.BoxGeometry(sx * mm, sz * mm, sy * mm), uv = geo.attributes.uv, pos = geo.attributes.position, nor = geo.attributes.normal;
            const corre = Math.random();
            for (let i = 0; i < uv.count; i++) {
                const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), lado = Math.abs(nor.getX(i)) > .5;
                const h = lado ? z : x, v = Math.abs(nor.getY(i)) > .5 ? z : y;
                uv.setXY(i, (acostada ? v : h) / .6 + corre, (acostada ? h : v) / 1.6 + corre);
            }
            return geo;
        };
        const plantas = plantaDe(p.muros), grupos = p.muros.map((_, i) => {
            const g = new THREE.Group(), q = plantas[i];
            g.position.set(q.x * mm, 0, q.y * mm);
            g.rotation.y = -q.giro * Math.PI / 180;
            mundo.add(g);
            return g;
        });

        deMuro = grupos.filter((_, i) => !p.muros[i].isla);

        for (const a of r.armados) {
            const g = new THREE.Group();
            g.position.set(a.x * mm, a.z * mm, 0);
            grupos[a.muro].add(g);
            for (const q of a.piezas) {
                const { x, y, z, sx, sy, sz } = q.caja, m = mat[q.material], abre = /^(puerta|cajón \d+)/.test(q.nombre) && q.material !== 'fondo';
                const o = new THREE.Mesh(q.material === 'frente' && p.veta ? tablero(sx, sy, sz, q.largo === sx) : cubo, m);
                if (o.geometry === cubo) o.scale.set(sx * mm, sz * mm, sy * mm);
                o.castShadow = o.receiveShadow = true;
                if (!abre) { o.position.set((x + sx / 2) * mm, (z + sz / 2) * mm, (y + sy / 2) * mm); g.add(o); }
                else {
                    const cajon = q.nombre.startsWith('cajón'), izq = q.barrenos[0] ? q.barrenos[0].v < 100 : true, eje = new THREE.Group();
                    eje.position.set((cajon ? x + sx / 2 : izq ? x : x + sx) * mm, (z + sz / 2) * mm, (y + (cajon ? sy / 2 : 0)) * mm);
                    o.position.set(cajon ? 0 : (izq ? 1 : -1) * sx / 2 * mm, 0, cajon ? 0 : sy / 2 * mm);
                    eje.add(o);
                    if (p.apertura === 'jaladera' && (!cajon || q.material === 'frente')) {
                        const largo = cajon ? Math.min(260, sx * .5) : 180, j = new THREE.Mesh(cubo, mat.jaladera);
                        const alto = a.z > 1000 ? -sz / 2 + 140 : a.alto > 1200 ? Math.min(sz / 2 - 120, 1050 - a.z - z - sz / 2) : sz / 2 - 140;
                        j.scale.set((cajon ? largo : 12) * mm, (cajon ? 12 : largo) * mm, 24 * mm);
                        j.position.set(cajon ? 0 : (izq ? 1 : -1) * (sx - 45) * mm, (cajon ? sz / 2 - 45 : alto) * mm, (cajon ? sy / 2 + 12 : sy + 12) * mm);
                        eje.add(j);
                    }
                    g.add(eje);
                    puertas.push({ o: eje, giro: cajon ? 0 : (izq ? -1 : 1) * 1.75, avance: cajon ? .32 * (1 - .22 * (+q.nombre.split(' ')[1] - 1)) : 0 });
                }
                for (const c of q.calados) bloque(g, mat.aparato, x + c.v, y + sy - .5, z + c.u, c.ancho, 1.5, c.largo, false);
            }
            if (p.apertura === 'gola') perfiles(a, g, bloque, mat.jaladera);
            volumenes(a, g, bloque, mat, p);
        }
        // cubierta corrida sobre los muebles bajos de cada muro
        p.muros.forEach((m, i) => {
            if (m.isla) {
                for (const a of r.armados.filter(a => a.muro === i)) bloque(grupos[i], mat.piedra, a.x - 50, -10, ALTO_BASE, a.mueble.ancho + 100, a.prof + 40, 30);
                return;
            }
            let desde: number | null = null;
            const bajos = r.armados.filter(a => a.muro === i && a.z === 0 && a.alto <= ALTO_BASE + 1);
            bajos.forEach((a, k) => {
                const cubre = ['base', 'tarja', 'cajonera', 'especiero', 'relleno', 'hueco'].includes(a.mueble.tipo);
                if (cubre && desde === null) desde = a.x;
                const sig = bajos[k + 1], corta = !cubre || !sig || Math.abs(sig.x - a.x - a.mueble.ancho) > 1;
                if (desde !== null && corta) { const fin = cubre ? a.x + a.mueble.ancho : a.x; if (fin > desde) bloque(grupos[i], mat.piedra, desde, 0, ALTO_BASE, fin - desde, PROF_BASE + 25, 30); desde = null; }
            });
            // de un solo lado: visto por detrás el muro no estorba
            const pared = new THREE.Mesh(new THREE.PlaneGeometry(m.largo * mm, m.alto * mm), mat.muro);
            pared.position.set(m.largo / 2 * mm, m.alto / 2 * mm, -.004);
            pared.receiveShadow = true;
            grupos[i].add(pared);
        });

        const caja3 = new THREE.Box3().setFromObject(mundo), c = caja3.getCenter(new THREE.Vector3()), t = caja3.getSize(new THREE.Vector3());
        const piso = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat.piso);
        piso.rotation.x = -Math.PI / 2;
        piso.receiveShadow = true;
        mundo.add(piso);
        const R = Math.max(t.x, t.z, t.y) / 2 + .6;
        sol.position.set(c.x + R * .7, t.y + R * 1.5, c.z + R * 1.6);
        sol.target.position.copy(c);
        Object.assign(sol.shadow.camera, { left: -R * 1.5, right: R * 1.5, top: R * 1.5, bottom: -R * 1.5, far: R * 8 });
        sol.shadow.camera.updateProjectionMatrix();
        escena.add(mundo);
        if (encuadrar) {
            // la distancia justa para que quepan las ocho esquinas del proyecto
            const varios = p.muros.length > 1, dir = new THREE.Vector3(varios ? .62 : .32, varios ? .3 : .12, 1).normalize();
            const atras = dir.clone().negate(), lado = new THREE.Vector3().crossVectors(atras, new THREE.Vector3(0, 1, 0)).normalize(), arriba = new THREE.Vector3().crossVectors(lado, atras);
            const tv = Math.tan(camara.fov * Math.PI / 360) * .94, th = tv * camara.aspect;
            let d = 1;
            for (let i = 0; i < 8; i++) {
                const v = new THREE.Vector3(i & 1 ? caja3.max.x : caja3.min.x, i & 2 ? caja3.max.y : caja3.min.y, i & 4 ? caja3.max.z : caja3.min.z).sub(c);
                d = Math.max(d, v.dot(dir) + Math.max(Math.abs(v.dot(lado)) / th, Math.abs(v.dot(arriba)) / tv));
            }
            mando.target.copy(c);
            camara.position.copy(c).addScaledVector(dir, d);
        }
        colocarPuertas();
        sucio = true;
    };
    const colocarPuertas = () => {
        for (const q of puertas) {
            const base = q.o.userData.z ??= q.o.position.z;
            q.o.rotation.y = abierto ? q.giro : 0;
            q.o.position.z = base + (abierto ? q.avance : 0);
        }
        sucio = true;
    };
    mando.addEventListener('change', () => { sucio = true; });
    const tamano = () => {
        const w = caja.clientWidth, h = caja.clientHeight;
        if (!w || !h) return;
        render.setSize(w, h);
        camara.aspect = w / h;
        camara.updateProjectionMatrix();
        sucio = true;
    };
    const mira = new ResizeObserver(tamano);
    mira.observe(caja);
    tamano();
    const dibujar = () => {
        for (const g of deMuro) {
            frente.set(0, 0, 1).applyQuaternion(g.quaternion);
            g.visible = hacia.copy(camara.position).sub(g.position).dot(frente) > 0;
        }
        render.render(escena, camara);
    };
    const paso = () => {
        if (!vivo) return;
        requestAnimationFrame(paso);
        if (!caja.clientWidth) return;
        mando.update();
        if (sucio) { sucio = false; dibujar(); }
    };
    paso();
    return {
        pintar, tamano,
        abrir: si => { abierto = si; colocarPuertas(); },
        mirar: (pos, a) => { camara.position.set(pos[0], pos[1], pos[2]); mando.target.set(a[0], a[1], a[2]); mando.update(); sucio = true; },
        foto: () => { mando.update(); dibujar(); return render.domElement.toDataURL('image/png'); },
        cerrar: () => { vivo = false; mira.disconnect(); desechar(); mando.dispose(); pmrem.dispose(); render.dispose(); render.domElement.remove(); },
    };
}

type Bloque = (g: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, sombra?: boolean) => THREE.Mesh;

/** Aparatos y perfiles: se ven, no se cortan. */
function volumenes(a: Armado, g: THREE.Object3D, bloque: Bloque, mat: Record<string, THREE.Material>, p: Proyecto) {
    const w = a.mueble.ancho, f = a.prof;
    if (a.mueble.tipo === 'refrigerador') {
        const alto = a.alto - (a.mueble.gabinete ?? 300) - 60;
        bloque(g, mat.acero, 40, 20, 15, w - 80, f + 30, alto);
        bloque(g, mat.aparato, w / 2 - 2, f + 50, 15, 4, 1.5, alto, false);
    }
    if (a.mueble.tipo === 'torre') {
        const h = a.mueble.horno ?? 600, m = a.mueble.micro ?? 400;
        bloque(g, mat.aparato, T, 40, 800 + T, w - 2 * T, f - 25, h);
        bloque(g, mat.acero, 70, f + 16, 800 + T + h - 95, w - 140, 26, 16);
        if (m) bloque(g, mat.aparato, T, 40, 800 + 2 * T + h, w - 2 * T, f - 25, m);
    }
    if (a.mueble.tipo === 'tarja') {
        bloque(g, mat.acero, w / 2 - 280, 110, ALTO_BASE + 30.5, 560, 400, 1.5, false);
        bloque(g, mat.aparato, w / 2 - 255, 135, ALTO_BASE + 32, 510, 350, .8, false);
        bloque(g, mat.acero, w / 2 - 12, 60, ALTO_BASE + 30, 24, 24, 330);
        bloque(g, mat.acero, w / 2 - 12, 60, ALTO_BASE + 350, 24, 190, 24);
    }
    if (a.mueble.tipo === 'isla') bloque(g, mat.aparato, w / 2 - 300, f - 560, ALTO_BASE + 30, 600, 500, 5);
    if (p.led && a.mueble.tipo === 'alacena' && a.z < 1700) bloque(g, mat.led, 20, f - 60, -3, w - 40, 14, 3, false);
}

/** El perfil gola, donde cada frente deja su hueco. */
function perfiles(a: Armado, g: THREE.Object3D, bloque: Bloque, m: THREE.Material) {
    const frentes = a.piezas.filter(q => /^(puerta|frente$|cajón \d+ frente$)/.test(q.nombre));
    const vertical = a.mueble.tipo === 'despensa' || a.mueble.tipo === 'lavado';
    for (const q of frentes) {
        const { x, y, z, sx, sz } = q.caja, H = 45;
        if (vertical) { const izq = q.barrenos[0]?.v < 100; bloque(g, m, izq ? x + sx : x - H / 2, y - 2, z, H / 2 + (frentes.length === 1 ? H / 2 : 0), 3, sz, false); }
        else if (a.mueble.tipo === 'alacena') bloque(g, m, x, y - 2, z - H, sx, 3, H, false);
        else if (a.mueble.tipo !== 'refrigerador' && !q.nombre.includes('arriba')) bloque(g, m, x, y - 2, z + sz, sx, 3, H, false);
    }
}
