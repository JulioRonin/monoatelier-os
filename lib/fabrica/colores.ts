/** Colores de tablero que se pueden elegir: nombre comercial genérico, tono y si llevan veta. */
export const COLORES: { nombre: string; hex: string; veta: boolean }[] = [
    { nombre: 'Blanco', hex: '#F1F0EC', veta: false },
    { nombre: 'Arena', hex: '#CDBFA8', veta: false },
    { nombre: 'Gris claro', hex: '#B4B5B6', veta: false },
    { nombre: 'Grafito', hex: '#3E4145', veta: false },
    { nombre: 'Negro', hex: '#1E1E20', veta: false },
    { nombre: 'Encino claro', hex: '#C6A67C', veta: true },
    { nombre: 'Nogal', hex: '#7A5438', veta: true },
    { nombre: 'Nogal oscuro', hex: '#4D3424', veta: true },
];
export const colorDe = (nombre: string | undefined, si: string) => COLORES.find(c => c.nombre === nombre)?.hex ?? si;
export const tieneVeta = (nombre: string | undefined) => !!COLORES.find(c => c.nombre === nombre)?.veta;
