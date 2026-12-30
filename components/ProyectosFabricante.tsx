import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { EstadoSolicitud, ProyectoFabricante } from '../types';
import { NOMBRE_MUEBLE, resolver } from '../lib/fabrica/motor';
import { acomodar } from '../lib/fabrica/acomodo';
import { medir, presupuestar, TARIFA_PROPUESTA, type Tarifa } from '../lib/fabrica/tarifa';
import { alzado, csvPiezas, dxfHoja, materialDe, numerar } from '../lib/fabrica/salidas';
import { documentoCotizacion, documentoDespiece } from '../lib/fabrica/documento';
import { COCINA_EJEMPLO, POR_CONFIRMAR } from '../lib/fabrica/ejemplo';
import { folioDe, paraWhatsApp } from '../pages/Solicitudes';
import { MessageCircle, Image as ImageIcon, FileText, Download, ChevronDown } from 'lucide-react';

/**
 * Lo que mandan otros carpinteros desde /fabricantes/. El motor vuelve a
 * despiezar aquí lo que armaron: el despiece completo, el CSV y los DXF del
 * router salen del mismo dato que vieron en pantalla.
 */

const ESTADOS: EstadoSolicitud[] = ['nueva', 'contactada', 'cotizada', 'descartada'];
const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-MX');
const boton = 'border border-gray-300 dark:border-gray-600 dark:text-gray-200 px-3 py-2 text-xs rounded flex items-center gap-2 hover:border-primary transition-colors';

const EJEMPLO: ProyectoFabricante = {
    id: 'ejemplo', creado: '', proyecto: COCINA_EJEMPLO, servicios: { corte: true, encintado: true, renders: 3, cotizacion: true, material: 'propio' },
    totalVisto: null, notas: '', fotoPath: null, nombre: 'Cocina de ejemplo', telefono: '', correo: '', ciudad: '', estado: 'nueva', notasInternas: '',
};

function bajar(nombre: string, texto: string, tipo: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function abrir(html: string) {
    // el documento se abre como archivo aparte: ahí se imprime o se guarda en PDF
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const Detalle: React.FC<{ s: ProyectoFabricante; tarifa: Tarifa; iva: number }> = ({ s, tarifa, iva }) => {
    const p = s.proyecto!;
    const x = useMemo(() => {
        try {
            const r = resolver(p), hojas = acomodar(r.piezas), m = medir(r, hojas);
            return { r, hojas, m, q: presupuestar(m, tarifa, s.servicios) };
        } catch (e: any) { return String(e?.message || e); }
    }, [p, tarifa, s.servicios]);
    if (typeof x === 'string') return <p role="alert" className="text-sm text-red-700 mt-4">No se pudo despiezar: {x}</p>;
    const { r, hojas, m, q } = x, archivo = p.nombre.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'proyecto';
    const confirmar = s.id === 'ejemplo' ? POR_CONFIRMAR : [];
    return (
        <div className="mt-5 border-t border-gray-100 dark:border-gray-700 pt-5">
            <p className="text-sm dark:text-gray-200">
                {m.muebles} muebles, {m.piezas} piezas, {m.hojas} hojas, {m.cantoM.toFixed(1)} m de encintado, {m.barrenos} barrenos.
                Con la tarifa de hoy: <strong>{pesos(q.total)} + IVA</strong>
                {q.porPasada !== null && <> ({'$' + q.porPasada.toFixed(2)} por desplazamiento)</>}.
                {s.totalVisto !== null && Math.abs(s.totalVisto - q.total) > 1 && <> En su pantalla vio {pesos(s.totalVisto)}.</>}
            </p>
            {[...confirmar, ...r.avisos].length > 0 && (
                <ul className="mt-3 text-sm text-amber-900 bg-amber-50 rounded p-3 list-disc pl-7 space-y-1">{[...confirmar, ...r.avisos].map(a => <li key={a}>{a}</li>)}</ul>
            )}
            <div className="flex flex-wrap gap-2 mt-4">
                <button className={boton} onClick={() => abrir(documentoDespiece(p, r, hojas, m, confirmar))}><FileText size={14} /> Despiece para imprimir</button>
                <button className={boton} onClick={() => abrir(documentoCotizacion(p, r, m, q, { fecha: new Date().toLocaleDateString('es-MX', { dateStyle: 'long' }), iva, cliente: s.telefono ? s.nombre : undefined, porConfirmar: confirmar }))}><FileText size={14} /> Cotización</button>
                <button className={boton} onClick={() => bajar(`${archivo}-piezas.csv`, csvPiezas(p, r, hojas), 'text/csv;charset=utf-8')}><Download size={14} /> Piezas en Excel (CSV)</button>
            </div>
            <div className="grid md:grid-cols-2 gap-4 mt-5">
                {p.muros.map((muro, i) => (
                    <figure key={i} className={muro.largo > 3000 ? 'md:col-span-2' : ''}>
                        <div className="[&>svg]:w-full [&>svg]:max-h-80" dangerouslySetInnerHTML={{ __html: alzado(p, r, i) }} />
                        <figcaption className="text-xs text-gray-500 mt-1">{muro.nombre}: {muro.piso.map(q => NOMBRE_MUEBLE[q.tipo].toLowerCase()).join(', ')}</figcaption>
                    </figure>
                ))}
            </div>
            <details className="mt-5">
                <summary className="text-sm cursor-pointer dark:text-gray-200">DXF para el router, uno por hoja</summary>
                <p className="text-xs text-gray-500 mt-2 max-w-3xl">
                    En milímetros, con capas CORTE, CALADO, CAZOLETA y SOPORTE. El contorno es la medida final: la compensación
                    de la fresa se pone en tu CAM. Corta una hoja de prueba antes de correr todo.
                </p>
                <div className="flex flex-wrap gap-2 mt-3">
                    {hojas.map((h, i) => (
                        <button key={i} className={boton} onClick={() => bajar(`${archivo}-hoja-${String(i + 1).padStart(2, '0')}.dxf`, dxfHoja(h, numerar(r)), 'application/dxf')}>
                            {i + 1}. {materialDe(h.material, p, h.espesor)}
                        </button>
                    ))}
                </div>
            </details>
        </div>
    );
};

const ProyectosFabricante: React.FC<{ version: number }> = ({ version }) => {
    const [lista, setLista] = useState<ProyectoFabricante[]>([]);
    const [tarifa, setTarifa] = useState<Tarifa>(TARIFA_PROPUESTA);
    const [iva, setIva] = useState(0.08);
    const [error, setError] = useState<string | null>(null);
    const [abierto, setAbierto] = useState<string | null>(null);

    useEffect(() => {
        (async () => {
            setError(null);
            try {
                const [l, t, a] = await Promise.all([api.getProyectosFabricante(), api.getTarifaFabricantes(), api.getAjustes()]);
                setLista(l);
                setTarifa({ ...TARIFA_PROPUESTA, ...t.tarifa });
                if (Number(a.iva) >= 0 && a.iva != null) setIva(Number(a.iva));
            } catch (e: any) {
                const m = String(e?.message || e) + (e?.code || '');
                setError(/proyectos_fabricante|tarifa_fabricantes|PGRST205|42P01/.test(m)
                    ? 'Para recibir proyectos de fabricantes corre supabase/migrations/20261230_servicio_fabricantes.sql en Supabase (SQL Editor).'
                    : `No se pudieron leer los proyectos de fabricantes: ${e?.message || e}`);
            }
        })();
    }, [version]);

    const cambiar = async (s: ProyectoFabricante, cambios: { estado?: EstadoSolicitud; notasInternas?: string }) => {
        try {
            await api.actualizarProyectoFabricante(s.id, cambios);
            setLista(l => l.map(x => x.id === s.id ? { ...x, ...cambios } : x));
        } catch (e: any) { setError(`${folioDe(s.id)}: ${e?.message || e}`); }
    };
    const verFoto = async (s: ProyectoFabricante) => {
        const pestana = window.open('', '_blank');
        try {
            const url = await api.urlFotoSolicitud(s.fotoPath!);
            if (pestana) pestana.location.href = url; else window.location.href = url;
        } catch (e: any) { pestana?.close(); setError(`${folioDe(s.id)}: no se pudo abrir el croquis (${e?.message || e}).`); }
    };

    return (
        <section data-fabricantes>
            <h2 className="font-serif text-2xl dark:text-white">Proyectos de fabricantes</h2>
            <p className="text-sm text-gray-500 mt-1">Lo que otros carpinteros arman en la página de fabricantes, ya despiezado.</p>
            {error && <div role="alert" className="border border-amber-300 bg-amber-50 text-amber-900 p-4 rounded text-sm mt-3">{error}</div>}
            <div className="grid gap-3 mt-4">
                {[...lista, EJEMPLO].map(s => {
                    const real = s.id !== 'ejemplo';
                    return (
                        <article key={s.id} data-proyecto={s.id} className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-xl p-5 shadow-sm">
                            <div className="flex flex-wrap items-center gap-3">
                                <div className="min-w-0 mr-auto">
                                    <h3 className="font-serif text-xl dark:text-white break-words">{s.nombre}</h3>
                                    <p className="text-sm text-gray-500">
                                        {real ? `${folioDe(s.id)}, ${new Date(s.creado).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}${s.ciudad ? `, ${s.ciudad}` : ''}` : 'Con medidas de un encargo real, para probar el servicio'}
                                        {real && (s.proyecto ? `. ${s.proyecto.nombre}` : '. Sólo mandó su croquis: hay que dibujarlo')}
                                    </p>
                                </div>
                                {real && (
                                    <>
                                        <select aria-label="Estado" value={s.estado} onChange={e => cambiar(s, { estado: e.target.value as EstadoSolicitud })}
                                            className="border border-gray-300 dark:bg-gray-900 dark:text-gray-100 rounded-full px-3 py-1.5 text-xs">
                                            {ESTADOS.map(e => <option key={e} value={e}>{e[0].toUpperCase() + e.slice(1)}</option>)}
                                        </select>
                                        <a className={boton} target="_blank" rel="noopener noreferrer"
                                            href={`https://wa.me/${paraWhatsApp(s.telefono)}?text=${encodeURIComponent(`Hola ${s.nombre.split(' ')[0]}, te escribimos de Mono Atelier por tu proyecto ${folioDe(s.id)}. `)}`}>
                                            <MessageCircle size={14} /> WhatsApp
                                        </a>
                                    </>
                                )}
                                {s.fotoPath && <button className={boton} onClick={() => verFoto(s)}><ImageIcon size={14} /> Croquis</button>}
                                {s.proyecto && (
                                    <button className={boton} aria-expanded={abierto === s.id} onClick={() => setAbierto(a => a === s.id ? null : s.id)}>
                                        <ChevronDown size={14} className={abierto === s.id ? 'rotate-180' : ''} /> Despiece
                                    </button>
                                )}
                            </div>
                            {real && (
                                <p className="text-sm dark:text-gray-200 mt-3">
                                    Pide {[s.servicios.corte && 'corte', s.servicios.encintado && 'encintado', s.servicios.renders > 0 && `${s.servicios.renders} ${s.servicios.renders === 1 ? "render" : "renders"}`, s.servicios.cotizacion && 'cotización formal'].filter(Boolean).join(', ') || 'sólo el despiece'}.
                                    {s.servicios.material === 'cotizar' ? ' Quiere que le cotices el material.' : ' Pone el material.'}
                                    {s.telefono && ` Tel. ${s.telefono}.`}{s.correo && ` ${s.correo}.`}
                                </p>
                            )}
                            {s.notas && <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap mt-2 border-l-2 border-gray-200 pl-3">{s.notas}</p>}
                            {real && (
                                <input defaultValue={s.notasInternas} placeholder="Nota interna (no la ve quien pide)" aria-label="Nota interna"
                                    onBlur={e => e.target.value !== s.notasInternas && cambiar(s, { notasInternas: e.target.value })}
                                    className="mt-3 w-full border border-gray-200 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded px-3 py-2 text-sm" />
                            )}
                            {abierto === s.id && s.proyecto && <Detalle s={s} tarifa={tarifa} iva={iva} />}
                        </article>
                    );
                })}
            </div>
        </section>
    );
};

export default ProyectosFabricante;
