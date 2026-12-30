/**
 * Los dos papeles que salen de un proyecto, en HTML listo para imprimir:
 * el despiece (para el taller) y la cotización del servicio (para quien pide).
 */
import { cubiertaDe, type Proyecto, type Resultado } from './motor';
import type { Hoja } from './acomodo';
import { alzado, cantosDe, hojaSVG, listaPorMueble, materialDe, numerar } from './salidas';
import { cantoDe } from './motor';
import type { Medicion, Presupuesto } from './tarifa';

const esc = (s: string | number) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const n = (v: number, d = 1) => v.toLocaleString('es-MX', { maximumFractionDigits: d });
const pesos = (v: number) => '$' + Math.round(v).toLocaleString('es-MX');

const pagina = (titulo: string, cuerpo: string) => `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<style>
@page{size:letter;margin:14mm 13mm}
*{box-sizing:border-box}body{margin:0;color:#0C0431;font:400 10.5pt/1.4 'Jost Variable',Jost,Futura,'Century Gothic',sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media screen{body{max-width:900px;margin:0 auto;padding:32px 24px}}
h1{font-size:27pt;line-height:1.02;letter-spacing:-.03em;font-weight:400;margin:0 0 6pt}h2{font-size:16pt;font-weight:400;letter-spacing:-.02em;margin:20pt 0 7pt;break-after:avoid}h3{font-size:12pt;font-weight:500;margin:13pt 0 4pt;break-after:avoid}
p{margin:0 0 6pt;max-width:44em}.suave{color:#565072}
table{width:100%;border-collapse:collapse;font-variant-numeric:lining-nums tabular-nums}th{text-align:left;font-weight:500;color:#565072;border-bottom:1.5pt solid #0C0431;padding:3pt 6pt 3pt 0}td{border-bottom:.5pt solid #D6D5DE;padding:3pt 6pt 3pt 0;vertical-align:top}tr{break-inside:avoid}.d{text-align:right;padding-right:10pt}
.datos{display:grid;grid-template-columns:repeat(4,1fr);background:#E1C34F;margin:12pt 0}.datos div{padding:9pt 11pt}.datos b{display:block;font-size:19pt;font-weight:400;line-height:1.1}
.alzados{display:grid;grid-template-columns:1fr 1fr;gap:12pt}.alzados figure{margin:0;break-inside:avoid}.alzados svg{max-height:62mm;width:100%}.alzados figure:first-child,.alzados .ancho{grid-column:1/-1}.alzados figure:first-child svg,.alzados .ancho svg{max-height:92mm}
.hojas{display:grid;grid-template-columns:1fr 1fr;gap:10pt 12pt}.hojas figure{margin:0;break-inside:avoid}figcaption{color:#565072;font-size:9pt;margin-top:2pt}
.pend{background:#F2F2F4;padding:9pt 12pt 6pt;margin:10pt 0;break-inside:avoid}.pend ul{margin:3pt 0;padding-left:14pt}.pend li{margin-bottom:3pt}
.total td{font-size:15pt;border-bottom:0;border-top:1.5pt solid #0C0431}.salto{break-before:page}
</style></head><body>${cuerpo}</body></html>`;

const alzadosDe = (p: Proyecto, r: Resultado) => `<div class="alzados">${p.muros.map((m, i) =>
    `<figure${m.largo > 3000 ? ' class="ancho"' : ''}>${alzado(p, r, i)}<figcaption>${esc(m.nombre)}</figcaption></figure>`).join('')}</div>`;
const pendientes = (xs: string[]) => xs.length ? `<div class="pend"><h3 style="margin-top:0">Confirma esto antes de cortar</h3><ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';

export function documentoDespiece(p: Proyecto, r: Resultado, hojas: Hoja[], m: Medicion, porConfirmar: string[] = []): string {
    const num = numerar(r);
    const grupos = new Map<string, number>();
    for (const h of hojas) { const k = materialDe(h.material, p, h.espesor); grupos.set(k, (grupos.get(k) ?? 0) + 1); }
    const rangos = (xs: number[]) => { const o: string[] = []; for (let i = 0; i < xs.length; i++) { let j = i; while (xs[j + 1] === xs[j] + 1) j++; o.push(j > i ? `${xs[i]}–${xs[j]}` : `${xs[i]}`); i = j; } return o.join(', '); };
    return pagina(`Despiece, ${p.nombre}`, `
<h1>${esc(p.nombre)}</h1><p class="suave">Despiece, encintado y acomodo en hojas. Mono Atelier.</p>
<div class="datos"><div><b>${m.piezas}</b>piezas</div><div><b>${m.hojas}</b>hojas</div><div><b>${n(m.cantoM, 0)} m</b>de encintado</div><div><b>${m.barrenos}</b>barrenos</div></div>
${pendientes([...porConfirmar, ...r.avisos])}
<h2>Alzados</h2><p class="suave">Medidas en centímetros.</p>${alzadosDe(p, r)}
<h2>Material</h2><table><tr><th>Tablero de 2440 × 1220</th><th class="d">Hojas</th></tr>${[...grupos].map(([k, v]) => `<tr><td>${esc(k)}</td><td class="d">${v}</td></tr>`).join('')}</table>
${cubiertaDe(r) ? `<p class="suave" style="margin-top:6pt">La cubierta no va en este despiece. Muebles bajos sobre muro: ${n(cubiertaDe(r), 2)} m.</p>` : ''}
<h2>Herrajes</h2><table><tr><th>Herraje</th><th class="d">Cantidad</th></tr>${r.herrajes.map(h => `<tr><td>${esc(h.nombre)}</td><td class="d">${n(h.cantidad)} ${h.unidad}</td></tr>`).join('')}</table>
<h2 class="salto">Piezas por mueble</h2><p class="suave">Medidas finales en milímetros, ya cortadas. El número es la etiqueta de la pieza en su hoja. "Largo" y "corto" dicen qué lados llevan cinta.</p>
${listaPorMueble(r).map(a => `<h3>${esc(a.id)}, ${esc(a.tipo.toLowerCase())} de ${n(a.ancho / 10)} cm</h3>${a.notas.map(t => `<p class="suave">${esc(t)}</p>`).join('')}
<table><tr><th style="width:13%">No.</th><th style="width:24%">Pieza</th><th class="d">Cant.</th><th class="d">Largo</th><th class="d">Ancho</th><th style="width:25%">Material</th><th style="width:19%">Cinta</th></tr>
${a.piezas.map(f => `<tr><td>${rangos(f.numeros)}</td><td>${esc(f.nombre)}</td><td class="d">${f.cantidad}</td><td class="d">${n(f.pieza.largo)}</td><td class="d">${n(f.pieza.ancho)}</td><td>${esc(materialDe(f.pieza.material, p, f.pieza.espesor))}</td><td>${cantosDe(f.pieza)}</td></tr>`).join('')}</table>`).join('')}
<h2 class="salto">Acomodo en hojas</h2><p class="suave">Para router con fresa de 1/4". Las piezas con veta no se giran.</p>
<div class="hojas">${hojas.map((h, i) => `<figure>${hojaSVG(h, num)}<figcaption>Hoja ${i + 1}. ${esc(materialDe(h.material, p, h.espesor))}. ${h.puestas.length} piezas, ${Math.round(h.uso * 100)}% usado</figcaption></figure>`).join('')}</div>`);
}

export function documentoCotizacion(p: Proyecto, r: Resultado, m: Medicion, q: Presupuesto, opc: { fecha: string; iva: number; imagen?: string; cliente?: string; porConfirmar?: string[] }): string {
    const iva = q.total * opc.iva;
    return pagina(`Cotización, ${p.nombre}`, `
<h1>${esc(p.nombre)}</h1><p class="suave">Cotización del servicio de diseño, corte y encintado. Mono Atelier, ${esc(opc.fecha)}.${opc.cliente ? ` Para ${esc(opc.cliente)}.` : ''}</p>
${opc.imagen ? `<img src="${esc(opc.imagen)}" alt="" style="width:100%;margin:8pt 0;display:block">` : ''}
<div class="datos"><div><b>${m.muebles}</b>muebles</div><div><b>${m.piezas}</b>piezas</div><div><b>${m.hojas}</b>hojas</div><div><b>${n(m.cantoM, 0)} m</b>de encintado</div></div>
<table><tr><th>Concepto</th><th>Cantidad</th><th class="d">Importe</th></tr>
${q.renglones.map(x => `<tr><td>${esc(x.nombre)}</td><td>${esc(x.cantidad)}</td><td class="d">${pesos(x.importe)}</td></tr>`).join('')}
${q.esMinimo ? `<tr><td colspan="2">Pedido mínimo</td><td class="d">${pesos(q.total)}</td></tr>` : ''}
<tr><td>IVA</td><td>${n(opc.iva * 100)}%</td><td class="d">${pesos(iva)}</td></tr>
<tr class="total"><td colspan="2">Total</td><td class="d">${pesos(q.total + iva)} MXN</td></tr></table>
<h2>No incluye</h2><p>Tableros, herrajes, perfil gola, iluminación, cubierta, flete, armado ni instalación. El material lo puedes traer tú o pedirnos que lo coticemos aparte.</p>
<p class="suave">Corte, barrenado y encintado salen del despiece de esta fecha. Si cambian las medidas se vuelve a calcular.</p>
${pendientes(opc.porConfirmar ?? [])}
<h2 class="salto">Alzados</h2><p class="suave">Medidas en centímetros.</p>${alzadosDe(p, r)}`);
}
