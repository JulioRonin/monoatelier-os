import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { PrecioEstimador } from '../types';
import { Globe, Save, Loader, AlertCircle, Check } from 'lucide-react';

/**
 * Estimador del sitio: la lista de precios PÚBLICA.
 *
 * Lo que se guarde aquí y se marque "Publicado" es lo que el sitio le dice a
 * cualquier visitante mientras llena su solicitud ("Desde $9,120 MXN + IVA").
 * Va aparte de la lista maestra a propósito: lo que se anuncia es una decisión
 * comercial, no una consecuencia automática del precio interno.
 */

const TIPOS: { tipo: PrecioEstimador['tipo']; nombre: string; unidad: 'ml' | 'pieza' }[] = [
    { tipo: 'cocina', nombre: 'Cocina', unidad: 'ml' },
    { tipo: 'closet', nombre: 'Closet o vestidor', unidad: 'ml' },
    { tipo: 'bano', nombre: 'Baño', unidad: 'pieza' },
    { tipo: 'mueble', nombre: 'Mueble a medida', unidad: 'pieza' },
    { tipo: 'interiorismo', nombre: 'Interiorismo completo', unidad: 'pieza' },
];

interface Fila {
    tipo: PrecioEstimador['tipo'];
    unidad: 'ml' | 'pieza';
    desde: string;
    hasta: string;
    incluye: string;
    activo: boolean;
    /** existe en la base */
    guardada: boolean;
    sucia: boolean;
}

const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-MX');
const numero = (t: string) => {
    const n = Number(t.replace(/[$,\s]/g, ''));
    return t.trim() !== '' && Number.isFinite(n) ? n : null;
};

/** Lo mismo que verá el cliente, con 3 m de ejemplo cuando es por metro. */
export function ejemplo(f: Pick<Fila, 'unidad' | 'desde' | 'hasta'>): string | null {
    const d = numero(f.desde), h = numero(f.hasta);
    if (d === null || d <= 0) return null;
    const k = f.unidad === 'ml' ? 3 : 1;
    const cifra = h !== null && h > d ? `Entre ${pesos(d * k)} y ${pesos(h * k)}` : `Desde ${pesos(d * k)}`;
    return `${f.unidad === 'ml' ? 'Con 3 m de largo' : 'Por mueble'}: “${cifra} MXN + IVA”`;
}

const EstimadorSitio: React.FC = () => {
    const [filas, setFilas] = useState<Fila[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [guardando, setGuardando] = useState<string | null>(null);
    const [avisos, setAvisos] = useState<Record<string, string>>({});
    const [recien, setRecien] = useState<string | null>(null);

    const cargar = async () => {
        setCargando(true);
        setError(null);
        try {
            const datos = await api.getEstimadorWeb();
            setFilas(TIPOS.map(t => {
                const d = datos.find(x => x.tipo === t.tipo);
                return {
                    tipo: t.tipo,
                    unidad: d?.unidad ?? t.unidad,
                    desde: d ? String(d.precioDesde) : '',
                    hasta: d?.precioHasta != null ? String(d.precioHasta) : '',
                    incluye: d?.incluye ?? '',
                    activo: d?.activo ?? false,
                    guardada: !!d,
                    sucia: false,
                };
            }));
        } catch (e: any) {
            const m = String(e?.message || e) + (e?.code || '');
            setError(/estimador_web/.test(m) || /PGRST205|42P01/.test(m)
                ? 'Falta la tabla del estimador. Corre supabase/migrations/20261218_estimador_web.sql en Supabase (SQL Editor).'
                : `No se pudo leer el estimador: ${e?.message || e}`);
        } finally {
            setCargando(false);
        }
    };
    useEffect(() => { cargar(); }, []);

    const cambiar = (tipo: string, cambios: Partial<Fila>) => {
        setFilas(fs => fs.map(f => f.tipo === tipo ? { ...f, ...cambios, sucia: true } : f));
        setAvisos(a => { const { [tipo]: _, ...resto } = a; return resto; });
    };

    const guardar = async (f: Fila) => {
        const desde = numero(f.desde), hasta = numero(f.hasta);
        const falla = (m: string) => setAvisos(a => ({ ...a, [f.tipo]: m }));
        if (desde === null || desde <= 0) return falla('Escribe el precio "desde": un número mayor que cero.');
        if (f.hasta.trim() !== '' && hasta === null) return falla('El precio "hasta" no es un número. Déjalo vacío si no quieres rango.');
        if (hasta !== null && hasta < desde) return falla('El precio "hasta" no puede ser menor que el "desde".');
        setGuardando(f.tipo);
        try {
            await api.guardarEstimadorWeb({
                tipo: f.tipo, unidad: f.unidad, precioDesde: desde, precioHasta: hasta,
                incluye: f.incluye, activo: f.activo,
            });
            setFilas(fs => fs.map(x => x.tipo === f.tipo ? { ...x, guardada: true, sucia: false } : x));
            setRecien(f.tipo);
            setTimeout(() => setRecien(r => r === f.tipo ? null : r), 2500);
        } catch (e: any) {
            falla(`No se guardó: ${e?.message || e}`);
        } finally {
            setGuardando(null);
        }
    };

    const entrada = 'w-full border border-gray-200 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded px-3 py-2 text-sm';

    return (
        <section className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-xl p-6 shadow-sm" data-estimador>
            <div className="flex items-start gap-3 mb-1">
                <Globe size={18} className="text-primary mt-1 flex-shrink-0" />
                <div>
                    <h2 className="font-serif text-2xl dark:text-white">Estimador del sitio</h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-3xl leading-relaxed">
                        Lo que marques como <strong>Publicado</strong> es lo que el sitio web le dice a cualquier
                        visitante al pedir su cotización: el precio por metro lineal se multiplica por el largo que
                        escriba. Va aparte de la lista maestra: aquí decides qué anunciar. Un tipo sin publicar
                        simplemente no enseña estimado.
                    </p>
                </div>
            </div>

            {error && (
                <div role="alert" className="flex items-start gap-3 p-4 mt-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 rounded-xl text-sm text-red-700 dark:text-red-300">
                    <AlertCircle size={16} className="flex-shrink-0 mt-0.5" /><span>{error}</span>
                </div>
            )}
            {cargando && <p className="text-sm text-gray-400 mt-4 flex items-center gap-2"><Loader size={14} className="animate-spin" /> Cargando…</p>}

            {!cargando && !error && (
                <div className="mt-5 divide-y divide-gray-100 dark:divide-gray-700">
                    {filas.map(f => {
                        const nombre = TIPOS.find(t => t.tipo === f.tipo)!.nombre;
                        const ej = ejemplo(f);
                        return (
                            <div key={f.tipo} className="py-4 grid grid-cols-2 lg:grid-cols-12 gap-3 items-end" data-fila={f.tipo}>
                                <div className="col-span-2 lg:col-span-2">
                                    <p className="font-bold text-sm dark:text-white">{nombre}</p>
                                    <p className={`text-[10px] uppercase tracking-widest mt-1 ${f.activo && f.guardada && !f.sucia ? 'text-emerald-700' : 'text-gray-400'}`}>
                                        {!f.guardada ? 'Sin precio' : f.sucia ? 'Sin guardar' : f.activo ? 'En el sitio' : 'No publicado'}
                                    </p>
                                </div>
                                <label className="lg:col-span-2 block">
                                    <span className="block text-[10px] uppercase tracking-widest text-gray-400 mb-1">Se cobra por</span>
                                    <select value={f.unidad} onChange={e => cambiar(f.tipo, { unidad: e.target.value as 'ml' | 'pieza' })} className={entrada}>
                                        <option value="ml">Metro lineal</option>
                                        <option value="pieza">Pieza</option>
                                    </select>
                                </label>
                                <label className="lg:col-span-2 block">
                                    <span className="block text-[10px] uppercase tracking-widest text-gray-400 mb-1">Desde ($)</span>
                                    <input inputMode="decimal" value={f.desde} placeholder="—"
                                        onChange={e => cambiar(f.tipo, { desde: e.target.value })} className={entrada} aria-label={`Precio desde, ${nombre}`} />
                                </label>
                                <label className="lg:col-span-2 block">
                                    <span className="block text-[10px] uppercase tracking-widest text-gray-400 mb-1">Hasta ($, opcional)</span>
                                    <input inputMode="decimal" value={f.hasta} placeholder="sin rango"
                                        onChange={e => cambiar(f.tipo, { hasta: e.target.value })} className={entrada} aria-label={`Precio hasta, ${nombre}`} />
                                </label>
                                <label className="col-span-2 lg:col-span-4 block">
                                    <span className="block text-[10px] uppercase tracking-widest text-gray-400 mb-1">Qué incluye (lo ve el cliente)</span>
                                    <input value={f.incluye} maxLength={160} placeholder="Opcional: algo más que deba saber"
                                        onChange={e => cambiar(f.tipo, { incluye: e.target.value })} className={entrada} aria-label={`Qué incluye, ${nombre}`} />
                                </label>
                                <div className="col-span-2 lg:col-span-12 flex flex-wrap items-center justify-between gap-3">
                                    <p className={`text-xs ${avisos[f.tipo] ? 'text-red-700' : 'text-gray-500 dark:text-gray-400'}`}
                                        role={avisos[f.tipo] ? 'alert' : undefined}>
                                        {avisos[f.tipo] || (ej ? `El sitio dirá — ${ej}` : 'Escribe un precio para ver cómo lo dirá el sitio.')}
                                    </p>
                                    <div className="flex items-center gap-4 ml-auto">
                                        <label className="flex items-center gap-2 text-xs dark:text-gray-200 cursor-pointer">
                                            <input type="checkbox" checked={f.activo} onChange={e => cambiar(f.tipo, { activo: e.target.checked })} />
                                            Publicado
                                        </label>
                                        {recien === f.tipo ? (
                                            <span className="text-xs text-emerald-700 flex items-center gap-1 px-4 py-2"><Check size={14} /> Guardado</span>
                                        ) : (
                                            <button onClick={() => guardar(f)} disabled={!f.sucia || guardando === f.tipo}
                                                className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-[10px] uppercase tracking-widest font-bold rounded disabled:opacity-40">
                                                {guardando === f.tipo ? <Loader size={12} className="animate-spin" /> : <Save size={12} />} Guardar
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
};

export default EstimadorSitio;
