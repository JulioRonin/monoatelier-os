"""
Texturas de la escena del bar: piedra blanca veteada, madera entintada y piso.

Se calculan, no se bajan de ningún banco: ruido fractal hecho en frecuencia
(por eso repiten sin costura) deformado para que las vetas serpenteen como en
una placa real. Las mismas imágenes visten el render de Blender, el modelo en
tiempo real y el de realidad aumentada, así que los tres enseñan la misma pieza.

    python texturas.py <carpeta>
"""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

N = 2048


def ruido(semilla, beta=2.0, corte=1, ax=1.0, ay=1.0, n=N):
    """Ruido fractal periódico, media 0 y desviación 1. ax/ay lo estiran."""
    rng = np.random.default_rng(semilla)
    fx = np.fft.fftfreq(n)[None, :] * n * ax
    fy = np.fft.fftfreq(n)[:, None] * n * ay
    f = np.sqrt(fx ** 2 + fy ** 2)
    f[0, 0] = 1
    amp = np.where(f < corte, 0, f ** (-beta / 2 - 0.5))
    esp = amp * np.exp(2j * np.pi * rng.random((n, n)))
    r = np.fft.ifft2(esp).real
    return (r - r.mean()) / r.std()


def deformar(im, dx, dy):
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    return map_coordinates(im, [y + dy, x + dx], order=1, mode='wrap')


def vetas(semilla, ancho, corte, deforma, sesgo=1.0):
    """Líneas de nivel cero de un ruido suave: así corren las vetas del mármol.

    La base es muy suave (curvas largas); la deformación grande las hace
    serpentear y la fina les da el borde quebrado."""
    base = ruido(semilla, 5.0, corte, ax=sesgo)
    dx = ruido(semilla + 1, 4.0, 2) * deforma + ruido(semilla + 4, 2.6, 14) * 9
    dy = ruido(semilla + 2, 4.0, 2) * deforma + ruido(semilla + 5, 2.6, 14) * 9
    base = deformar(base, dx, dy)
    gy, gx = np.gradient(gaussian_filter(base, 3, mode='wrap'))
    d = np.abs(base) / (np.sqrt(gx ** 2 + gy ** 2) + 2e-4)      # distancia en píxeles a la línea
    grosor = ancho * np.clip(0.5 + 0.75 * ruido(semilla + 3, 3.4, 3), 0.12, 2.4)
    return np.exp(-(d / grosor) ** 1.8), d


def guardar(rgb, ruta):
    Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)).save(ruta, quality=90)


def piedra(ruta, semilla=11, gris=(0.50, 0.50, 0.51), fuerza=1.0, corte=1, grueso=15):
    base = np.ones((N, N, 3)) * np.array([0.925, 0.922, 0.915])
    nube = ruido(semilla + 50, 4.2, 1)
    base -= (np.clip(nube, 0, 2.5) * 0.016)[..., None] * np.array([1.0, 0.95, 0.9])
    gris, dorado = np.array(gris), np.array([0.62, 0.58, 0.53])
    presencia = np.clip(ruido(semilla + 60, 4.4, 1) * 0.55 + 0.62, 0.0, 1)
    v, d = vetas(semilla, grueso, corte, 110, 1.5)               # la veta madre
    halo = np.exp(-(d / 70) ** 1.1) * 0.16 * presencia           # y su sombra
    base = base * (1 - halo[..., None]) + gris * halo[..., None]
    a = (v * 0.78 * presencia * fuerza)[..., None]
    base = base * (1 - a) + gris * a
    # las finas, que se desprenden de la madre: más presentes cerca de ella
    cerca = 0.25 + 0.75 * np.exp(-(d / 210) ** 1.4)
    for k, (c, w, f, col) in enumerate(((3, 3.2, 0.50, gris), (5, 2.0, 0.40, dorado))):
        v2, _ = vetas(semilla + 100 + 10 * k, w, c, 70)
        a = (v2 * f * cerca * presencia * fuerza)[..., None]
        base = base * (1 - a) + col * a
    guardar(base, ruta)


def madera(ruta, semilla=31):
    """Abedul entintado ámbar: fibra corrida en Y, manchas suaves de tinte."""
    fibra = ruido(semilla, 1.5, 1, ax=1.0, ay=14.0)
    fibra = deformar(fibra, ruido(semilla + 1, 3.0, 1, ay=2.0) * 26, np.zeros((N, N)))
    poro = np.clip(ruido(semilla + 2, 0.7, 8, ax=1.0, ay=26.0), 0.9, 4) - 0.9
    anillo = np.sin(deformar(np.tile(np.linspace(0, 2 * np.pi * 9, N, endpoint=False), (N, 1)),
                             ruido(semilla + 3, 3.2, 1, ay=2.6) * 150, np.zeros((N, N))))
    mancha = gaussian_filter(ruido(semilla + 4, 2.6, 2), 8, mode='wrap')
    t = 0.5 + 0.085 * fibra + 0.075 * anillo + 0.035 * mancha - 0.09 * poro
    t = np.clip(t, 0, 1)[..., None]
    oscuro, medio, claro = map(np.array, ([0.30, 0.165, 0.085], [0.49, 0.300, 0.160], [0.63, 0.42, 0.25]))
    rgb = np.where(t < 0.5, oscuro + (medio - oscuro) * t * 2, medio + (claro - medio) * (t - 0.5) * 2)
    guardar(rgb, ruta)


if __name__ == '__main__':
    c = sys.argv[1]
    solo = sys.argv[2] if len(sys.argv) > 2 else ''   # 'piedra' o 'madera' para rehacer sólo esa
    if solo != 'madera':
        piedra(f'{c}/piedra.jpg', 11)
        piedra(f'{c}/piso.jpg', 97, (0.44, 0.45, 0.47), 0.95, 1, 20)
    if solo != 'piedra':
        madera(f'{c}/madera.jpg')
