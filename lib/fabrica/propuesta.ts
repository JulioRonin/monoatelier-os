/**
 * Propuesta de distribución: con el largo, el alto y lo que se quiere, reparte
 * muebles que sí se pueden construir y ajusta los anchos para llenar el muro.
 */
import { ALTURA_AEREO, ANCHOS, ES_ALTO, NOMBRE_MUEBLE, altoDeAltos, puertasPara, type FilaAerea, type Mueble, type Muro, type TipoMueble } from './motor';

export type Deseo = 'tarja' | 'cajonera' | 'torre' | 'despensa' | 'refrigerador' | 'especiero' | 'alacenas';

const DE_FABRICA: Partial<Record<TipoMueble, Mueble>> = {
    refrigerador: { tipo: 'refrigerador', ancho: 950, fijo: true },
    despensa: { tipo: 'despensa', ancho: 600 },
    torre: { tipo: 'torre', ancho: 600, fijo: true },
    tarja: { tipo: 'tarja', ancho: 900 },
    especiero: { tipo: 'especiero', ancho: 200, fijo: true },
    cajonera: { tipo: 'cajonera', ancho: 600, cajones: 3 },
    base: { tipo: 'base', ancho: 600 },
    alacena: { tipo: 'alacena', ancho: 600 },
    relleno: { tipo: 'relleno', ancho: 50, fijo: true },
    hueco: { tipo: 'hueco', ancho: 760, fijo: true },
    isla: { tipo: 'isla', ancho: 900, prof: 1800, cajones: 3, fijo: true },
    lavado: { tipo: 'lavado', ancho: 1600, prof: 700, fijo: true },
};
export const nuevoMueble = (tipo: TipoMueble): Mueble => ({ ...DE_FABRICA[tipo]! });

/** Reparte `total` entre los que se pueden mover. null si no hay forma. */
export function repartir(muebles: Mueble[], total: number): Mueble[] | null {
    const limites = (m: Mueble): [number, number] => {
        const [a, b] = ANCHOS[m.tipo];
        // una despensa o una base de más de 900 sólo si ya la pidieron así
        return m.fijo ? [m.ancho, m.ancho] : [a, Math.max(m.ancho, Math.min(b, 900))];
    };
    const L = muebles.map(limites);
    const min = L.reduce((s, l) => s + l[0], 0), max = L.reduce((s, l) => s + l[1], 0);
    if (total < min - 0.5 || total > max + 0.5) return null;
    // se escala todo por igual y lo que choque con su límite se queda ahí
    let a = 0, b = 50;
    const suma = (k: number) => muebles.reduce((s, m, i) => s + Math.min(L[i][1], Math.max(L[i][0], m.ancho * k)), 0);
    for (let n = 0; n < 60; n++) { const k = (a + b) / 2; if (suma(k) < total) a = k; else b = k; }
    const anchos = muebles.map((m, i) => Math.min(L[i][1], Math.max(L[i][0], m.ancho * b)));
    const red = anchos.map((w, i) => (L[i][0] === L[i][1] ? w : Math.min(L[i][1], Math.max(L[i][0], Math.round(w / 10) * 10))));
    let falta = Math.round((total - red.reduce((s, w) => s + w, 0)) * 10) / 10;
    // el sobrante del redondeo lo toman los más anchos que todavía tengan juego
    for (const i of red.map((_, i) => i).sort((p, q) => red[q] - red[p])) {
        const nuevo = Math.min(L[i][1], Math.max(L[i][0], red[i] + falta));
        falta = Math.round((falta - (nuevo - red[i])) * 10) / 10;
        red[i] = nuevo;
        if (!falta) break;
    }
    return falta ? null : muebles.map((m, i) => ({ ...m, ancho: red[i], puertas: m.tipo !== 'cajonera' && m.puertas && Math.abs(red[i] - m.ancho) > 1 ? puertasPara(red[i]) : m.puertas }));
}

/** Las alacenas siguen los cortes de los muebles de abajo. */
export function alacenasSobre(piso: Mueble[]): Mueble[] {
    let i = 0;
    while (i < piso.length && ES_ALTO.has(piso[i].tipo)) i++;
    const libres: number[] = [];
    for (; i < piso.length && !ES_ALTO.has(piso[i].tipo); i++) libres.push(piso[i].ancho);
    const [min, max] = ANCHOS.alacena, salida: number[] = [];
    let junta = 0;
    for (const w of libres) {
        junta += w;
        if (junta < min) continue;
        // uno angosto se junta con su vecino; si el par pasa del máximo, se parte
        if (junta > max) { salida.push(junta / 2, junta / 2); } else salida.push(junta);
        junta = 0;
    }
    if (junta) { if (salida.length && salida[salida.length - 1] + junta <= max) salida[salida.length - 1] += junta; else if (junta >= min) salida.push(junta); }
    return salida.map(ancho => ({ tipo: 'alacena', ancho }));
}

/** Filas de alacenas que llenan hasta el plafón, dejando de 5 cm en adelante para la cenefa. */
export function filasPara(alto: number, muebles: Mueble[], z = ALTURA_AEREO): FilaAerea[] {
    const libre = Math.floor((alto - z - 50) / 10) * 10;
    const copia = () => muebles.map(m => ({ ...m }));
    if (!muebles.length || libre < 300) return [];
    if (libre <= 900) return [{ alto: libre, muebles: copia() }];
    return [{ alto: 400, muebles: copia(), frente2: true }, { alto: Math.min(900, libre - 400), muebles: copia() }];
}

export function proponer(nombre: string, largo: number, alto: number, deseos: Set<Deseo>): { muro: Muro; fuera: string[] } {
    const fuera: string[] = [];
    const orden: TipoMueble[] = ['refrigerador', 'despensa', 'torre', 'tarja', 'especiero', 'cajonera'];
    const prioridad: TipoMueble[] = ['tarja', 'cajonera', 'refrigerador', 'torre', 'despensa', 'especiero'];
    let elegidos = orden.filter(t => deseos.has(t as Deseo)).map(nuevoMueble);
    if (alto < 1950) {
        for (const m of elegidos.filter(m => ES_ALTO.has(m.tipo))) fuera.push(`${NOMBRE_MUEBLE[m.tipo]}: necesita al menos 1.95 m de alto.`);
        elegidos = elegidos.filter(m => !ES_ALTO.has(m.tipo));
    }
    const minimo = (ms: Mueble[]) => ms.reduce((s, m) => s + (m.fijo ? m.ancho : ANCHOS[m.tipo][0]), 0);
    while (elegidos.length && minimo(elegidos) > largo) {
        const quita = [...prioridad].reverse().find(t => elegidos.some(m => m.tipo === t))!;
        elegidos = elegidos.filter(m => m.tipo !== quita);
        fuera.push(`${NOMBRE_MUEBLE[quita]}: no cabe con lo demás en ${(largo / 1000).toFixed(2)} m.`);
    }
    // lo que sobra se llena con muebles bajos de 60 a 90
    const resto = largo - elegidos.reduce((s, m) => s + m.ancho, 0);
    if (resto >= 300) {
        const n = Math.max(1, Math.round(resto / 750));
        for (let i = 0; i < n; i++) elegidos.push({ tipo: 'base', ancho: Math.min(900, resto / n) });
    }
    let piso = repartir(elegidos, largo) ?? repartir([...elegidos, { tipo: 'base', ancho: 300 }], largo);
    if (!piso) {
        // sólo quedaron muebles fijos: se ensanchan los que admiten holgura
        let hueco = largo - elegidos.reduce((s, m) => s + m.ancho, 0);
        for (const m of elegidos) if (hueco > 0 && (m.tipo === 'refrigerador' || m.tipo === 'torre')) {
            const mas = Math.min(hueco, ANCHOS[m.tipo][1] - m.ancho);
            m.ancho += mas; hueco -= mas;
        }
        piso = hueco >= 20 && hueco <= 200 ? [...elegidos, { tipo: 'relleno', ancho: hueco, fijo: true }] : elegidos;
    }
    for (const m of piso) if (ES_ALTO.has(m.tipo)) m.alto = altoDeAltos({ alto });
    const aereos = deseos.has('alacenas') ? filasPara(alto, alacenasSobre(piso)) : [];
    if (deseos.has('alacenas') && !aereos.length) fuera.push('Alacenas: no queda alto o largo suficiente arriba.');
    return { muro: { nombre, largo, alto, piso, aereos, cenefa: true }, fuera };
}

/** Vuelve a cuadrar un muro que se editó a mano. Dice qué no se pudo. */
export function ajustarMuro(muro: Muro): { muro: Muro; aviso: string | null } {
    if (muro.isla) return { muro, aviso: null };
    let piso = muro.piso.filter(m => m.tipo !== 'relleno');
    let nuevo = repartir(piso, muro.largo);
    if (!nuevo) {
        const max = piso.map(m => (m.fijo ? m : { ...m, ancho: Math.min(900, ANCHOS[m.tipo][1]) }));
        const falta = muro.largo - max.reduce((s, m) => s + m.ancho, 0);
        if (falta >= 20 && falta <= 200) nuevo = [...max, { tipo: 'relleno', ancho: falta, fijo: true }];
        else return { muro, aviso: falta > 0
            ? `Faltan muebles: aun con el ancho máximo sobran ${Math.round(falta / 10)} cm. Agrega otro.`
            : `No caben: aun con el ancho mínimo se pasan del largo. Quita uno.` };
    }
    piso = nuevo;
    for (const m of piso) if (ES_ALTO.has(m.tipo)) m.alto = altoDeAltos(muro);
    const arriba = alacenasSobre(piso);
    return { muro: { ...muro, piso, aereos: muro.aereos.length ? filasPara(muro.alto, arriba, muro.alturaAereo) : [] }, aviso: null };
}

/** Dónde va cada muro en la planta cuando nadie lo dijo: atrás, derecha, izquierda, enfrente. */
export function plantaDe(muros: Muro[]): { x: number; y: number; giro: number }[] {
    const L0 = muros.find(m => !m.isla)?.largo ?? 2400, esquina = 650;
    let n = 0, islas = 0;
    return muros.map(m => {
        if (m.planta) return m.planta;
        if (m.isla) {
            const p = m.piso[0]?.prof ?? 1800;
            return { x: L0 / 2 + p / 2, y: 1750 + islas++ * 2200, giro: 90 };
        }
        const i = n++;
        if (i === 0) return { x: 0, y: 0, giro: 0 };
        if (i === 1) return { x: L0, y: esquina, giro: 90 };
        if (i === 2) return { x: 0, y: esquina + m.largo, giro: 270 };
        return { x: m.largo, y: 4200 + (i - 3) * 2500, giro: 180 };
    });
}
