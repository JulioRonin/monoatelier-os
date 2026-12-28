import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Eye, EyeOff, Loader2, MessageCircle, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { PhaseEnum, type AvanceProyecto, type Client } from '../types';

/**
 * Avances para el cliente: una nota con fotos por cada paso del proyecto.
 *
 * Lo visible aparece en la cuenta del cliente en el sitio, si su cuenta está
 * ligada con el cliente de este proyecto (Clients → Cuentas del sitio). Las
 * fotos van a un bucket privado; aquí se ven con ligas firmadas que caducan.
 */

const FASE: Record<PhaseEnum, string> = {
    [PhaseEnum.Quote]: 'Cotización', [PhaseEnum.Design_Review]: 'Revisión de diseño', [PhaseEnum.Design_Approval]: 'Aprobación',
    [PhaseEnum.Material_Request]: 'Materiales', [PhaseEnum.Production]: 'Producción', [PhaseEnum.Installation]: 'Instalación',
    [PhaseEnum.Delivery]: 'Entrega',
};
const MAX_FOTOS = 12;
const PORTAL = 'https://www.monoatelier.org/cuenta/';
const hoy = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const fecha = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
const explicar = (e: any) => {
    const m = String(e?.message || e);
    return /avances_proyecto|PGRST205|42P01|Bucket not found/i.test(m + (e?.code || ''))
        ? 'Falta la tabla de avances. Corre supabase/migrations/20261228_avances_y_visitas.sql en Supabase (SQL Editor).' : m;
};

interface Props { projectId: string; projectName: string; faseActual: PhaseEnum; client: Client | null }

const AvancesProyecto: React.FC<Props> = ({ projectId, projectName, faseActual, client }) => {
    const [avances, setAvances] = useState<AvanceProyecto[] | null>(null);
    const [ligas, setLigas] = useState<Record<string, string>>({});
    const [cuentaLigada, setCuentaLigada] = useState<boolean | null>(null);
    const [error, setError] = useState<string | null>(null);

    const [titulo, setTitulo] = useState('');
    const [nota, setNota] = useState('');
    const [fase, setFase] = useState<PhaseEnum>(faseActual);
    const [dia, setDia] = useState(hoy());
    const [visible, setVisible] = useState(true);
    const [fotos, setFotos] = useState<File[]>([]);
    const [guardando, setGuardando] = useState<string | null>(null);

    useEffect(() => { setFase(faseActual); }, [faseActual]);
    const previas = useMemo(() => fotos.map(f => URL.createObjectURL(f)), [fotos]);
    useEffect(() => () => previas.forEach(URL.revokeObjectURL), [previas]);

    const cargar = async () => {
        try {
            const lista = await api.getAvances(projectId);
            setAvances(lista);
            setLigas(await api.firmarFotosAvances(lista.flatMap(a => a.fotos)));
        } catch (e) { setAvances([]); setError(explicar(e)); }
    };
    useEffect(() => { setAvances(null); setError(null); cargar(); }, [projectId]);
    useEffect(() => {
        if (!client) { setCuentaLigada(false); return; }
        api.getCuentasCliente().then(c => setCuentaLigada(c.some(x => x.clientId === String(client.id)))).catch(() => setCuentaLigada(null));
    }, [client?.id]);

    const agregar = (lista: FileList | null) => {
        const nuevas = [...(lista ?? [])].filter(f => f.type.startsWith('image/'));
        setFotos(f => [...f, ...nuevas].slice(0, MAX_FOTOS));
    };

    const publicar = async (e: React.FormEvent) => {
        e.preventDefault();
        if (guardando) return;
        if (titulo.trim().length < 2) { setError('Escribe un título para el avance.'); return; }
        setError(null);
        try {
            await api.crearAvance({ projectId, titulo: titulo.trim(), nota: nota.trim(), fase, fecha: dia || hoy(), visible }, fotos,
                (i, de) => setGuardando(de ? `Subiendo foto ${i} de ${de}` : 'Publicando'));
            setTitulo(''); setNota(''); setFotos([]); setDia(hoy()); setVisible(true);
            await cargar();
        } catch (err) { setError(explicar(err)); } finally { setGuardando(null); }
    };

    const alternar = async (a: AvanceProyecto) => {
        setError(null);
        try {
            await api.mostrarAvance(a.id, !a.visible);
            setAvances(l => l!.map(x => x.id === a.id ? { ...x, visible: !a.visible } : x));
        } catch (e) { setError(explicar(e)); }
    };
    const borrar = async (a: AvanceProyecto) => {
        if (!confirm(`¿Borrar "${a.titulo}"${a.fotos.length ? ` y sus ${a.fotos.length} fotos` : ''}? No se puede deshacer.`)) return;
        setError(null);
        try { await api.borrarAvance(a); setAvances(l => l!.filter(x => x.id !== a.id)); } catch (e) { setError(explicar(e)); }
    };

    const tel = (client?.phone ?? '').replace(/\D/g, '');
    const aviso = (a: AvanceProyecto) => `https://wa.me/${tel.length === 10 ? '52' + tel : tel}?text=${encodeURIComponent(
        `Hola ${client?.fullName.split(' ')[0] ?? ''}, hay un avance nuevo de tu proyecto "${projectName}": ${a.titulo}. Lo ves con fotos en tu cuenta: ${PORTAL}`)}`;

    const campo = 'w-full bg-transparent border border-gray-200 dark:border-gray-600 px-3 py-2 text-sm dark:text-white focus:outline-none focus:border-primary';
    const etiqueta = 'block text-xs text-gray-500 dark:text-gray-400 mb-1';

    return (
        <section data-avances className="bg-white dark:bg-gray-800 p-8 border border-gray-100 dark:border-gray-700">
            <h3 className="font-serif text-3xl dark:text-white mb-2">Avances para el cliente</h3>
            <p className="text-sm text-gray-600 dark:text-gray-300 mb-6" data-liga>
                {!client ? 'Este proyecto no tiene cliente asignado: elige uno arriba y guarda para que alguien pueda ver los avances.'
                    : cuentaLigada ? `${client.fullName} los ve con sus fotos en su cuenta del sitio.`
                        : cuentaLigada === false ? `${client.fullName} todavía no tiene una cuenta ligada, así que aún no los ve. Pídele que se registre en ${PORTAL} y lígala en Clients, Cuentas del sitio.`
                            : 'El cliente los ve con sus fotos en su cuenta del sitio.'}
            </p>

            {error && <p role="alert" className="mb-6 text-sm text-red-900 bg-red-50 border border-red-300 p-4 rounded">{error}</p>}

            <form onSubmit={publicar} className="grid md:grid-cols-2 gap-5 pb-8 mb-8 border-b border-gray-100 dark:border-gray-700">
                <label className="md:col-span-2"><span className={etiqueta}>Título</span>
                    <input name="titulo" className={campo} value={titulo} maxLength={120} onChange={e => setTitulo(e.target.value)} placeholder="Cortamos los frentes de nogal" /></label>
                <label className="md:col-span-2"><span className={etiqueta}>Nota (opcional)</span>
                    <textarea name="nota" className={campo} rows={3} value={nota} maxLength={2000} onChange={e => setNota(e.target.value)} /></label>
                <label><span className={etiqueta}>Fase</span>
                    <select name="fase" className={campo} value={fase} onChange={e => setFase(e.target.value as PhaseEnum)}>
                        {Object.values(PhaseEnum).map(f => <option key={f} value={f}>{FASE[f]}</option>)}
                    </select></label>
                <label><span className={etiqueta}>Fecha</span>
                    <input name="fecha" type="date" className={campo} value={dia} max={hoy()} onChange={e => setDia(e.target.value)} /></label>

                <div className="md:col-span-2">
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                        {previas.map((u, i) => (
                            <div key={u} className="relative aspect-square">
                                <img src={u} alt={fotos[i].name} className="w-full h-full object-cover" />
                                <button type="button" aria-label={`Quitar ${fotos[i].name}`} onClick={() => setFotos(f => f.filter((_, j) => j !== i))}
                                    className="absolute top-1 right-1 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center"><X size={14} /></button>
                            </div>
                        ))}
                        {fotos.length < MAX_FOTOS && (
                            <label className="aspect-square border-2 border-dashed border-gray-200 dark:border-gray-600 hover:border-primary flex flex-col items-center justify-center gap-2 cursor-pointer text-gray-500 dark:text-gray-300 text-xs text-center focus-within:border-primary">
                                <Camera size={20} /> Agregar fotos
                                <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only"
                                    onChange={e => { agregar(e.target.files); e.target.value = ''; }} />
                            </label>
                        )}
                    </div>
                </div>

                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-4">
                    <label className="flex items-center gap-2 text-sm dark:text-gray-200">
                        <input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} /> El cliente lo puede ver
                    </label>
                    <button type="submit" disabled={!!guardando} className="bg-primary text-white px-6 py-3 text-xs font-bold hover:bg-gray-800 transition-colors flex items-center gap-2 disabled:opacity-60">
                        {guardando ? <><Loader2 size={14} className="animate-spin" /> {guardando}</> : visible ? 'Publicar avance' : 'Guardar sin publicar'}
                    </button>
                </div>
            </form>

            {avances === null ? <Loader2 size={20} className="animate-spin text-gray-400" />
                : avances.length === 0 && !error ? <p className="text-sm text-gray-500 dark:text-gray-400">Aún no hay avances. El primero que publiques aparece aquí y en la cuenta del cliente.</p>
                    : (
                        <ol className="space-y-8">
                            {avances.map(a => (
                                <li key={a.id} data-avance={a.id} className={a.visible ? '' : 'opacity-60'}>
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-xs text-gray-500 dark:text-gray-400">{fecha(a.fecha)}{a.fase ? `, ${(FASE[a.fase as PhaseEnum] ?? a.fase).toLowerCase()}` : ''}{a.visible ? '' : ' (oculto para el cliente)'}</p>
                                            <h4 className="font-serif text-xl dark:text-white break-words">{a.titulo}</h4>
                                            {a.nota && <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap mt-1 max-w-prose">{a.nota}</p>}
                                        </div>
                                        <div className="flex items-center gap-4 text-xs text-gray-600 dark:text-gray-300">
                                            {a.visible && cuentaLigada && tel.length >= 10 && (
                                                <a href={aviso(a)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-primary"><MessageCircle size={14} /> Avisarle</a>
                                            )}
                                            <button type="button" onClick={() => alternar(a)} className="flex items-center gap-1 hover:text-primary">
                                                {a.visible ? <><EyeOff size={14} /> Ocultar</> : <><Eye size={14} /> Mostrar</>}
                                            </button>
                                            <button type="button" onClick={() => borrar(a)} className="flex items-center gap-1 hover:text-red-600"><Trash2 size={14} /> Borrar</button>
                                        </div>
                                    </div>
                                    {a.fotos.length > 0 && (
                                        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 mt-3">
                                            {a.fotos.map((f, i) => ligas[f]
                                                ? <a key={f} href={ligas[f]} target="_blank" rel="noopener noreferrer"><img src={ligas[f]} alt={`${a.titulo}, foto ${i + 1}`} loading="lazy" className="w-full aspect-square object-cover" /></a>
                                                : <div key={f} className="aspect-square bg-gray-100 dark:bg-gray-700" />)}
                                        </div>
                                    )}
                                </li>
                            ))}
                        </ol>
                    )}
        </section>
    );
};

export default AvancesProyecto;
