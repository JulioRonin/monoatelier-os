/**
 * Visor 3D de la portada. Construye el modelo con la misma función que usa la
 * plataforma (lib/forge3d.ts) desde un proyecto REAL del motor: la cocina
 * verde sage de mono-forge/projects/cocina-sage. Lo que el visitante gira es
 * lo que el taller fabrica.
 *
 * demo-cocina.json es ese project.json reducido a lo que se dibuja (nombre,
 * material y colocación de cada panel): sin cliente, notas ni costos.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { construirProyecto, type ForgeProjectData } from '../lib/forge3d';
import demo from './demo-cocina.json';

const ARENA = 0xe5dfd3;

export async function montarVisor(mount: HTMLElement): Promise<void> {
    const data = demo as unknown as ForgeProjectData;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(ARENA);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    mount.prepend(renderer.domElement);

    // la luz del manifiesto de estilo: una ventana lateral suave y relleno cálido
    scene.add(new THREE.HemisphereLight(0xfff6e8, 0xcfc8ba, 1.15));
    const ventana = new THREE.DirectionalLight(0xfff1dc, 2.1);
    ventana.position.set(-3.2, 4.2, 3.4);
    ventana.castShadow = true;
    ventana.shadow.mapSize.set(2048, 2048);
    ventana.shadow.radius = 6;
    ventana.shadow.bias = -0.0004;
    scene.add(ventana);

    const grupo = construirProyecto(data);
    grupo.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        // arista fina en tinta: se lee como dibujo técnico, no como render de catálogo
        const aristas = new THREE.LineSegments(
            new THREE.EdgesGeometry(m.geometry),
            new THREE.LineBasicMaterial({ color: 0x16132f, transparent: true, opacity: 0.28 }),
        );
        m.add(aristas);
    });
    scene.add(grupo);

    const caja = new THREE.Box3().setFromObject(grupo);
    const tam = caja.getSize(new THREE.Vector3());
    const radio = Math.max(tam.x, tam.y, tam.z, 0.5);
    const sombra = caja.clone().expandByScalar(radio);
    Object.assign(ventana.shadow.camera, {
        left: sombra.min.x, right: sombra.max.x, bottom: -radio * 2, top: radio * 2, near: 0.1, far: 20,
    });
    ventana.shadow.camera.updateProjectionMatrix();

    const piso = new THREE.Mesh(
        new THREE.PlaneGeometry(40, 40),
        new THREE.ShadowMaterial({ color: 0x16132f, opacity: 0.16 }),
    );
    piso.rotation.x = -Math.PI / 2;
    piso.receiveShadow = true;
    scene.add(piso);

    const controles = new OrbitControls(camera, renderer.domElement);
    controles.enableDamping = true;
    controles.enablePan = false;
    controles.enableZoom = false; // la rueda es para leer la página, no para atrapar el scroll
    controles.minPolarAngle = Math.PI / 3.2;
    controles.maxPolarAngle = Math.PI / 2.05;
    controles.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    controles.autoRotateSpeed = 0.7;
    controles.target.set(0, tam.y / 2, 0);
    renderer.domElement.addEventListener('pointerdown', () => { controles.autoRotate = false; }, { once: true });

    const ajustar = () => {
        const w = mount.clientWidth, h = mount.clientHeight;
        if (!w || !h) return;
        camera.aspect = w / h;
        // la distancia que deja el modelo completo en cuadro, también en vertical
        const vfov = (camera.fov * Math.PI) / 180;
        const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
        const d = Math.max((tam.y / 2) / Math.tan(vfov / 2), (radio / 2) / Math.tan(hfov / 2)) * 1.42 + tam.z / 2;
        const dir = new THREE.Vector3(0.7, 0.36, 1).normalize();
        camera.position.copy(controles.target).addScaledVector(dir, d);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
    };
    new ResizeObserver(ajustar).observe(mount);
    ajustar();

    // sólo se dibuja mientras está en pantalla
    let enVista = true;
    new IntersectionObserver(([e]) => { enVista = e.isIntersecting; }).observe(mount);
    const cuadro = () => {
        requestAnimationFrame(cuadro);
        if (!enVista || document.hidden) return;
        controles.update();
        renderer.render(scene, camera);
    };
    cuadro();

    const pie = mount.querySelector<HTMLElement>('[data-visor-pie]');
    if (pie) pie.textContent = `${data.nombre} · ${grupo.children.length} piezas · arrastra para girar`;
}
