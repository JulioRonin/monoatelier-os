"""
El bar de la portada, en 3D.

Recreación del proyecto real (docs/Fotos trabajos/bar.jpeg): barra de piedra en
cascada, contrabarra de madera con repisas iluminadas, lambrín negro y lámpara
de anillos. Las MEDIDAS ESTÁN ESTIMADAS SOBRE LA FOTO (ver MEDIDAS): si cambian
aquí, cambian a la vez el render, el modelo que se gira y el de realidad
aumentada.

    python bar.py <texturas> render <salida> <cuadros, p. ej. 0-29> [muestras] [ancho]
    python bar.py <texturas> recorrido <salida> <paradas, p. ej. 0-5> [muestras] [ancho]
    python bar.py <texturas> modelos <salida>     bar.glb, bar-ar.glb, bar-ar.usdz, entorno
    python bar.py - mesa <salida>                 bar-mesa.*: los de AR, a escala 1:10

Corre con `pip install bpy` (Blender sin ventana) en Python 3.13.
Ejes: X a lo largo de la barra, −Y hacia el invitado, Z arriba. Metros.
"""
import json
import math
import os
import random
import sys

import bpy  # primero bpy: es quien trae bmesh y mathutils
import bmesh
from mathutils import Vector

# ── medidas (m), estimadas sobre la foto ─────────────────────────────────
MEDIDAS = dict(
    contra_ancho=2.60, contra_alto=2.35, contra_fondo=0.58,
    torre_izq=0.62, torre_der=0.40, cabezal=0.17, cubierta_alto=0.92,
    barra_largo=2.95, barra_alto=1.05, barra_fondo=0.64, piedra=0.06,
    pasillo=1.00, sala_alto=2.62,
)
M = MEDIDAS
XD = 1.60                                   # el lambrín: las dos piezas mueren en él
XI = XD - M['contra_ancho']                 # arranque de la contrabarra
BY1 = -M['pasillo']                         # canto interior de la barra
BY0 = BY1 - M['barra_fondo']                # canto del lado del invitado
BX0 = XD - M['barra_largo']                 # la cascada

# ── cámara: un arco alrededor del bar ────────────────────────────────────
# El sitio usa estos mismos números (camara.json) para que el modelo en vivo y
# el render caigan exactamente en el mismo encuadre al cambiar de modo.
CAMARA = dict(objetivo=(0.20, -0.62, 1.02), distancia=5.7, elevacion=6.0,
              az_min=4.0, az_max=76.0, cuadros=25, fov_v=34.0, aspecto=1.6)


def azimut(i):
    c = CAMARA
    return c['az_min'] + (c['az_max'] - c['az_min']) * i / (c['cuadros'] - 1)


def posicion(az, el=None):
    c = CAMARA
    el = math.radians(c['elevacion'] if el is None else el)
    a = math.radians(az)
    d = c['distancia']
    ox, oy, oz = c['objetivo']
    return (ox - d * math.cos(el) * math.sin(a), oy - d * math.cos(el) * math.cos(a), oz + d * math.sin(el))


# cuánto abre cada puerta, en grados (el sitio usa los mismos en visor.ts)
PUERTAS = dict(puerta_izq_sup=104, puerta_izq_inf=88, puerta_der_sup=-100, puerta_der_inf=-84)


# ── materiales ───────────────────────────────────────────────────────────
MAT = {}


def material(nombre, color=(1, 1, 1), rug=0.5, metal=0.0, tex=None, emision=None, fuerza=0.0,
             transmision=0.0, ior=1.45, relieve=0.0, barniz=0.0):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rug
    p.inputs['Metallic'].default_value = metal
    p.inputs['IOR'].default_value = ior
    p.inputs['Transmission Weight'].default_value = transmision
    p.inputs['Coat Weight'].default_value = barniz
    p.inputs['Coat Roughness'].default_value = 0.12
    if emision:
        p.inputs['Emission Color'].default_value = (*emision, 1)
        p.inputs['Emission Strength'].default_value = fuerza
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = bpy.data.images.load(os.path.abspath(tex), check_existing=True)
        nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
        if relieve:
            b = nt.nodes.new('ShaderNodeBump')
            b.inputs['Strength'].default_value = relieve
            b.inputs['Distance'].default_value = 0.002
            nt.links.new(t.outputs['Color'], b.inputs['Height'])
            nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    MAT[nombre] = m
    return m


def materiales(tx):
    material('piedra', rug=0.16, tex=f'{tx}/piedra.jpg')
    material('piso', rug=0.11, tex=f'{tx}/piso.jpg')
    material('madera', rug=0.34, tex=f'{tx}/madera.jpg', relieve=0.10, barniz=0.18)
    material('interior', (0.30, 0.13, 0.045), rug=0.55)
    material('negro', (0.012, 0.012, 0.014), rug=0.48)
    material('metal', (0.62, 0.60, 0.57), rug=0.28, metal=1)
    material('muro', (0.80, 0.785, 0.76), rug=0.9)
    material('plafon', (0.86, 0.855, 0.84), rug=0.95)
    material('junta', (0.60, 0.60, 0.60), rug=0.8)
    material('espejo', (0.86, 0.87, 0.88), rug=0.02, metal=1)
    material('vidrio', (0.97, 0.99, 0.985), rug=0.0, transmision=1, ior=1.48)
    material('ambar', (0.80, 0.33, 0.05), rug=0.0, transmision=1, ior=1.40)
    material('oscuro', (0.10, 0.035, 0.012), rug=0.02, transmision=0.85, ior=1.45)
    material('corcho', (0.05, 0.035, 0.028), rug=0.6)
    material('led', (1, 0.86, 0.66), emision=(1.0, 0.72, 0.42), fuerza=34)
    material('anillo', (1, 0.93, 0.82), emision=(1.0, 0.84, 0.62), fuerza=20)
    material('foco', (1, 1, 1), emision=(1.0, 0.90, 0.76), fuerza=22)
    material('pantalla', (0.01, 0.012, 0.016), rug=0.06)


# ── geometría ────────────────────────────────────────────────────────────
def objeto(nombre, malla, mat, col=None):
    o = bpy.data.objects.new(nombre, malla)
    bpy.context.scene.collection.objects.link(o)
    if mat:
        malla.materials.append(MAT[mat])
    o['grupo'] = col or 'mueble'
    return o


ESC = {'piedra': 1.9, 'piso': 2.4, 'madera': 1.1}


def caja(nombre, x0, x1, y0, y1, z0, z1, mat, grupo='mueble', veta='z', bisel=0.0015, fase=None, eje=None):
    """Caja con UV en metros. `veta`: hacia dónde corre la fibra ('x' o 'z').
    `fase` corre la textura para que dos tablas vecinas no sean gemelas."""
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    c = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    if eje:                                  # el origen en la bisagra, para poder abrirla
        v = [tuple(a - b for a, b in zip(p, eje)) for p in v]
    me = bpy.data.meshes.new(nombre)
    me.from_pydata(v, [], c)
    uv = me.uv_layers.new(name='UVMap')
    s = 1 / ESC.get(mat, 1.0)
    fu, fv = fase if fase else (0, 0)
    off = eje or (0, 0, 0)
    for f in me.polygons:
        n = f.normal
        for li in f.loop_indices:
            p = me.vertices[me.loops[li].vertex_index].co
            x, y, z = p.x + off[0], p.y + off[1], p.z + off[2]
            if mat in ('piedra', 'piso'):
                # veta continua: la placa baja por la cascada como si se hubiera
                # doblado, así la veta de arriba sigue en el costado
                if abs(n.z) > .5: a, b = x, y
                elif abs(n.x) > .5: a, b = (x0 - (z1 - z) if n.x < 0 else x1 + (z1 - z)), y
                else: a, b = x, (y0 - (z1 - z))
            else:
                if abs(n.z) > .5: a, b = (y, x) if veta == 'x' else (x, y)
                elif abs(n.x) > .5: a, b = (z, y) if veta == 'x' else (y, z)
                else: a, b = (z, x) if veta == 'x' else (x, z)
            uv.data[li].uv = (a * s + fu, b * s + fv)
    me.validate()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = objeto(nombre, me, mat, grupo)
    if eje:
        o.location = eje
    if bisel:
        b = o.modifiers.new('bisel', 'BEVEL')
        b.width = bisel; b.segments = 2; b.limit_method = 'ANGLE'
    return o


def torneado(nombre, perfil, mat, x, y, z, seg=28, grupo='objetos'):
    """Sólido de revolución: botellas y vasos."""
    v, c = [], []
    n = len(perfil)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        v += [(r * math.cos(a), r * math.sin(a), h) for r, h in perfil]
    for i in range(seg):
        j = (i + 1) % seg
        c += [(i * n + k, j * n + k, j * n + k + 1, i * n + k + 1) for k in range(n - 1)]
    me = bpy.data.meshes.new(nombre)
    me.from_pydata(v, [], c)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = objeto(nombre, me, mat, grupo)
    o.location = (x, y, z)
    return o


def anillo(nombre, cx, cy, cz, rx, ry, giro, inclina, grupo='lampara'):
    """Aro de la lámpara: perfil negro por fuera y difusor encendido por dentro."""
    def tubo(nom, r0, r1, h0, h1, mat):
        seg = 96; v = []; c = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            for r, h in ((r0, h0), (r1, h0), (r1, h1), (r0, h1)):
                v.append(((rx + r) * math.cos(a), (ry + r) * math.sin(a), h))
        for i in range(seg):
            j = (i + 1) % seg
            c += [(i * 4 + k, j * 4 + k, j * 4 + (k + 1) % 4, i * 4 + (k + 1) % 4) for k in range(4)]
        me = bpy.data.meshes.new(nom); me.from_pydata(v, [], c)
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        o = objeto(nom, me, mat, grupo)
        o.location = (cx, cy, cz); o.rotation_euler = (math.radians(inclina[0]), math.radians(inclina[1]), math.radians(giro))
        return o
    tubo(nombre + '_perfil', 0.0, 0.013, -0.016, 0.016, 'negro')
    tubo(nombre + '_luz', -0.010, -0.0005, -0.013, 0.013, 'anillo')


def alambre(nombre, a, b, r=0.0014, grupo='lampara'):
    a, b = Vector(a), Vector(b)
    o = torneado(nombre, [(r, 0), (r, (b - a).length)], 'negro', *a, seg=6, grupo=grupo)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = (b - a).to_track_quat('Z', 'Y')


def botella(i, x, y, z, tipo):
    e = 0.0
    if tipo == 'alta':
        torneado(f'bot{i}', [(0, 0), (.033, 0), (.037, .02), (.034, .10), (.020, .24), (.0125, .30), (.0125, .345), (0, .345)], 'oscuro', x, y, z)
        torneado(f'tap{i}', [(0, .345), (.0145, .345), (.0145, .372), (0, .372)], 'corcho', x, y, z, seg=16)
    elif tipo == 'whisky':
        torneado(f'bot{i}', [(0, 0), (.036, 0), (.038, .006), (.038, .16), (.030, .19), (.014, .215), (.014, .265), (0, .265)], 'ambar', x, y, z)
        torneado(f'tap{i}', [(0, .262), (.017, .262), (.017, .295), (0, .295)], 'corcho', x, y, z, seg=16)
    elif tipo == 'baja':
        torneado(f'bot{i}', [(0, 0), (.052, 0), (.058, .02), (.056, .065), (.040, .100), (.017, .118), (.017, .150), (0, .150)], 'ambar', x, y, z)
        torneado(f'tap{i}', [(0, .148), (.021, .148), (.024, .172), (.015, .190), (0, .192)], 'vidrio', x, y, z, seg=18)
    elif tipo == 'clara':
        torneado(f'bot{i}', [(0, 0), (.040, 0), (.043, .008), (.036, .15), (.022, .185), (.015, .20), (.015, .225), (0, .225)], 'vidrio', x, y, z)
        torneado(f'tap{i}', [(0, .223), (.019, .223), (.019, .245), (0, .245)], 'metal', x, y, z, seg=16)
    elif tipo == 'vaso':
        torneado(f'vas{i}', [(0, 0), (.034, 0), (.038, .095), (.0355, .095), (.0315, .012), (0, .012)], 'vidrio', x, y, z, seg=22)


def construir():
    rnd = random.Random(7)
    f = lambda: (rnd.random(), rnd.random())
    T = 0.018                                 # tablero
    y0, y1 = 0.0, M['contra_fondo']           # frente y respaldo de la contrabarra
    xa, xb = XI + M['torre_izq'], XD - M['torre_der'] - 0.02
    H, zc = M['contra_alto'], M['cubierta_alto']
    hz = H - M['cabezal']

    # contrabarra: costados, cabezal y torres con interior de verdad
    caja('costado_izq', XI, XI + T, y0, y1, 0, hz, 'madera', fase=f())
    caja('costado_der', XD - 0.02 - T, XD - 0.02, y0, y1, 0, hz, 'madera', fase=f())
    caja('division_izq', xa - T, xa, y0 + .002, y1, 0, hz, 'madera', fase=f())
    caja('division_der', xb, xb + T, y0 + .002, y1, 0, hz, 'madera', fase=f())
    caja('cabezal', XI, XD - 0.02, y0 - .012, y1, hz, H, 'madera', veta='x', fase=f())
    caja('zoclo', XI + .02, XD - .04, y0 + .05, y0 + .07, 0, .08, 'madera', veta='x', fase=f())
    for n, a, b in (('izq', XI + T, xa - T), ('der', xb + T, XD - .02 - T)):
        caja(f'fondo_{n}', a, b, y1 - .012, y1, .08, hz, 'interior', bisel=0)
        for k, z in enumerate((.08, .50, .93, 1.36, 1.76)):
            caja(f'entrepano_{n}_{k}', a, b, y0 + .02, y1 - .012, z, z + T, 'interior', bisel=.0008)
    # puertas, con el origen en la bisagra (el sitio las abre)
    g = .003
    def puerta(n, a, b, za, zb, eje_x):
        p = caja(f'puerta_{n}', a + g, b - g, y0 - .020, y0 - .001, za + g, zb - g, 'madera', fase=f(), eje=(eje_x, y0 - .001, za), grupo='mueble')
        jx = b - .10 if eje_x == a else a + .02
        zj = za + .006 if za > .5 else zb - .010
        j = caja(f'jaladera_{n}', jx - .09, jx + .06, y0 - .036, y0 - .020, zj, zj + .006, 'metal', bisel=.001, eje=(eje_x, y0 - .001, za))
        j.parent = p; j.location = (0, 0, 0)
    puerta('izq_sup', XI, xa, .93, hz, XI)
    puerta('izq_inf', XI, xa, .08, .93, XI)
    puerta('der_sup', xb, XD - .02, .93, hz, XD - .02)
    puerta('der_inf', xb, XD - .02, .08, .93, XD - .02)

    # bajo cubierta: cava a la izquierda y cajones
    xc = xa + .60
    caja('piedra_contra', xa, xb, y0 - .02, y1 - .02, zc - .03, zc, 'piedra', fase=(.35, .2))
    caja('division_cava', xc - T / 2, xc + T / 2, y0 + .002, y1, .08, zc - .03, 'madera', fase=f())
    caja('cava', xa + .008, xc - T / 2 - .006, y0 + .01, y1 - .03, .085, zc - .135, 'negro')
    caja('cava_vidrio', xa + .045, xc - T / 2 - .043, y0 + .004, y0 + .012, .13, zc - .19, 'pantalla', bisel=0)
    caja('cajon_cava', xa + g, xc - g, y0 - .019, y0, zc - .128, zc - .034, 'madera', veta='x', fase=f())
    anc = (xb - xc) / 2
    for k in range(2):
        a = xc + anc * k
        for q, (za, zb) in enumerate(((.08, .36), (.36, .64), (.64, zc - .034))):
            c = caja(f'cajon_{k}_{q}', a + g, a + anc - g, y0 - .019, y0, za + g, zb - g, 'madera', veta='x', fase=f())
            j = caja(f'jal_cajon_{k}_{q}', a + anc / 2 - .10, a + anc / 2 + .10, y0 - .034, y0 - .019, zb - .012, zb - .006, 'metal', bisel=.001)
    caja('caja_cajones', xc + .01, xb - .002, y0 + .001, y1 - .03, .08, zc - .031, 'interior', bisel=0)

    # nicho: espejo, dos repisas y luz bajo cada una
    caja('respaldo', xa, xb, y1 - .014, y1, zc, hz, 'madera', fase=f())
    caja('espejo', xa + .02, xb - .30, y1 - .018, y1 - .0141, zc + .02, hz - .04, 'espejo', bisel=0)
    for k, z in enumerate((1.36, 1.76)):
        caja(f'repisa_{k}', xa, xb, y0 + .20, y1 - .019, z, z + .035, 'madera', veta='x', fase=f())
        caja(f'led_{k}', xa + .02, xb - .02, y1 - .045, y1 - .030, z - .006, z - .001, 'led', bisel=0, grupo='luz')
    caja('led_2', xa + .02, xb - .02, y1 - .045, y1 - .030, hz - .006, hz - .001, 'led', bisel=0, grupo='luz')

    # barra: cubierta, cascada, remate y frente de duelas
    P = M['piedra']; Z = M['barra_alto']
    caja('barra_cubierta', BX0, XD - .002, BY0, BY1, Z - P, Z, 'piedra', bisel=.002)
    caja('barra_cascada', BX0, BX0 + P, BY0, BY1, 0, Z - P, 'piedra', bisel=.002, fase=(P / 1.9 * -1, 0))
    caja('barra_remate', XD - .022, XD - .002, BY0, BY1, Z, Z + .10, 'piedra', fase=(.5, .3))
    fx, zt = BY0 + .055, Z - P
    alto = [.13, .30, .30, zt - .73]
    z = zt; cortes = ([.38], [.80], [.30], [.62])
    for r, h in enumerate(alto):
        xs = [BX0 + P] + [BX0 + P + (XD - BX0 - P) * q for q in cortes[r]] + [XD - .002]
        for k in range(len(xs) - 1):
            caja(f'duela_{r}_{k}', xs[k] + .0012, xs[k + 1] - .0012, fx, fx + .02, z - h + .0012, z - .0012, 'madera', veta='x', fase=f(), bisel=.0018)
        z -= h
    caja('barra_alma', BX0 + P, XD - .002, fx + .02, fx + .04, 0, zt, 'interior', bisel=0)
    caja('barra_repisa', BX0 + P, XD - .002, fx + .04, BY1 - .04, .52, .54, 'interior', bisel=.001)
    caja('barra_piso', BX0 + P, XD - .002, fx + .04, BY1 - .04, .06, .08, 'interior', bisel=.001)
    caja('barra_led', BX0 + P + .02, XD - .03, fx - .018, fx - .006, zt - .006, zt - .001, 'led', bisel=0, grupo='luz')

    # sala
    S = 4.2
    caja('muro_fondo', -5.2, XD + .1, y1, y1 + .1, 0, M['sala_alto'], 'muro', 'sala', bisel=0)
    caja('muro_lambrin', XD + .02, XD + .12, -6.5, y1, 0, M['sala_alto'], 'negro', 'sala', bisel=0)
    paso = .052; n = int((y1 + 4.4) / paso)
    for k in range(n):
        y = y1 - .01 - k * paso
        caja(f'lama_{k:03d}', XD, XD + .021, y - .036, y, 0, M['sala_alto'], 'negro', 'sala', bisel=.0025)
    caja('plafon', -5.2, XD + .1, -7, y1 + .1, M['sala_alto'], M['sala_alto'] + .05, 'plafon', 'sala', bisel=0)
    caja('junta', -5.2, XD + .1, -7, y1 + .1, -.03, -.0016, 'junta', 'sala', bisel=0)
    px, py = 1.2, .6
    for i in range(-5, 2):
        for j in range(-12, 2):
            a, b = XD - (i + 6) * px + px * 0, j * py
            if a < -5.2: continue
            caja(f'loseta_{i}_{j}', a - px + .001, a - .001, b + .001, b + py - .001, -.012, 0, 'piso', 'sala', bisel=.0006, fase=f())
    for k, (x, y) in enumerate(((-.7, -.45), (.6, -.45), (-.7, -2.1), (.6, -2.1), (-2.2, -1.2), (-2.2, -2.9))):
        torneado(f'aro_{k}', [(.038, 0), (.052, 0), (.052, -.004), (.038, -.004), (.038, 0)], 'plafon', x, y, M['sala_alto'], grupo='sala')
        torneado(f'foco_{k}', [(0, -.001), (.036, -.001)], 'foco', x, y, M['sala_alto'], grupo='luz')

    # lámpara de anillos sobre la barra
    lx, ly, lz = .42, (BY0 + BY1) / 2, 2.0
    torneado('base_lampara', [(0, 0), (.13, 0), (.13, -.045), (0, -.045)], 'negro', lx, ly, M['sala_alto'], seg=48, grupo='lampara')
    anillo('aro_a', lx - .24, ly, lz, .33, .19, 14, (10, 9))
    anillo('aro_b', lx + .24, ly + .01, lz + .02, .35, .20, -10, (13, -8))
    anillo('aro_c', lx + .02, ly - .01, lz + .01, .25, .15, 60, (8, 12))
    for k, (dx, dy) in enumerate(((-.42, .02), (-.02, .12), (.05, -.12), (.44, -.03))):
        alambre(f'cable_{k}', (lx + dx, ly + dy, lz + .02), (lx + dx * .18, ly + dy * .5, M['sala_alto'] - .045))

    # botellas y vasos (sin marcas)
    i = 0
    for z, tipos in ((1.795, ['alta', None, 'baja', 'baja', 'alta', 'alta', 'baja', 'baja', None, 'alta', 'alta', 'baja']),
                     (1.395, ['clara', 'baja', 'whisky', 'whisky', 'clara', 'baja', 'clara', 'clara', 'baja', 'whisky', 'whisky', 'clara', 'alta'])):
        for k, t in enumerate(tipos):
            if t:
                x = xa + .08 + (xb - xa - .16) * k / (len(tipos) - 1)
                botella(i, x + rnd.uniform(-.008, .008), y0 + .33 + rnd.uniform(-.02, .03), z, t); i += 1
    for r in range(2):
        for k in range(5 + r):
            botella(i, xa + .62 + k * .105 - r * .05 + rnd.uniform(-.004, .004), y0 + .20 + r * .095, zc + .0006, 'vaso'); i += 1


def luces():
    def area(n, loc, tam, w, color, rot=(0, 0, 0)):
        l = bpy.data.lights.new(n, 'AREA'); l.energy = w; l.color = color; l.shape = 'RECTANGLE'; l.size, l.size_y = tam
        o = bpy.data.objects.new(n, l); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]
        o.visible_camera = False
        bpy.context.scene.collection.objects.link(o)
        return o
    # ventana grande del lado del invitado, y un relleno muy suave desde arriba
    area('ventana', (-4.6, -4.8, 1.7), (2.6, 2.2), 118, (1.0, .965, .92), (82, 0, -46))
    area('relleno', (-.6, -2.6, 2.58), (3.6, 2.4), 20, (1.0, .94, .86))
    for k, (x, y) in enumerate(((-.7, -.45), (.6, -.45), (-.7, -2.1), (.6, -2.1))):
        l = bpy.data.lights.new(f'spot_{k}', 'SPOT'); l.energy = 46; l.color = (1, .86, .70); l.spot_size = math.radians(78); l.spot_blend = .9; l.shadow_soft_size = .035
        o = bpy.data.objects.new(f'spot_{k}', l); o.location = (x, y, M['sala_alto'] - .02)
        bpy.context.scene.collection.objects.link(o)


def preparar(muestras, ancho):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = muestras
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = .025
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.max_bounces = 18; s.cycles.transmission_bounces = 16; s.cycles.glossy_bounces = 5; s.cycles.diffuse_bounces = 4
    s.cycles.sample_clamp_indirect = 6
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.render.use_persistent_data = True
    s.render.resolution_x, s.render.resolution_y = ancho, round(ancho / CAMARA['aspecto'])
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    s.view_settings.exposure = .12
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.95, .93, .90, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .14


def camara():
    s = bpy.context.scene
    c = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', c); s.collection.objects.link(o); s.camera = o
    c.sensor_fit = 'VERTICAL'; c.angle = math.radians(CAMARA['fov_v']); c.clip_start = .05
    return o


def mirar(o, loc, obj):
    o.location = loc
    o.rotation_euler = (Vector(obj) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()


def mesa(sal, escala=0.1):
    """La maqueta para ver el bar sobre una mesa: los mismos archivos de AR con
    la raíz a escala. Quick Look y Scene Viewer no aceptan un tamaño inicial."""
    import struct
    import tempfile
    import zipfile
    from pxr import Gf, Usd, UsdGeom, UsdUtils
    d = open(f'{sal}/bar-ar.glb', 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    j, resto = json.loads(d[20:20 + n]), d[20 + n:]
    hijos = j['scenes'][j.get('scene', 0)]['nodes']
    j['nodes'].append(dict(name='maqueta', scale=[escala] * 3, children=list(hijos)))
    j['scenes'][j.get('scene', 0)]['nodes'] = [len(j['nodes']) - 1]
    t = json.dumps(j, separators=(',', ':')).encode()
    t += b' ' * (-len(t) % 4)
    open(f'{sal}/bar-mesa.glb', 'wb').write(d[:8] + struct.pack('<II', 20 + len(t) + len(resto), len(t)) + b'JSON' + t + resto)

    with tempfile.TemporaryDirectory() as tmp:
        zipfile.ZipFile(f'{sal}/bar-ar.usdz').extractall(tmp)
        s = Usd.Stage.Open(f'{tmp}/bar-ar.usdc')
        x = UsdGeom.Xformable(s.GetDefaultPrim())
        x.AddScaleOp(opSuffix='maqueta').Set(Gf.Vec3f(escala))
        ops = x.GetOrderedXformOps()
        x.SetXformOpOrder([ops[-1]] + ops[:-1])          # la escala va por fuera de todo
        s.GetRootLayer().Save()
        UsdUtils.CreateNewUsdzPackage(f'{tmp}/bar-ar.usdc', os.path.abspath(f'{sal}/bar-mesa.usdz'))


def main():
    tx, que, sal = sys.argv[1:4]
    os.makedirs(sal, exist_ok=True)
    if que == 'mesa':
        return mesa(sal)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materiales(tx)
    construir()
    s = bpy.context.scene
    if que == 'render':
        a, _, b = sys.argv[4].partition('-')
        preparar(int(sys.argv[5]) if len(sys.argv) > 5 else 96, int(sys.argv[6]) if len(sys.argv) > 6 else 1600)
        luces()
        cam = camara()
        s.render.image_settings.file_format = 'PNG'
        for i in range(int(a), int(b or a) + 1):
            mirar(cam, posicion(azimut(i)), CAMARA['objetivo'])
            s.render.filepath = os.path.abspath(f'{sal}/{i:02d}.png')
            if os.path.exists(s.render.filepath): continue
            bpy.ops.render.render(write_still=True)
            print('cuadro', i, flush=True)
    elif que == 'recorrido':
        # un render por parada, con la misma cámara que usa el sitio (recorrido.json)
        paradas = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'recorrido.json')))
        a, _, b = sys.argv[4].partition('-')
        preparar(int(sys.argv[5]) if len(sys.argv) > 5 else 80, int(sys.argv[6]) if len(sys.argv) > 6 else 1920)
        luces()
        cam = camara()
        s.render.image_settings.file_format = 'PNG'
        for i in range(int(a), int(b or a) + 1):
            p = paradas[i]
            for n, g in PUERTAS.items():
                bpy.data.objects[n].rotation_euler.z = math.radians(-g) if p['puertas'] else 0
            cam.data.angle = math.radians(p['fov'])
            mirar(cam, p['pos'], p['objetivo'])
            s.render.filepath = os.path.abspath(f'{sal}/{p["clave"]}.png')
            if os.path.exists(s.render.filepath): continue
            bpy.ops.render.render(write_still=True)
            print('parada', p['clave'], flush=True)
    elif que == 'modelos':
        modelos(sal)


def modelos(sal):
    s = bpy.context.scene
    json.dump(CAMARA, open(f'{sal}/camara.json', 'w'))
    # entorno: lo que rodea al bar, para que el modelo en vivo refleje su sala
    preparar(96, 512); s.render.resolution_x, s.render.resolution_y = 512, 256
    luces(); cam = camara()
    cam.data.type = 'PANO'
    try: cam.data.panorama_type = 'EQUIRECTANGULAR'
    except Exception: cam.data.cycles.panorama_type = 'EQUIRECTANGULAR'
    cam.location = (-.9, -2.5, 1.25); cam.rotation_euler = (math.radians(90), 0, 0)
    s.view_settings.view_transform = 'Raw' if 'Raw' in [t.identifier for t in s.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    s.view_settings.look = 'None'; s.view_settings.exposure = 0
    s.render.image_settings.file_format = 'HDR'
    s.render.filepath = os.path.abspath(f'{sal}/entorno.hdr')
    bpy.ops.render.render(write_still=True)

    # los modelos: se unen las piezas quietas por material, las puertas van sueltas
    for o in [o for o in s.objects if o.type in ('LIGHT', 'CAMERA')]: bpy.data.objects.remove(o)
    for m in MAT.values():                    # el relieve y el barniz son sólo del render
        for l in list(m.node_tree.links):
            if l.to_socket.name == 'Normal': m.node_tree.links.remove(l)
        m.node_tree.nodes['Principled BSDF'].inputs['Coat Weight'].default_value = 0
    dep = bpy.context.evaluated_depsgraph_get()
    for o in [o for o in s.objects if o.type == 'MESH']:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dep)); o.modifiers.clear(); o.data = me
    movil = lambda o: o.name.startswith(('puerta', 'jaladera'))
    def unir(objs, nombre):
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join(); objs[0].name = nombre
    grupos = {}
    for o in s.objects:
        if o.type == 'MESH' and not movil(o):
            grupos.setdefault((o['grupo'], o.data.materials[0].name), []).append(o)
    for (g, m), objs in grupos.items(): unir(objs, f'{g}__{m}')
    def exportar(ruta, filtro):
        bpy.ops.object.select_all(action='DESELECT')
        for o in s.objects:
            if o.type == 'MESH' and filtro(o): o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=os.path.abspath(ruta), use_selection=True, export_format='GLB',
                                  export_image_format='JPEG', export_jpeg_quality=82, export_yup=True, export_extras=False)
    exportar(f'{sal}/bar.glb', lambda o: True)
    # AR: sólo el mueble (barra + contrabarra), centrado y con el piso en cero
    ar = lambda o: movil(o) or o.name.startswith(('mueble__', 'luz__led'))
    raiz = bpy.data.objects.new('bar', None); s.collection.objects.link(raiz)
    for o in list(s.objects):
        if ar(o) and o.parent is None: o.parent = raiz
    raiz.location = (-(BX0 + XD) / 2, -(BY0 + M['contra_fondo']) / 2, 0)
    bpy.context.view_layer.update()
    for im in bpy.data.images:
        if im.size[0] > 1024: im.scale(1024, 1024)
    bpy.ops.object.select_all(action='DESELECT')
    raiz.select_set(True)
    for o in s.objects:
        if ar(o): o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(f'{sal}/bar-ar.glb'), use_selection=True, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85)
    bpy.ops.wm.usd_export(filepath=os.path.abspath(f'{sal}/bar-ar.usdz'), selected_objects_only=True, export_materials=True, generate_preview_surface=True,
                          export_textures_mode='NEW', convert_world_material=False, export_lights=False, export_cameras=False, convert_orientation=True, export_global_forward_selection='NEGATIVE_Z', export_global_up_selection='Y', root_prim_path='/bar')
    mesa(sal)
    print({f: os.path.getsize(f'{sal}/{f}') for f in os.listdir(sal)})


if __name__ == '__main__':
    main()
