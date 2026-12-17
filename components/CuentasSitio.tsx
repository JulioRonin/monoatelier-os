import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type { Client, CuentaCliente } from '../types';
import { UserCheck, Loader, AlertCircle, Link2, Unlink } from 'lucide-react';

/**
 * Cuentas del sitio: quién se registró en /sitio/cuenta/ y a qué cliente del
 * directorio corresponde.
 *
 * Ligar una cuenta con un cliente es lo que le abre SUS proyectos en el
 * sitio (avance, cotización y diseño 3D). Por eso lo hace una persona del
 * equipo y no se liga solo por correo: un correo igual es una sugerencia.
 */

interface Props {
    /** el directorio ya cargado por la página, para no pedirlo dos veces */
    clients: Client[];
}

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });

const CuentasSitio: React.FC<Props> = ({ clients }) => {
    const [cuentas, setCuentas] = useState<CuentaCliente[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [guardando, setGuardando] = useState<string | null>(null);
    const [avisos, setAvisos] = useState<Record<string, string>>({});
    const [eleccion, setEleccion] = useState<Record<string, string>>({});

    const cargar = async () => {
        setCargando(true);
        setError(null);
        try {
            setCuentas(await api.getCuentasCliente());
        } catch (e: any) {
            const m = String(e?.message || e) + (e?.code || '');
            setError(/cuentas_cliente/.test(m) || /PGRST205|42P01/.test(m)
                ? 'Falta la tabla de cuentas. Corre supabase/migrations/20261219_cuentas_cliente.sql en Supabase (SQL Editor).'
                : `No se pudieron leer las cuentas: ${e?.message || e}`);
        } finally {
            setCargando(false);
        }
    };
    useEffect(() => { cargar(); }, []);

    const porId = useMemo(() => new Map(clients.map(c => [String(c.id), c])), [clients]);
    /** mismo correo en el directorio = sugerencia, no liga automática */
    const sugerido = (c: CuentaCliente) =>
        clients.find(x => x.email && x.email.trim().toLowerCase() === c.correo.toLowerCase());

    const ligar = async (c: CuentaCliente, clientId: string | null) => {
        setGuardando(c.id);
        setAvisos(a => { const { [c.id]: _, ...resto } = a; return resto; });
        try {
            await api.vincularCuentaCliente(c.id, clientId);
            setCuentas(cs => cs.map(x => x.id === c.id ? { ...x, clientId } : x));
            setEleccion(e => { const { [c.id]: _, ...resto } = e; return resto; });
        } catch (e: any) {
            setAvisos(a => ({ ...a, [c.id]: `No se guardó: ${e?.message || e}` }));
        } finally {
            setGuardando(null);
        }
    };

    const sinLigar = cuentas.filter(c => !c.clientId).length;

    return (
        <section className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-xl p-6 shadow-sm" data-cuentas-sitio>
            <div className="flex items-start gap-3">
                <UserCheck size={18} className="text-primary mt-1 flex-shrink-0" />
                <div>
                    <h2 className="font-serif text-2xl dark:text-white">
                        Cuentas del sitio{!cargando && !error ? ` · ${cuentas.length}` : ''}
                    </h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-3xl leading-relaxed">
                        Personas que crearon su cuenta en el sitio web. Una cuenta sin ligar sólo ve sus solicitudes;
                        al ligarla con un cliente del directorio, esa persona ve en el sitio <strong>los proyectos de
                        ese cliente</strong>: avance, cotización y diseño 3D. Nunca ve costos ni notas internas.
                        {sinLigar > 0 && <> Hay <strong>{sinLigar}</strong> sin ligar.</>}
                    </p>
                </div>
            </div>

            {error && (
                <div role="alert" className="flex items-start gap-3 p-4 mt-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 rounded-xl text-sm text-red-700 dark:text-red-300">
                    <AlertCircle size={16} className="flex-shrink-0 mt-0.5" /><span>{error}</span>
                </div>
            )}
            {cargando && <p className="text-sm text-gray-400 mt-4 flex items-center gap-2"><Loader size={14} className="animate-spin" /> Cargando…</p>}
            {!cargando && !error && cuentas.length === 0 && (
                <p className="text-sm text-gray-400 mt-4">Aún no se registra nadie en el sitio.</p>
            )}

            {!cargando && !error && cuentas.length > 0 && (
                <div className="mt-5 divide-y divide-gray-100 dark:divide-gray-700">
                    {cuentas.map(c => {
                        const ligado = c.clientId ? porId.get(c.clientId) : undefined;
                        const sug = !c.clientId ? sugerido(c) : undefined;
                        const elegido = eleccion[c.id] ?? (sug ? String(sug.id) : '');
                        return (
                            <div key={c.id} className="py-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center" data-cuenta={c.id}>
                                <div className="lg:col-span-5 min-w-0">
                                    <p className="font-bold text-sm dark:text-white break-words">{c.nombre}</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-400 break-words">
                                        {c.correo}{c.telefono ? ` · ${c.telefono}` : ''} · desde {fecha(c.creada)}
                                    </p>
                                </div>
                                {c.clientId ? (
                                    <div className="lg:col-span-7 flex flex-wrap items-center justify-between gap-3">
                                        <p className={`text-sm flex items-center gap-2 ${ligado ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                                            <Link2 size={14} />
                                            {ligado
                                                ? <span>Ve los proyectos de <strong>{ligado.fullName}</strong></span>
                                                : <span>Ligada a un cliente que ya no está en el directorio: no ve proyectos</span>}
                                        </p>
                                        <button onClick={() => ligar(c, null)} disabled={guardando === c.id}
                                            className="flex items-center gap-2 px-3 py-2 border border-gray-300 dark:border-gray-600 dark:text-gray-200 text-[10px] uppercase tracking-widest font-bold rounded hover:border-red-400 disabled:opacity-40">
                                            <Unlink size={12} /> Desligar
                                        </button>
                                    </div>
                                ) : (
                                    <div className="lg:col-span-7 flex flex-wrap items-center gap-3">
                                        <select value={elegido} onChange={e => setEleccion(x => ({ ...x, [c.id]: e.target.value }))}
                                            aria-label={`Cliente del directorio para ${c.nombre}`}
                                            className="flex-1 min-w-[12rem] border border-gray-200 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded px-3 py-2 text-sm">
                                            <option value="">Elige un cliente del directorio…</option>
                                            {clients.map(x => (
                                                <option key={String(x.id)} value={String(x.id)}>
                                                    {x.fullName}{x.email ? ` — ${x.email}` : ''}
                                                </option>
                                            ))}
                                        </select>
                                        <button onClick={() => ligar(c, elegido)} disabled={!elegido || guardando === c.id}
                                            className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-[10px] uppercase tracking-widest font-bold rounded disabled:opacity-40">
                                            {guardando === c.id ? <Loader size={12} className="animate-spin" /> : <Link2 size={12} />} Ligar
                                        </button>
                                        {sug && elegido === String(sug.id) && (
                                            <p className="basis-full text-xs text-gray-500 dark:text-gray-400">
                                                Sugerido por tener el mismo correo. Confirma que es la misma persona antes de ligar.
                                            </p>
                                        )}
                                    </div>
                                )}
                                {avisos[c.id] && <p role="alert" className="lg:col-span-12 text-xs text-red-700">{avisos[c.id]}</p>}
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
};

export default CuentasSitio;
