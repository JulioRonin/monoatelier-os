"""
Revelado editorial de las fotos de proyectos del sitio.

Las fotos originales (teléfono, tal como llegaron) viven en
`docs/Fotos trabajos/` y no se tocan. De ahí salen las del sitio en tres pasos:

  1. RECORTAR   reencuadre: quita lo que distrae (un pasillo al fondo, cables,
                un logotipo ajeno, el brazo de alguien) y deja la proporción
                que pide la galería.
  2. MEJORAR    resolución y nitidez con Higgsfield (Image Upscale, 4K). Es un
                paso manual: se suben los recortes y se bajan las mejoradas.
                Sin ese paso el script usa el recorte tal cual.
  3. REVELAR    corrección de luz y color, y una gradación común para que
                fotos tomadas con luces distintas se lean como una sola serie.

    python3 sitio/proyectos/revelar.py recortar <carpeta>
    python3 sitio/proyectos/revelar.py exportar [<carpeta con las mejoradas> [foto …]]

Nada de esto mueve, borra ni inventa un mueble: recortar es encuadrar y
revelar es luz y color. La mejora de Higgsfield sí redibuja el detalle fino
(veta, textura); donde inventó algo que no estaba —el texto de una etiqueta—
se restauran los píxeles originales (RESTAURAR).

Para agregar una foto: ponla en `docs/Fotos trabajos/`, añade su recorte a
FOTOS, corre los pasos y agrega su <figure> en sitio/index.html.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ORIGINALES = os.path.join(RAIZ, 'docs', 'Fotos trabajos')
SALIDA = os.path.dirname(os.path.abspath(__file__))

# nombre en el sitio → archivo original, recorte (x0, y0, x1, y1) y anchos a exportar
# Los cinco del acordeón salen además a 1600: abiertos ocupan media pantalla.
RETRATO, GRANDE, OBRA = (600, 1200), (800, 1600), (800, 1600)
FOTOS = {
    'bar':                   ('bar.jpeg',           (0, 0, 1200, 1540),     GRANDE),
    'cocina':                ('cocina 1.jpeg',      (60, 90, 1140, 1440),   OBRA),
    'comedor-marmol':        ('Comedor.jpeg',       (0, 400, 960, 1600),    OBRA),   # sin el pasillo del fondo
    'comedor-granito':       ('Comedor 2.jpeg',     (0, 60, 1200, 1560),    RETRATO),
    'comedor-blanco':        ('comedor 1.jpeg',     (0, 50, 1200, 1550),    RETRATO),
    'sala-corporativa':      ('sala 1.jpeg',        (0, 100, 1600, 1100),   GRANDE),
    'sala-barra':            ('sala.jpeg',          (640, 0, 1600, 1200),   RETRATO),   # sin el logotipo ni la pantalla del cliente
    'sala-juntas':           ('juntas.jpeg',        (60, 250, 1140, 1600),  OBRA),   # menos plafón
    'sala-juntas-muro':      ('juntas 1.jpeg',      (240, 220, 1200, 1420), RETRATO),   # sin los cables del piso
    'consultorio-recepcion': ('consultorio.jpeg',   (250, 300, 1200, 1487), RETRATO),   # sin el brazo en primer plano
    'consultorio-espera':    ('consultorio 1.jpeg', (0, 100, 1600, 1100),   GRANDE),
}

# Zonas (en píxeles del recorte) donde la mejora inventó detalle que importa:
# ahí se regresa a los píxeles de la foto original.
RESTAURAR = {
    'comedor-granito': [(520, 285, 635, 665)],   # la botella: su etiqueta salía con letras inventadas
}

# Acercamientos para las figuras de la portada: foto, zona del recorte y ancho.
DETALLES = {
    'detalle-lambrin': ('sala-juntas-muro', (0, 560, 330, 800), 1100),
    'detalle-tela':    ('comedor-marmol',   (90, 390, 560, 860), 1000),
    'detalle-piedra':  ('comedor-granito',  (20, 690, 1130, 1435), 1500),
    'detalle-cascada': ('bar',              (310, 780, 760, 1340), 1100),
}
# La portada llena la pantalla: va a 2400 de ancho.
PORTADA = ('bar', 2400)

# Ajustes de revelado. Lo que una foto no indica usa BASE.
BASE = dict(
    wb=0.75,         # cuánto se neutraliza el tinte de los blancos (0 = nada, 1 = del todo)
    exposicion=0.0,  # pasos de luz (+0.3 ≈ un tercio de paso)
    blancos=0.955,   # hasta dónde llega el percentil alto de luminancia
    sombras=0.0,     # levanta las sombras sin tocar las luces
    contraste=0.12,  # curva en S suave
    saturacion=0.90,
    calidez=0.015,   # tinte cálido final, igual en toda la serie
)
AJUSTES = {
    'bar':                   dict(wb=0.55, sombras=0.10, saturacion=0.86),
    'cocina':                dict(wb=0.85, exposicion=0.55, sombras=0.28, contraste=0.10),
    'comedor-marmol':        dict(wb=0.80, exposicion=0.05, sombras=0.05),
    'comedor-granito':       dict(wb=0.70, exposicion=0.20, sombras=0.22, contraste=0.10),
    'comedor-blanco':        dict(wb=0.85, exposicion=-0.18, blancos=0.94, contraste=0.20),
    'sala-corporativa':      dict(wb=0.60, exposicion=0.05, sombras=0.12, saturacion=0.86),
    'sala-barra':            dict(wb=0.65, sombras=0.10, saturacion=0.86),
    'sala-juntas':           dict(wb=0.35, exposicion=0.30, sombras=0.25, saturacion=0.84),   # la luz cálida del LED es del diseño: casi no se neutraliza
    'sala-juntas-muro':      dict(wb=0.30, exposicion=0.25, sombras=0.25, saturacion=0.84),
    'consultorio-recepcion': dict(wb=0.75, sombras=0.12),
    'consultorio-espera':    dict(wb=0.70, exposicion=0.10, sombras=0.15, saturacion=0.84),
}


def a_lineal(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def a_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def luminancia(rgb):
    return rgb @ np.array([0.2126, 0.7152, 0.0722])


def recortar(nombre):
    archivo, caja, _ = FOTOS[nombre]
    return Image.open(os.path.join(ORIGINALES, archivo)).convert('RGB').crop(caja)


def restaurar(mejorada, nombre):
    """Regresa a los píxeles originales las zonas de RESTAURAR, con borde difuminado."""
    zonas = RESTAURAR.get(nombre)
    if not zonas:
        return mejorada
    original = recortar(nombre)
    f = mejorada.width / original.width
    ampliada = original.resize(mejorada.size, Image.LANCZOS)
    mascara = Image.new('L', mejorada.size, 0)
    for x0, y0, x1, y1 in zonas:
        mascara.paste(255, tuple(int(v * f) for v in (x0, y0, x1, y1)))
    mascara = mascara.filter(ImageFilter.GaussianBlur(6 * f))
    return Image.composite(ampliada, mejorada, mascara)


def revelar(im, nombre):
    a = {**BASE, **AJUSTES.get(nombre, {})}
    x = a_lineal(np.asarray(im.convert('RGB'), dtype=np.float64) / 255.0)

    # 1. balance de blancos: lo claro y poco saturado (muros, plafón, piedra)
    #    debería ser neutro; el tinte se corrige en la proporción `wb`
    y = luminancia(x)
    mx, mn = x.max(axis=2), x.min(axis=2)
    saturacion = (mx - mn) / np.maximum(mx, 1e-6)
    claros = (y > np.percentile(y, 70)) & (y < 0.97) & (saturacion < 0.25)
    if claros.sum() > 500:
        media = x[claros].mean(axis=0)
        x = x * (1 + (media.mean() / media - 1) * a['wb'])

    # 2. exposición, y que el blanco llegue a blanco sin quemarse
    x = x * (2 ** a['exposicion'])
    alto = np.percentile(luminancia(x), 99.5)
    objetivo = float(a_lineal(np.array(a['blancos'])))
    if alto > 1e-4:
        x = x * (min(objetivo / alto, 1.6) if alto < objetivo else (objetivo / alto) ** 0.5)

    # 3. sombras: sólo se levantan las zonas oscuras
    if a['sombras']:
        mascara = np.clip(1 - luminancia(x) / 0.35, 0, 1) ** 1.5
        x = x * (1 + a['sombras'] * 2.2 * mascara)[..., None]

    s = a_srgb(x)
    # 4. contraste: curva en S alrededor del gris medio
    s = s + a['contraste'] * (s - 0.5) * (1 - np.abs(2 * s - 1)) * 2
    # 5. negro ligeramente mate y luces suaves
    s = 0.018 + s * (0.985 - 0.018)
    # 6. saturación contenida
    gris = luminancia(s)[..., None]
    s = gris + (s - gris) * a['saturacion']
    # 7. calidez común a toda la serie
    s = s * np.array([1 + a['calidez'], 1.0, 1 - a['calidez'] * 1.4])
    return Image.fromarray((np.clip(s, 0, 1) * 255 + 0.5).astype(np.uint8))


def exportar(mejoradas=None, solo=None):
    for nombre, (_, _, anchos) in FOTOS.items():
        if solo and nombre not in solo:
            continue
        ruta = os.path.join(mejoradas, nombre + '.png') if mejoradas else None
        if ruta and os.path.exists(ruta):
            fuente, origen = restaurar(Image.open(ruta).convert('RGB'), nombre), 'mejorada'
        else:
            fuente, origen = recortar(nombre), 'recorte sin mejorar'
        revelada = revelar(fuente, nombre)
        for ancho in anchos:
            alto = round(revelada.height * ancho / revelada.width)
            salida = os.path.join(SALIDA, f'{nombre}-{ancho}.webp')
            revelada.resize((ancho, alto), Image.LANCZOS).save(salida, 'WEBP', quality=82, method=6)
        if nombre == PORTADA[0] and revelada.width >= PORTADA[1]:
            ancho = PORTADA[1]
            revelada.resize((ancho, round(revelada.height * ancho / revelada.width)), Image.LANCZOS).save(
                os.path.join(SALIDA, f'{nombre}-{ancho}.webp'), 'WEBP', quality=76, method=6)
        for detalle, (de, zona, ancho) in DETALLES.items():
            if de != nombre:
                continue
            f = revelada.width / recortar(nombre).width
            pieza = revelada.crop(tuple(int(v * f) for v in zona))
            ancho = min(ancho, pieza.width)
            pieza.resize((ancho, round(pieza.height * ancho / pieza.width)), Image.LANCZOS).save(
                os.path.join(SALIDA, f'{detalle}.webp'), 'WEBP', quality=82, method=6)
        print(f'{nombre:24s} {origen:20s} {anchos[-1]}×{round(revelada.height * anchos[-1] / revelada.width)}')


if __name__ == '__main__':
    paso = sys.argv[1] if len(sys.argv) > 1 else ''
    if paso == 'recortar' and len(sys.argv) == 3:
        os.makedirs(sys.argv[2], exist_ok=True)
        for nombre in FOTOS:
            im = recortar(nombre)
            im.save(os.path.join(sys.argv[2], nombre + '.png'))
            print(f'{nombre:24s} {im.width}×{im.height}')
    elif paso == 'exportar':
        exportar(sys.argv[2] if len(sys.argv) > 2 else None, sys.argv[3:])
    else:
        sys.exit(__doc__)
