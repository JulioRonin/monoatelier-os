import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import type { ResumenVisitas } from '../types';

/**
 * Visitas reales del sitio, arriba de las solicitudes.
 *
 * Una visita es alguien que tuvo el sitio a la vista unos segundos; si vuelve
 * después de media hora, cuenta otra. No entran robots, ni vistas previas, ni
 * los navegadores del equipo. Los números salen de resumen_visitas().
 */

const RANGOS = [7, 30, 90] as const;
const PAGINA: Record<string, string> = { inicio: 'Inicio', cuenta: 'Cuenta de cliente', ar: 'Realidad aumentada', fabricantes: 'Fabricantes' };
const DISPOSITIVO: Record<string, string> = { telefono: 'Teléfono', tableta: 'Tableta', computadora: 'Computadora' };
const ORIGEN: Record<string, string> = {
    directo: 'Directo o sin dato', 'google.com': 'Google', 'instagram.com': 'Instagram', 'facebook.com': 'Facebook',
    'tiktok.com': 'TikTok', 'wa.me': 'WhatsApp', 'web.whatsapp.com': 'WhatsApp Web', 'roninstudio.com.mx': 'Ronin Studio',
};
const n = (x: number) => x.toLocaleString('es-MX');
const plural = (x: number, uno: string, varios: string) => `${n(x)} ${x === 1 ? uno : varios}`;
const dia = (iso: string, largo = false) => new Date(iso + 'T12:00:00').toLocaleDateString('es-MX',
    largo ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short' });

/** El primer número redondo que deja aire arriba de la barra más alta. */
function tope(max: number): number {
    if (max <= 4) return 4;
    const p = 10 ** Math.floor(Math.log10(max));
    // a la mitad va otra línea: con menos de 10, sólo pares para no marcar "2.5 visitas"
    return (p === 1 ? [6, 8, 10] : [1, 2, 3, 4, 5, 6, 8, 10]).map(k => k * p).find(v => v >= max)!;
}

const Barras: React.FC<{ datos: ResumenVisitas['por_dia'] }> = ({ datos }) => {
    const [activo, setActivo] = useState<number | null>(null);
    const maximo = Math.max(...datos.map(d => d.visitas));
    const alto = tope(maximo);
    const pico = datos.findIndex(d => d.visitas === maximo);
    const saltos = Math.max(1, Math.ceil(datos.length / 6));
    const a = activo === null ? null : datos[activo];
    return (
        <div>
            <div className="relative h-44 ml-8" onPointerLeave={() => setActivo(null)}>
                {[1, .5, 0].map(f => (
                    <div key={f} className="absolute inset-x-0 border-t border-gray-200 dark:border-gray-700" style={{ bottom: `${f * 100}%` }}>
                        <span className="absolute -left-8 w-6 text-right -translate-y-1/2 text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">{n(alto * f)}</span>
                    </div>
                ))}
                <div className="absolute inset-0 flex" role="group" aria-label="Visitas por día">
                    {datos.map((d, i) => (
                        <button key={d.dia} type="button" data-dia={d.dia} onPointerEnter={() => setActivo(i)} onFocus={() => setActivo(i)} onBlur={() => setActivo(null)}
                            aria-label={`${dia(d.dia, true)}: ${plural(d.visitas, 'visita', 'visitas')}, ${plural(d.personas, 'persona', 'personas')}`}
                            className="relative flex-1 min-w-0 h-full flex items-end justify-center px-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                            {i === pico && maximo > 0 && activo === null && (
                                <span className="absolute text-[11px] font-bold text-gray-700 dark:text-gray-200" style={{ bottom: `calc(${d.visitas / alto * 100}% + 4px)` }}>{n(d.visitas)}</span>
                            )}
                            <span className={`block w-full max-w-[24px] rounded-t-[4px] bg-primary dark:bg-[#5fa596] ${activo !== null && activo !== i ? 'opacity-50' : ''}`}
                                style={{ height: `${d.visitas / alto * 100}%` }} />
                        </button>
                    ))}
                </div>
                {a && (
                    <div className="absolute z-10 px-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-600 shadow-md text-xs whitespace-nowrap pointer-events-none"
                        style={{ bottom: `calc(${a.visitas / alto * 100}% + 8px)`, left: `${(activo! + .5) / datos.length * 100}%`, transform: `translateX(${activo! < datos.length * .2 ? '0' : activo! > datos.length * .8 ? '-100%' : '-50%'})` }}>
                        <b className="text-sm text-gray-900 dark:text-white">{plural(a.visitas, 'visita', 'visitas')}</b>
                        <span className="block text-gray-500 dark:text-gray-400">{plural(a.personas, 'persona', 'personas')}, {dia(a.dia)}</span>
                    </div>
                )}
            </div>
            <div className="flex ml-8 mt-2" aria-hidden="true">
                {datos.map((d, i) => (
                    <span key={d.dia} className="flex-1 min-w-0 relative h-4">
                        {(datos.length - 1 - i) % saltos === 0 && (
                            <span className={`absolute text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap ${i === datos.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}>{dia(d.dia)}</span>
                        )}
                    </span>
                ))}
            </div>
        </div>
    );
};

const Lista: React.FC<{ titulo: string; filas: { nombre: string; vistas: number }[]; nombres: Record<string, string> }> = ({ titulo, filas, nombres }) => {
    const total = filas.reduce((s, f) => s + f.vistas, 0) || 1;
    return (
        <div>
            <h3 className="text-sm font-bold dark:text-white mb-3">{titulo}</h3>
            {filas.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">Sin datos todavía.</p>}
            <ul className="space-y-2.5">
                {filas.map(f => (
                    <li key={f.nombre} className="text-sm">
                        <div className="flex justify-between gap-3 dark:text-gray-200">
                            <span className="truncate">{nombres[f.nombre] ?? f.nombre}</span>
                            <span className="tabular-nums">{n(f.vistas)}</span>
                        </div>
                        <div className="h-1 mt-1 bg-gray-100 dark:bg-gray-700">
                            <div className="h-full bg-primary dark:bg-[#5fa596]" style={{ width: `${f.vistas / total * 100}%` }} />
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
};

const VisitasSitio: React.FC<{ version?: number }> = ({ version = 0 }) => {
    const [dias, setDias] = useState<number>(30);
    const [datos, setDatos] = useState<ResumenVisitas | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let vigente = true;
        setError(null);
        api.getResumenVisitas(dias).then(d => { if (vigente) setDatos(d); }).catch((e: any) => {
            if (!vigente) return;
            const m = String(e?.message || e) + (e?.code || '');
            setError(/PGRST202|resumen_visitas|schema cache/i.test(m)
                ? 'El contador de visitas aún no está instalado. Corre supabase/migrations/20261228_avances_y_visitas.sql en Supabase (SQL Editor).'
                : `No se pudieron leer las visitas: ${e?.message || e}`);
        });
        return () => { vigente = false; };
    }, [dias, version]);

    const cambio = (() => {
        if (!datos?.desde_cuando || !datos.anterior.visitas) return null;
        // sólo se compara contra un periodo que se midió completo
        const inicio = new Date(datos.por_dia[0].dia + 'T12:00:00');
        inicio.setDate(inicio.getDate() - datos.dias);
        if (new Date(datos.desde_cuando + 'T12:00:00') > inicio) return null;
        const p = Math.round((datos.periodo.visitas / datos.anterior.visitas - 1) * 100);
        return `${p > 0 ? '+' : ''}${p}% contra los ${datos.dias} días anteriores`;
    })();

    return (
        <section aria-labelledby="t-visitas" data-visitas className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-xl p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                <h2 id="t-visitas" className="font-serif text-2xl dark:text-white">Visitas al sitio</h2>
                <div className="flex gap-2" role="group" aria-label="Periodo">
                    {RANGOS.map(r => (
                        <button key={r} type="button" aria-pressed={dias === r} onClick={() => setDias(r)}
                            className={`px-4 py-1.5 text-xs font-bold border rounded-full transition-colors ${dias === r
                                ? 'bg-primary text-white border-primary'
                                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:border-primary'}`}>
                            {r} días
                        </button>
                    ))}
                </div>
            </div>

            {error ? <p role="alert" className="text-sm text-amber-900 bg-amber-50 border border-amber-300 p-4 rounded">{error}</p>
                : !datos ? <Loader2 size={20} className="animate-spin text-gray-400" />
                    : (
                        <>
                            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
                                {([
                                    ['Hoy', datos.hoy.visitas, plural(datos.hoy.personas, 'persona', 'personas')],
                                    [`Visitas en ${datos.dias} días`, datos.periodo.visitas, cambio],
                                    ['Personas distintas', datos.periodo.personas, 'Una por navegador'],
                                    ['Solicitudes', datos.solicitudes, datos.periodo.personas
                                        ? `${(datos.solicitudes / datos.periodo.personas * 100).toLocaleString('es-MX', { maximumFractionDigits: 1 })} por cada 100 personas` : null],
                                ] as [string, number, string | null][]).map(([t, v, nota]) => (
                                    <div key={t}>
                                        <dt className="text-xs text-gray-500 dark:text-gray-400">{t}</dt>
                                        <dd className="text-3xl font-serif lining-nums dark:text-white mt-1" data-dato={t}>{n(v)}</dd>
                                        {nota && <dd className="text-xs text-gray-500 dark:text-gray-400 mt-1">{nota}</dd>}
                                    </div>
                                ))}
                            </dl>

                            {datos.desde_cuando === null ? (
                                <p className="text-sm text-gray-600 dark:text-gray-300">
                                    Aún no entra ninguna visita. Se cuentan sólo en monoatelier.org y en monoatelieros.vercel.app/sitio, y las tuyas no suman.
                                </p>
                            ) : (
                                <>
                                    <Barras datos={datos.por_dia} />
                                    <div className="grid md:grid-cols-3 gap-8 mt-8">
                                        <Lista titulo="De dónde llegan" filas={datos.origenes} nombres={ORIGEN} />
                                        <Lista titulo="Qué ven" filas={datos.paginas} nombres={PAGINA} />
                                        <Lista titulo="Con qué" filas={datos.dispositivos} nombres={DISPOSITIVO} />
                                    </div>
                                    <details className="mt-6 text-sm dark:text-gray-200">
                                        <summary className="cursor-pointer text-gray-500 dark:text-gray-400">Ver los números por día</summary>
                                        <table className="mt-3 w-full max-w-md tabular-nums">
                                            <thead><tr className="text-left text-gray-500 dark:text-gray-400"><th className="font-normal py-1">Día</th><th className="font-normal text-right">Visitas</th><th className="font-normal text-right">Personas</th></tr></thead>
                                            <tbody>
                                                {[...datos.por_dia].reverse().filter(d => d.visitas || d.personas).map(d => (
                                                    <tr key={d.dia} className="border-t border-gray-100 dark:border-gray-700"><td className="py-1">{dia(d.dia, true)}</td><td className="text-right">{n(d.visitas)}</td><td className="text-right">{n(d.personas)}</td></tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </details>
                                    <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">
                                        No cuentan robots ni navegadores con la sesión del equipo. Para que otro teléfono o computadora tuya deje de contar en monoatelier.org, abre ahí una vez www.monoatelier.org/?equipo=1.
                                    </p>
                                </>
                            )}
                        </>
                    )}
        </section>
    );
};

export default VisitasSitio;
