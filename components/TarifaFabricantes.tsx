import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { resolver } from '../lib/fabrica/motor';
import { acomodar } from '../lib/fabrica/acomodo';
import { COCINA_EJEMPLO } from '../lib/fabrica/ejemplo';
import { CONCEPTOS, corteDe, medir, presupuestar, tiempoMaquina, MAQUINA_SUPUESTA, TARIFA_PROPUESTA, type ClaveTarifa, type Maquina, type Tarifa } from '../lib/fabrica/tarifa';
import { Hammer, Save, Loader, AlertCircle, Check } from 'lucide-react';

/**
 * Tarifa del servicio a fabricantes: lo que el sitio cobra a otros carpinteros
 * por diseñar, cortar y encintar. Mientras se edita, la cocina de ejemplo dice
 * cuánto sale por desplazamiento de sierra y qué deja la máquina.
 */

const CLAVES = Object.keys(CONCEPTOS) as ClaveTarifa[];
const MAQUINA: { clave: keyof Maquina; nombre: string }[] = [
    { clave: 'avance', nombre: 'Avance, metros por minuto' },
    { clave: 'pasadas', nombre: 'Pasadas en 15 mm' },
    { clave: 'minutosHoja', nombre: 'Minutos por hoja (subir, fijar, bajar)' },
    { clave: 'segundosBarreno', nombre: 'Segundos por barreno' },
    { clave: 'costoHora', nombre: 'Costo por hora, máquina y operador ($)' },
];
const pesos = (n: number, d = 0) => '$' + n.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d });
const numero = (t: string) => { const n = Number(t.replace(/[$,\s]/g, '')); return t.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null; };
const aTexto = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) as Record<keyof T, string>;

const TarifaFabricantes: React.FC = () => {
    const [tarifa, setTarifa] = useState(aTexto(TARIFA_PROPUESTA));
    const [maquina, setMaquina] = useState(aTexto(MAQUINA_SUPUESTA));
    const [publicada, setPublicada] = useState(false);
    const [enSitio, setEnSitio] = useState(false);
    const [sucio, setSucio] = useState(false);
    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [listo, setListo] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [falta, setFalta] = useState(false);

    useEffect(() => {
        (async () => {
            try {
                const [t, a] = await Promise.all([api.getTarifaFabricantes(), api.getAjustes()]);
                setTarifa(aTexto({ ...TARIFA_PROPUESTA, ...t.tarifa }));
                setPublicada(t.publicada);
                setEnSitio(t.publicada);
                if (a.maquina_cnc && typeof a.maquina_cnc === 'object') setMaquina(aTexto({ ...MAQUINA_SUPUESTA, ...a.maquina_cnc }));
            } catch (e: any) {
                const m = String(e?.message || e) + (e?.code || '');
                setFalta(true);
                setError(/tarifa_fabricantes|PGRST205|42P01/.test(m)
                    ? 'Falta la tabla de la tarifa. Corre supabase/migrations/20261230_servicio_fabricantes.sql en Supabase (SQL Editor).'
                    : `No se pudo leer la tarifa: ${e?.message || e}`);
            } finally { setCargando(false); }
        })();
    }, []);

    const medicion = useMemo(() => { const r = resolver(COCINA_EJEMPLO); return medir(r, acomodar(r.piezas)); }, []);
    const leida = useMemo(() => {
        const t = {} as Tarifa, q = {} as Maquina;
        for (const c of CLAVES) { const n = numero(tarifa[c]); if (n === null) return null; t[c] = n; }
        for (const { clave } of MAQUINA) { const n = numero(maquina[clave]); if (n === null || (clave === 'avance' && n === 0)) return null; q[clave] = n; }
        return { t, q };
    }, [tarifa, maquina]);
    const cuenta = useMemo(() => {
        if (!leida) return null;
        const total = presupuestar(medicion, leida.t, { corte: true, encintado: true, renders: 0, cotizacion: false });
        const corte = corteDe(medicion, leida.t), maq = tiempoMaquina(medicion, leida.q);
        return { total, corte, maq };
    }, [leida, medicion]);

    const guardar = async () => {
        if (!leida) return setError('Revisa los números: todos los campos necesitan una cantidad.');
        setGuardando(true);
        setError(null);
        try {
            await api.guardarTarifaFabricantes(leida.t, publicada);
            await api.setAjuste('maquina_cnc', leida.q);
            setEnSitio(publicada);
            setSucio(false);
            setListo(true);
            setTimeout(() => setListo(false), 2500);
        } catch (e: any) {
            setError(`No se guardó: ${e?.message || e}`);
        } finally { setGuardando(false); }
    };

    const entrada = 'w-full border border-gray-200 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 rounded px-3 py-2 text-sm';
    return (
        <section className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-xl p-6 shadow-sm" data-tarifa-fabricantes>
            <div className="flex items-start gap-3 mb-1">
                <Hammer size={18} className="text-primary mt-1 flex-shrink-0" />
                <div>
                    <h2 className="font-serif text-2xl dark:text-white">Tarifa a fabricantes</h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-3xl leading-relaxed">
                        Lo que cobras a otros carpinteros por diseño, corte en router y encintado, más IVA y sin material.
                        Al publicarla, la página de fabricantes pone precio a cada proyecto. Sin publicar sólo enseña piezas, hojas y metros.
                    </p>
                </div>
            </div>
            {error && (
                <div role="alert" className="flex items-start gap-3 p-4 mt-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 rounded-xl text-sm text-red-700 dark:text-red-300">
                    <AlertCircle size={16} className="flex-shrink-0 mt-0.5" /><span>{error}</span>
                </div>
            )}
            {cargando && <p className="text-sm text-gray-400 mt-4 flex items-center gap-2"><Loader size={14} className="animate-spin" /> Cargando…</p>}
            {!cargando && (
                <>
                    <div className="mt-5 grid grid-cols-2 lg:grid-cols-5 gap-4">
                        {CLAVES.map(c => (
                            <label key={c} className="block" title={CONCEPTOS[c].ayuda}>
                                <span className="block text-sm dark:text-gray-200">{CONCEPTOS[c].nombre}</span>
                                <span className="block text-xs text-gray-500 mb-1">$ {CONCEPTOS[c].unidad}</span>
                                <input inputMode="decimal" value={tarifa[c]} name={`tarifa_${c}`} className={entrada}
                                    onChange={e => { setTarifa(t => ({ ...t, [c]: e.target.value })); setSucio(true); }} />
                            </label>
                        ))}
                    </div>
                    <details className="mt-5">
                        <summary className="text-sm cursor-pointer dark:text-gray-200">Tu router: lo que te cuesta cortar (no se publica)</summary>
                        <div className="mt-3 grid grid-cols-2 lg:grid-cols-5 gap-4">
                            {MAQUINA.map(({ clave, nombre }) => (
                                <label key={clave} className="block">
                                    <span className="block text-xs text-gray-500 mb-1">{nombre}</span>
                                    <input inputMode="decimal" value={maquina[clave]} name={`maquina_${clave}`} className={entrada}
                                        onChange={e => { setMaquina(t => ({ ...t, [clave]: e.target.value })); setSucio(true); }} />
                                </label>
                            ))}
                        </div>
                    </details>
                    {cuenta && (
                        <div className="mt-5 p-4 bg-gray-50 dark:bg-gray-900 rounded-xl text-sm dark:text-gray-200" data-cuenta>
                            <p>
                                Con la cocina de ejemplo ({medicion.muebles} muebles, {medicion.hojas} hojas) el corte sale
                                a <strong>{pesos(cuenta.total.porPasada ?? 0, 2)} por desplazamiento de sierra</strong>. Las madererías cobran de $9 a $12.
                            </p>
                            <p className="mt-1">
                                Cobras {pesos(cuenta.corte)} de corte y te cuesta {pesos(cuenta.maq.costo)} de
                                máquina ({(cuenta.maq.minutos / 60).toFixed(1)} horas). Con encintado y despiece el proyecto suma {pesos(cuenta.total.total)} + IVA.
                            </p>
                        </div>
                    )}
                    <div className="mt-4 flex flex-wrap items-center justify-end gap-4">
                        <span className={`text-xs mr-auto ${enSitio && !sucio ? 'text-emerald-700' : 'text-gray-500'}`}>
                            {sucio ? 'Cambios sin guardar' : enSitio ? 'En el sitio' : 'No publicada'}
                        </span>
                        <label className="flex items-center gap-2 text-xs dark:text-gray-200 cursor-pointer">
                            <input type="checkbox" checked={publicada} onChange={e => { setPublicada(e.target.checked); setSucio(true); }} /> Publicada
                        </label>
                        {listo ? <span className="text-xs text-emerald-700 flex items-center gap-1 px-4 py-2"><Check size={14} /> Guardada</span> : (
                            <button onClick={guardar} disabled={!sucio || guardando || falta || !leida}
                                className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-[10px] uppercase tracking-widest font-bold rounded disabled:opacity-40">
                                {guardando ? <Loader size={12} className="animate-spin" /> : <Save size={12} />} Guardar
                            </button>
                        )}
                    </div>
                </>
            )}
        </section>
    );
};

export default TarifaFabricantes;
