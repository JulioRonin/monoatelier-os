import '@fontsource-variable/jost/wght.css';
import { abrirAR, telefono } from '../escena/ar';

const boton = document.querySelector<HTMLButtonElement>('[data-abrir-ar]')!;
const cual = telefono();
if (cual) {
    boton.addEventListener('click', () => abrirAR(cual));
} else {
    boton.hidden = true;
    document.querySelector('[data-ayuda]')!.textContent =
        'Esto se ve con la cámara de un iPhone, iPad o Android. Abre esta misma dirección en tu teléfono.';
}
