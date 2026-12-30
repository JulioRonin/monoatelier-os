/**
 * Cocina de ejemplo: un encargo real de un carpintero que mandó croquis con
 * medidas y renders hechos con IA. Lo que el croquis no decía está en
 * `POR_CONFIRMAR`: nada de esto se corta sin resolverlo.
 */
import type { Proyecto } from './motor';

export const COCINA_EJEMPLO: Proyecto = {
    nombre: 'Cocina nogal con isla',
    apertura: 'gola', led: false, espFrente: 15, veta: true,
    colorCasco: 'Melamina blanca', colorFrente: 'Nogal oscuro', colorFrente2: 'Arena',
    muros: [
        {
            // el muro mide 445, pero el plafón baja a 220 en los primeros 110
            nombre: 'Torres', largo: 1100, alto: 2200, cenefa: true, costados: { izq: true, der: true },
            planta: { x: 0, y: 0, giro: 0 },
            piso: [
                { tipo: 'despensa', ancho: 500, alto: 2100, puertas: 1, fijo: true },
                { tipo: 'torre', ancho: 600, alto: 2100, puertas: 2, fijo: true },
            ],
            aereos: [],
        },
        {
            nombre: 'Muro de tarja', largo: 3350, alto: 2700, cenefa: true, alturaAereo: 1500, costados: { der: true },
            planta: { x: 1100, y: 0, giro: 0 },
            piso: [
                { tipo: 'tarja', ancho: 900, puertas: 2 },
                { tipo: 'cajonera', ancho: 650, cajones: 4 },
                { tipo: 'base', ancho: 600, puertas: 2 },
                { tipo: 'base', ancho: 600, puertas: 2 },
                { tipo: 'base', ancho: 600, puertas: 2 },
            ],
            aereos: [
                { alto: 400, frente2: true, muebles: [{ tipo: 'alacena', ancho: 900, puertas: 2 }, { tipo: 'alacena', ancho: 650, puertas: 1 }, { tipo: 'alacena', ancho: 600, puertas: 2 }, { tipo: 'alacena', ancho: 600, puertas: 2 }, { tipo: 'alacena', ancho: 600, puertas: 2 }] },
                { alto: 650, muebles: [{ tipo: 'alacena', ancho: 900, puertas: 2 }, { tipo: 'alacena', ancho: 650, puertas: 1 }, { tipo: 'alacena', ancho: 600, puertas: 2 }, { tipo: 'alacena', ancho: 600, puertas: 2 }, { tipo: 'alacena', ancho: 600, puertas: 2 }] },
            ],
        },
        {
            nombre: 'Alacena y refrigerador', largo: 2900, alto: 2210, cenefa: true, costados: { der: true },
            planta: { x: 1190, y: 3460, giro: 180 },
            piso: [
                { tipo: 'refrigerador', ancho: 1000, alto: 2100, gabinete: 300, puertas: 2, fijo: true },
                { tipo: 'despensa', ancho: 950, alto: 2100, corte: 700, entrepanos: 1, puertas: 2, fijo: true },
                { tipo: 'despensa', ancho: 950, alto: 2100, entrepanos: 4, puertas: 2, fijo: true },
            ],
            aereos: [],
        },
        {
            nombre: 'Isla', isla: true, largo: 900, alto: 900, cenefa: false,
            planta: { x: 2870, y: 1550, giro: 90 },
            piso: [{ tipo: 'isla', ancho: 900, prof: 1980, cajones: 3, fijo: true }],
            aereos: [],
        },
        {
            nombre: 'Área de lavado', largo: 1660, alto: 2200, cenefa: false,
            planta: { x: -1740, y: 1660, giro: 270 },
            piso: [{ tipo: 'lavado', ancho: 1660, alto: 2190, prof: 1100, puertas: 4, fijo: true }],
            aereos: [],
        },
    ],
};

export const POR_CONFIRMAR: string[] = [
    'Alacena: 170 de refrigerador + 30 de gabinete + 11 de cenefa suman 211 y el espacio mide 221. Se dejaron los 10 cm como aire arriba del refrigerador (hueco de 180).',
    'Alacena: el croquis no trae zoclo y el render sí. Con zoclo de 10 cm dentro de los 210, las puertas de abajo miden 60 cm a la vista, no 70.',
    'Muro de tarja: el croquis marca un saliente de unos 20 cm a 110 cm del arranque. Cae justo detrás de la tarja: hay que medirlo para recortar ese mueble o moverlo.',
    'Plafón: está a 220 en un extremo del muro de 445 y a 270 en el otro. Se supuso que cambia en el centímetro 110, justo donde acaban las torres.',
    'Isla: hay una columna estructural en la esquina junto a la parrilla. El mueble se dibujó completo; falta medir si la columna lo corta.',
    'Isla: la cajonera se dejó de 90 cm con cubierta de 100. Con 100 cm el mueble pide divisor y los cajones se partirían en dos columnas.',
    'Fichas del horno, microondas, parrilla, tarja y refrigerador: de ahí salen los nichos y los recortes.',
    'Fondo: el casco mide 60 cm y con la puerta y el respaldo llega a 61.8. Si los 60 del croquis son totales, se ajusta el casco.',
];
