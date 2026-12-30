import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { SolicitudWeb, EstadoSolicitud } from '../types';
import { listaDetalles, aparteDe, enLista } from '../sitio/detalles';
import VisitasSitio from '../components/VisitasSitio';
import ProyectosFabricante from '../components/ProyectosFabricante';
import { Inbox, MessageCircle, Mail, Image as ImageIcon, RefreshCw, Loader2 } from 'lucide-react';

/**
 * Solicitudes de cotización que llegan del sitio público.
 *
 * El sitio sólo puede INSERTAR en la tabla; verlas y atenderlas pasa aquí.
 * Cada solicitud trae lo que el cliente escribió, su foto de referencia y un
 * botón para escribirle por WhatsApp con su folio.
 */

const TIPO: Record<SolicitudWeb['tipo'], string> = {
    cocina: 'Cocina', closet: 'Closet o vestidor', bano: 'Baño',
    mueble: 'Mueble a medida', interiorismo: 'Interiorismo completo',
};
const ETAPA: Record<string, string> = { obra_nueva: 'Obra nueva', remodelacion: 'Remodelación', habitado: 'Ya habitado' };
const INVERSION: Record<string, string> = {
    hasta_100: 'Hasta $100 mil', '100_250': '$100 a $250 mil', '250_500': '$250 a $500 mil', mas_500: 'Más de $500 mil',
};
const ESTADOS: { id: EstadoSolicitud; nombre: string; clase: string }[] = [
    { id: 'nueva', nombre: 'Nueva', clase: 'bg-amber-100 text-amber-900 border-amber-300' },
    { id: 'contactada', nombre: 'Contactada', clase: 'bg-sky-100 text-sky-900 border-sky-300' },
    { id: 'cotizada', nombre: 'Cotizada', clase: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
    { id: 'descartada', nombre: 'Descartada', clase: 'bg-gray-100 text-gray-600 border-gray-300' },
];

export const folioDe = (id: string) => 'MA-' + id.replace(/-/g, '').slice(0, 6).toUpperCase();

/** Un celular mexicano para wa.me: 52 + 10 dígitos, venga como venga escrito. */
export function paraWhatsApp(telefono: string): string {
    const d = telefono.replace(/\D/g, '');
    if (d.length === 10) return '52' + d;
    if (d.length === 13 && d.startsWith('521')) return '52' + d.slice(3);
    return d;
}

const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-MX');

const fecha = (iso: string) => new Date(iso).toLocaleString('es-MX', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

/** Lo que pidió y no está en el precio básico que vio. */
const porCotizar = (s: SolicitudWeb) =>
    [...aparteDe(s.tipo, s.detalles), ...(s.detalles?.material === 'madera' ? ['madera'] : [])];

const Solicitudes: React.FC = () => {
    const [solicitudes, setSolicitudes] = useState<SolicitudWeb[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [filtro, setFiltro] = useState<EstadoSolicitud | 'todas'>('nueva');
    const [guardando, setGuardando] = useState<string | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);
    const [notas, setNotas] = useState<Record<string, string>>({});

    const [version, setVersion] = useState(0);

    const cargar = async () => {
        setCargando(true);
        setVersion(v => v + 1);
        setError(null);
        try {
            setSolicitudes(await api.getSolicitudesWeb());
        } catch (e: any) {
            const m = String(e?.message || e);
            setError(/solicitudes_web/.test(m) && /(does not exist|schema cache|PGRST205|42P01)/i.test(m + (e?.code || ''))
                ? 'Falta la tabla de solicitudes. Corre la migración supabase/migrations/20261217_solicitudes_web.sql en Supabase (SQL Editor).'
                : `No se pudieron leer las solicitudes: ${m}`);
        } finally {
            setCargando(false);
        }
    };
    useEffect(() => { cargar(); }, []);

    const cuenta = useMemo(() => {
        const c: Record<string, number> = { todas: solicitudes.length };
        for (const s of solicitudes) c[s.estado] = (c[s.estado] || 0) + 1;
        return c;
    }, [solicitudes]);
    const visibles = filtro === 'todas' ? solicitudes : solicitudes.filter(s => s.estado === filtro);

    const cambiar = async (s: SolicitudWeb, cambios: { estado?: EstadoSolicitud; notasInternas?: string }) => {
        setGuardando(s.id);
        setAviso(null);
        try {
            await api.actualizarSolicitudWeb(s.id, cambios);
            setSolicitudes(lista => lista.map(x => x.id === s.id ? { ...x, ...cambios } : x));
            if (cambios.notasInternas !== undefined) setNotas(n => { const { [s.id]: _, ...resto } = n; return resto; });
        } catch (e: any) {
            setAviso(`${folioDe(s.id)}: ${e?.message || e}`);
        } finally {
            setGuardando(null);
        }
    };

    const abrirFoto = async (s: SolicitudWeb) => {
        if (!s.fotoPath) return;
        // la pestaña se abre ANTES de pedir la URL: si se abre después, el
        // navegador la bloquea como ventana emergente
        const pestana = window.open('', '_blank');
        try {
            const url = await api.urlFotoSolicitud(s.fotoPath);
            if (pestana) pestana.location.href = url; else window.location.href = url;
        } catch (e: any) {
            pestana?.close();
            setAviso(`${folioDe(s.id)}: no se pudo abrir la foto (${e?.message || e}).`);
        }
    };

    const mensaje = (s: SolicitudWeb) =>
        `Hola ${s.nombre.split(' ')[0]}, te escribimos de Mono Atelier por tu solicitud ${folioDe(s.id)} ` +
        `(${TIPO[s.tipo].toLowerCase()}). `;

    return (
        <div className="space-y-8 pb-12">
            <div className="flex flex-wrap justify-between items-end gap-4 border-b border-gray-200 dark:border-gray-700 pb-6">
                <div>
                    <h1 className="font-serif text-4xl dark:text-white mb-2">Solicitudes</h1>
                    <p className="text-xs font-mono uppercase tracking-widest text-gray-400">Visitas y cotizaciones del sitio web</p>
                </div>
                <button onClick={cargar} disabled={cargando}
                    className="bg-primary dark:bg-white dark:text-gray-900 text-white px-6 py-3 text-[10px] uppercase tracking-widest font-bold hover:bg-gray-800 transition-colors flex items-center gap-2 disabled:opacity-60">
                    {cargando ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} Actualizar
                </button>
            </div>

            <VisitasSitio version={version} />
            <ProyectosFabricante version={version} />

            {error && (
                <div role="alert" className="border border-red-300 bg-red-50 text-red-900 p-4 rounded text-sm">{error}</div>
            )}
            {aviso && (
                <div role="alert" className="border border-red-300 bg-red-50 text-red-900 p-4 rounded text-sm">{aviso}</div>
            )}

            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar por estado">
                {[{ id: 'todas' as const, nombre: 'Todas' }, ...ESTADOS].map(e => (
                    <button key={e.id} role="tab" aria-selected={filtro === e.id} onClick={() => setFiltro(e.id)}
                        className={`px-4 py-2 text-[10px] uppercase tracking-widest font-bold border rounded-full transition-colors ${filtro === e.id
                            ? 'bg-primary text-white border-primary'
                            : 'bg-white dark:bg-gray-800 dark:text-gray-200 text-gray-600 border-gray-200 dark:border-gray-700 hover:border-primary'}`}>
                        {e.nombre} · {cuenta[e.id] || 0}
                    </button>
                ))}
            </div>

            {!cargando && !error && visibles.length === 0 && (
                <div className="text-center py-20 text-gray-400">
                    <Inbox size={36} className="mx-auto mb-4" />
                    <p className="font-serif text-2xl dark:text-gray-200">
                        {solicitudes.length === 0 ? 'Aún no llega ninguna solicitud del sitio.' : 'Nada en este estado.'}
                    </p>
                </div>
            )}

            <div className="grid gap-4">
                {visibles.map(s => {
                    const estado = ESTADOS.find(e => e.id === s.estado)!;
                    const nota = notas[s.id] ?? s.notasInternas;
                    return (
                        <article key={s.id} data-solicitud={s.id}
                            className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-xl p-6 shadow-sm">
                            <div className="flex flex-wrap items-start justify-between gap-4">
                                <div className="min-w-0">
                                    <p className="text-[10px] font-mono uppercase tracking-widest text-gray-400">
                                        {folioDe(s.id)} · {fecha(s.creada)}
                                    </p>
                                    <h2 className="font-serif text-2xl dark:text-white mt-1 break-words">{s.nombre}</h2>
                                    <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
                                        {TIPO[s.tipo]}{s.ciudad ? ` · ${s.ciudad}` : ''}
                                    </p>
                                </div>
                                <label className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-gray-500">
                                    Estado
                                    <select value={s.estado} disabled={guardando === s.id}
                                        onChange={e => cambiar(s, { estado: e.target.value as EstadoSolicitud })}
                                        className={`border rounded-full px-3 py-1.5 text-xs font-bold normal-case tracking-normal ${estado.clase}`}>
                                        {ESTADOS.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                                    </select>
                                </label>
                            </div>

                            <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-5 text-sm">
                                <div>
                                    <dt className="text-[10px] uppercase tracking-widest text-gray-400">Medidas</dt>
                                    <dd className="dark:text-gray-200">
                                        {s.sinMedidas ? 'Aún no las tiene'
                                            : [s.largoM && `${s.largoM} m de largo`, s.altoM && `${s.altoM} m de alto`].filter(Boolean).join(' · ') || '—'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[10px] uppercase tracking-widest text-gray-400">Etapa</dt>
                                    <dd className="dark:text-gray-200">{s.etapa ? ETAPA[s.etapa] : '—'}</dd>
                                </div>
                                <div>
                                    <dt className="text-[10px] uppercase tracking-widest text-gray-400">Inversión prevista</dt>
                                    <dd className="dark:text-gray-200">{s.inversion ? INVERSION[s.inversion] : 'Sin definir'}</dd>
                                </div>
                                <div>
                                    <dt className="text-[10px] uppercase tracking-widest text-gray-400">Contacto</dt>
                                    <dd className="dark:text-gray-200 break-words">{s.telefono}{s.correo ? ` · ${s.correo}` : ''}</dd>
                                </div>
                            </dl>

                            {listaDetalles(s.tipo, s.detalles).length > 0 && (
                                <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 text-sm" data-detalles>
                                    {listaDetalles(s.tipo, s.detalles).map(([nombre, v]) => (
                                        <div key={nombre}>
                                            <dt className="text-[10px] uppercase tracking-widest text-gray-400">{nombre}</dt>
                                            <dd className="dark:text-gray-200">{v}</dd>
                                        </div>
                                    ))}
                                </dl>
                            )}

                            {s.estimadoDesde !== null && (
                                <p className="mt-4 text-sm dark:text-gray-200" data-estimado-visto>
                                    <span className="text-[10px] uppercase tracking-widest text-gray-400 block">Precio básico en MDF que vio en el sitio</span>
                                    {s.estimadoHasta
                                        ? `Entre ${pesos(s.estimadoDesde)} y ${pesos(s.estimadoHasta)} MXN + IVA`
                                        : `Desde ${pesos(s.estimadoDesde)} MXN + IVA`}
                                    {porCotizar(s).length > 0 && `. Falta cotizar aparte: ${enLista(porCotizar(s))}.`}
                                </p>
                            )}

                            {s.descripcion && (
                                <p className="mt-4 text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap border-l-2 border-gray-200 dark:border-gray-600 pl-4">
                                    {s.descripcion}
                                </p>
                            )}

                            <div className="flex flex-wrap items-center gap-3 mt-5">
                                <a href={`https://wa.me/${paraWhatsApp(s.telefono)}?text=${encodeURIComponent(mensaje(s))}`}
                                    target="_blank" rel="noopener noreferrer"
                                    className="bg-primary text-white px-4 py-2 text-[10px] uppercase tracking-widest font-bold rounded flex items-center gap-2 hover:bg-gray-800 transition-colors">
                                    <MessageCircle size={14} /> WhatsApp
                                </a>
                                {s.correo && (
                                    <a href={`mailto:${s.correo}?subject=${encodeURIComponent(`Tu solicitud ${folioDe(s.id)} — Mono Atelier`)}`}
                                        className="border border-gray-300 dark:border-gray-600 dark:text-gray-200 px-4 py-2 text-[10px] uppercase tracking-widest font-bold rounded flex items-center gap-2 hover:border-primary transition-colors">
                                        <Mail size={14} /> Correo
                                    </a>
                                )}
                                {s.fotoPath ? (
                                    <button onClick={() => abrirFoto(s)}
                                        className="border border-gray-300 dark:border-gray-600 dark:text-gray-200 px-4 py-2 text-[10px] uppercase tracking-widest font-bold rounded flex items-center gap-2 hover:border-primary transition-colors">
                                        <ImageIcon size={14} /> Ver foto de referencia
                                    </button>
                                ) : (
                                    <span className="text-xs text-gray-400">Sin foto de referencia</span>
                                )}
                            </div>

                            <div className="mt-5">
                                <label className="block text-[10px] uppercase tracking-widest text-gray-400 mb-1" htmlFor={`nota-${s.id}`}>
                                    Notas internas (el cliente no las ve)
                                </label>
                                <div className="flex gap-2 items-start">
                                    <textarea id={`nota-${s.id}`} rows={2} value={nota}
                                        onChange={e => setNotas(n => ({ ...n, [s.id]: e.target.value }))}
                                        className="flex-1 border border-gray-200 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded p-2 text-sm" />
                                    {nota !== s.notasInternas && (
                                        <button onClick={() => cambiar(s, { notasInternas: nota })} disabled={guardando === s.id}
                                            className="bg-primary text-white px-4 py-2 text-[10px] uppercase tracking-widest font-bold rounded disabled:opacity-60">
                                            Guardar
                                        </button>
                                    )}
                                </div>
                            </div>
                        </article>
                    );
                })}
            </div>
        </div>
    );
};

export default Solicitudes;
