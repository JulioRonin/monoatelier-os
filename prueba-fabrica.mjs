/**
 * Prueba del motor de despiece (lib/fabrica). `npm run prueba:fabrica`
 *
 *  1. Las piezas de un mueble nunca ocupan el mismo lugar.
 *  2. Los muebles que Forge también sabe hacer salen con las MISMAS piezas.
 *  3. Lo acomodado en hojas cabe, no se encima y no pierde ninguna pieza.
 *  4. Los anchos propuestos suman exactamente el muro.
 *  5. La tarifa da lo que se anuncia: menos de $10 por desplazamiento.
 */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'fabrica-')), salida = join(dir, 'f.mjs');
await build({
    stdin: { contents: ['motor', 'acomodo', 'tarifa', 'propuesta', 'salidas', 'ejemplo', 'leer', 'documento'].map(m => `export * from './lib/fabrica/${m}';`).join('\n'), resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', outfile: salida, logLevel: 'error',
});
const F = await import(salida);
rmSync(dir, { recursive: true });

let fallas = 0;
const ok = (c, m, extra = '') => { console.log(`${c ? '✓' : '✗'} ${m}${c ? '' : `  ${extra}`}`); if (!c) fallas++; };
const entre = (a, s, b, t) => Math.min(a + s, b + t) - Math.max(a, b);
const choques = r => r.armados.flatMap(a => a.piezas.flatMap((p, i) => a.piezas.slice(i + 1).filter(q =>
    entre(p.caja.x, p.caja.sx, q.caja.x, q.caja.sx) > .1 && entre(p.caja.y, p.caja.sy, q.caja.y, q.caja.sy) > .1 && entre(p.caja.z, p.caja.sz, q.caja.z, q.caja.sz) > .1,
).map(q => `${a.id} ${a.mueble.tipo} ${a.mueble.ancho}: ${p.nombre} / ${q.nombre}`)));
const proyecto = (muebles, extra = {}, muro = {}) => ({
    nombre: 'prueba', apertura: 'jaladera', led: true, espFrente: 15, veta: true,
    muros: [{ nombre: 'M', largo: 9000, alto: 2600, piso: muebles, aereos: [], cenefa: true, ...muro }], ...extra,
});

// ── 1. ningún choque, en todos los anchos y aperturas ─────────────────────
let probados = 0; const mal = [];
for (const apertura of ['jaladera', 'gola', 'push']) for (const espFrente of [15, 18, 19]) {
    for (const [tipo, [min, max]] of Object.entries(F.ANCHOS)) {
        for (let a = min; a <= max; a += Math.max(10, Math.round((max - min) / 7))) {
            const m = { ...F.nuevoMueble(tipo), ancho: a };
            const p = tipo === 'alacena' ? proyecto([], { apertura, espFrente }, { aereos: [{ alto: 700, muebles: [m] }, { alto: 400, muebles: [m], frente2: true }] })
                : proyecto([m, ...(tipo === 'despensa' ? [{ ...m, corte: 700, entrepanos: 1 }] : [])], { apertura, espFrente }, { isla: tipo === 'isla' });
            try { mal.push(...choques(F.resolver(p))); probados++; } catch (e) { mal.push(`${tipo} ${a} ${apertura}: ${e.message}`); }
        }
    }
}
ok(!mal.length, `${probados} muebles sin piezas encimadas`, [...new Set(mal)].slice(0, 5).join('; '));

// ── 2. igual que Forge ────────────────────────────────────────────────────
const deForge = JSON.parse(execFileSync('python3', ['-c', `
import json
from mono_forge.generators.base import gabinete_base
from mono_forge.generators.superior import alacena
from mono_forge.generators.cajonera import cajonera
from mono_forge.models import Panel
ms = {
 'base 600': gabinete_base('X', 600, puertas=1, esp_frente=15),
 'base 900': gabinete_base('X', 900, puertas=2, esp_frente=15),
 'tarja 900': gabinete_base('X', 900, puertas=2, entrepanos=0, tarja=True, esp_frente=15),
 'cajonera 600': cajonera('X', 600, [300, 300, 200], esp_frente=15),
 'alacena 600': alacena('X', 600, alto=700, prof=350, puertas=1, esp_frente=15),
 'alacena 900': alacena('X', 900, alto=700, prof=350, puertas=2, esp_frente=15),
}
print(json.dumps({k: [[p.largo, p.ancho, p.espesor, p.cantidad, p.ml_canto] for p in m.panels if not p.accesorio] for k, m in ms.items()}))
`], { cwd: 'mono-forge', encoding: 'utf8' }));
const firma = xs => xs.map(x => [Math.max(x[0], x[1]), Math.min(x[0], x[1]), x[2]].map(n => Math.round(n * 10) / 10).join('×')).sort().join(' ');
for (const [k, piezas] of Object.entries(deForge)) {
    const [tipo, ancho] = k.split(' '), m = { ...F.nuevoMueble(tipo), ancho: +ancho };
    const r = F.resolver(proyecto(tipo === 'alacena' ? [] : [m], {}, { cenefa: false, aereos: tipo === 'alacena' ? [{ alto: 700, muebles: [m] }] : [] }));
    const a = firma(r.piezas.map(q => [q.largo, q.ancho, q.espesor])), b = firma(piezas.flatMap(x => Array(x[3]).fill(x)));
    ok(a === b, `${k}: las mismas piezas que Forge`, `\n   aquí  ${a}\n   Forge ${b}`);
    const ca = r.piezas.reduce((s, q) => s + F.cantoDe(q), 0), cb = piezas.reduce((s, x) => s + x[4], 0);
    ok(Math.abs(ca - cb) < .01, `${k}: el mismo encintado que Forge`, `${ca.toFixed(3)} contra ${cb.toFixed(3)} m`);
}

// ── 3. acomodo ────────────────────────────────────────────────────────────
const P = F.COCINA_EJEMPLO, r = F.resolver(P), hojas = F.acomodar(r.piezas);
ok(!r.avisos.length && !choques(r).length, 'la cocina de ejemplo cuadra', r.avisos.concat(choques(r)).join('; '));
const puestas = hojas.flatMap(h => h.puestas);
ok(puestas.length === r.piezas.length && new Set(puestas.map(q => q.pieza)).size === r.piezas.length, `las ${r.piezas.length} piezas están en alguna hoja, una sola vez`);
ok(puestas.every(q => q.x >= F.MARGEN - .01 && q.y >= F.MARGEN - .01 && q.x + q.w <= 2440 - F.MARGEN + .01 && q.y + q.h <= 1220 - F.MARGEN + .01), 'ninguna se sale de la hoja');
ok(hojas.every(h => h.puestas.every((a, i) => h.puestas.slice(i + 1).every(b => entre(a.x, a.w, b.x, b.w) < -F.FRESA + .01 || entre(a.y, a.h, b.y, b.h) < -F.FRESA + .01))), 'entre pieza y pieza siempre pasa la fresa');
ok(puestas.every(q => !(q.pieza.veta && q.girada)), 'las piezas con veta no se giran');
ok(puestas.every(q => q.pieza.barrenos.every(b => { const [x, y] = F.enHoja(q, b.u, b.v); return x - b.d / 2 > q.x && x + b.d / 2 < q.x + q.w && y - b.d / 2 > q.y && y + b.d / 2 < q.y + q.h; })), 'todos los barrenos caen dentro de su pieza');
const dxf = F.dxfHoja(hojas[0], F.numerar(r));
ok(dxf.startsWith('0\r\nSECTION') && (dxf.match(/\r\nCORTE\r\n66/g) || []).length === hojas[0].puestas.length, 'el DXF trae un contorno por pieza');
const csv = F.csvPiezas({ ...P, colorFrente: '=HYPERLINK("x")' }, r, hojas);
ok(csv.trim().split('\r\n').length === r.piezas.length + 1 && !/(^|,)"?=/m.test(csv), 'la lista en CSV trae todas y no ejecuta fórmulas');

// ── 4. propuestas ─────────────────────────────────────────────────────────
const TODO = ['tarja', 'cajonera', 'torre', 'despensa', 'refrigerador', 'especiero', 'alacenas'], malas = []; let n = 0;
for (let largo = 900; largo <= 7000; largo += 130) for (const alto of [2200, 2440, 2700, 3000]) for (let bits = 0; bits < 128; bits += 7) {
    const { muro } = F.proponer('M', largo, alto, new Set(TODO.filter((_, i) => bits >> i & 1)));
    n++;
    try {
        const s = muro.piso.reduce((a, m) => a + m.ancho, 0), q = F.resolver(proyecto([], { apertura: 'gola', muros: [muro] }));
        if (Math.abs(s - largo) > .5 || q.avisos.length || choques(q).length) malas.push(`${largo}×${alto}/${bits}: suma ${s}, ${q.avisos[0] ?? choques(q)[0] ?? ''}`);
    } catch (e) { malas.push(`${largo}×${alto}/${bits}: ${e.message}`); }
}
ok(!malas.length, `${n} propuestas llenan su muro exacto y se pueden construir`, `${malas.length}: ${malas.slice(0, 6).join('; ')}`);

// ── 5. tarifa ─────────────────────────────────────────────────────────────
const m = F.medir(r, hojas), t = F.TARIFA_PROPUESTA, q = F.presupuestar(m, t, { corte: true, encintado: true, renders: 3, cotizacion: true });
ok(q.porPasada > 7.5 && q.porPasada < 9.5, `el corte sale a $${q.porPasada.toFixed(2)} por desplazamiento de sierra`);
ok(q.total === q.renglones.reduce((s, x) => s + x.importe, 0), `el proyecto suma $${q.total}`);
const chico = F.resolver(proyecto([F.nuevoMueble('base')]));
ok(F.presupuestar(F.medir(chico, F.acomodar(chico.piezas)), t, { corte: false, encintado: false, renders: 0, cotizacion: false }).total === t.minimo, 'un solo mueble paga el mínimo');

// ── 6. lo que llega de fuera ──────────────────────────────────────────────
const vuelta = F.leerProyecto(JSON.parse(JSON.stringify(P)));
ok(vuelta && F.resolver(vuelta).piezas.length === r.piezas.length, 'un proyecto guardado se lee igual');
const basura = [null, 7, 'x', [], {}, { muros: 'x' }, { muros: [null] }, { muros: [{ piso: [{ tipo: '__proto__', ancho: 1e9 }] }] }, { muros: Array(500).fill({ largo: 1e9, alto: -3, piso: Array(500).fill({ tipo: 'base', ancho: 'NaN' }) }) }];
let truena = null;
for (const x of basura) try { const y = F.leerProyecto(x); if (y) F.resolver(y); } catch (e) { truena = `${JSON.stringify(x)?.slice(0, 80)}: ${e.message}`; }
ok(!truena, 'uno roto o malicioso no tumba la plataforma', truena);
const malo = '<img src=x onerror=alert(1)>', M2 = F.leerProyecto({ ...JSON.parse(JSON.stringify(P)), nombre: malo, colorFrente: malo, muros: P.muros.map(m => ({ ...m, nombre: malo })) }), R2 = F.resolver(M2), H2 = F.acomodar(R2.piezas), m2 = F.medir(R2, H2);
const docs = [F.documentoDespiece(M2, R2, H2, m2, [malo]), F.documentoCotizacion(M2, R2, m2, F.presupuestar(m2, t, { corte: true, encintado: true, renders: 0, cotizacion: true }), { fecha: '1 de enero', iva: true, cliente: malo })];
ok(docs.every(d => !d.includes('<img src=x')), 'los documentos escapan lo que escribió la persona');

console.log(fallas ? `\n${fallas} fallas` : '\nTodo bien');
process.exit(fallas ? 1 : 0);
