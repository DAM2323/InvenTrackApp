// HU05 · Movimientos, kárdex y reporte de ventas
// Tres secciones: movimientos del período (agrupados por día), kárdex por producto con saldo acumulado
// y reporte de ventas por día con barras de tendencia.
import { api } from '../api.js';
import { state, sucursalNombre } from '../state.js';
import { $, $$, escape, number, money, icon, empty, head } from '../ui.js';

const SECCIONES = [['movimientos', 'Movimientos', 'list'], ['kardex', 'Kárdex', 'clock'], ['ventas', 'Ventas', 'file']];
const TIPOS = [['Todos', 'Todos'], ['Entrada', 'Entradas'], ['Salida', 'Salidas']];
const MENOS = '−';

// ---------- Fechas ----------
const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const haceDias = n => { const d = hoy(); d.setDate(d.getDate() - n); return d; };
const PERIODOS = {
  7: { nombre: '7 días', desde: () => iso(haceDias(6)) },
  30: { nombre: '30 días', desde: () => iso(haceDias(29)) },
  mes: { nombre: 'Este mes', desde: () => { const d = hoy(); d.setDate(1); return iso(d); } }
};

// LocalDateTime llega como "2026-11-20T10:15:30" (hora local) y LocalDate como "2026-11-20".
// El LocalDate se arma a mano: new Date("2026-11-20") lo tomaría como UTC y en Perú saldría el día anterior.
function aFecha(v) {
  if (Array.isArray(v)) { const [y, m, d, h = 0, mi = 0, s = 0] = v; return new Date(y, m - 1, d, h, mi, s); }
  const t = String(v ?? '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) { const [y, m, d] = t.split('-').map(Number); return new Date(y, m - 1, d); }
  return new Date(t.slice(0, 19));
}
const fechaCorta = d => d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/\./g, '');
const hora = d => d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
const mayuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
function tituloDia(d) {
  const k = iso(d);
  if (k === iso(hoy())) return 'Hoy';
  if (k === iso(haceDias(1))) return 'Ayer';
  return mayuscula(d.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }));
}
const diaSemana = d => { const t = tituloDia(d); return t === 'Hoy' || t === 'Ayer' ? t : mayuscula(d.toLocaleDateString('es-PE', { weekday: 'long' })); };
const diasEntre =(a, b) => Math.round((aFecha(b) - aFecha(a)) / 86400000) + 1;

// ---------- Estado de la pantalla ----------
const ui = {
  seccion: 'movimientos', periodo: '30', desde: PERIODOS[30].desde(), hasta: iso(hoy()),
  tipo: 'Todos', idProducto: null, orden: 'fecha', sucursal: null, errorRango: ''
};
let datos = {}; // movimientos, ventas, inventario, stockBajo, kardex{idProducto: filas | {vacio}}, error

const esEntrada = t => String(t ?? '').toLowerCase() === 'entrada';
const firmado = (n, entrada) => (entrada ? '+' : MENOS) + number(Math.abs(n));
const neto = n => (n > 0 ? '+' : n < 0 ? MENOS : '') + number(Math.abs(n));
const unidades = lista => lista.reduce((s, m) => s + (Number(m.cantidad) || 0), 0);

// ---------- Estilos propios (se inyectan una sola vez) ----------
function estilos() {
  if (document.getElementById('kx-css')) return;
  const css = document.createElement('style');
  css.id = 'kx-css';
  css.textContent = `
  .kx-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px;background:#efece0;border-radius:15px;margin-bottom:18px;max-width:520px}
  .kx-tab{border:0;background:none;border-radius:11px;padding:10px 8px;min-height:44px;font-weight:650;font-size:13px;color:var(--muted);display:flex;align-items:center;justify-content:center;gap:8px}
  .kx-tab .icon{width:18px;height:18px}
  .kx-tab.on{background:var(--card);color:var(--text);box-shadow:0 2px 8px #302d1914}
  .kx-panel{background:var(--card);border:1px solid #d9bd6b;box-shadow:0 0 0 4px #f6edcc;border-radius:20px;padding:16px 18px;margin-bottom:20px}
  .kx-panel-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}
  .kx-panel-top b{display:block;font-size:14px}.kx-panel-top small{color:var(--muted)}
  .kx-panel .filters{padding:0}
  .kx-fechas{display:grid;grid-template-columns:1fr 1fr auto;gap:12px;align-items:end}
  .kx-fechas .field{margin:0}
  .kx-fechas .btn{min-width:120px}
  .kx-panel .form-error{margin:12px 0 0}
  .kx-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:16px}
  .kx-kpi{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 18px;display:flex;align-items:center;gap:14px;text-align:left;color:inherit;transition:border-color .15s,transform .15s;min-width:0}
  .kx-kpi:hover{border-color:#d9bd6b;transform:translateY(-1px)}
  .kx-kpi.on{border-color:#b1913e;box-shadow:0 0 0 3px #f3e7bf}
  .kx-kpi .ic{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;background:#f3edd8;color:var(--blue);flex:none}
  .kx-kpi.in .ic{background:#e3f7f0;color:#148367}.kx-kpi.out .ic{background:#fff0d7;color:#b07519}
  .kx-kpi strong{display:block;font-size:26px;line-height:1.1;letter-spacing:-.03em}
  .kx-kpi.in strong{color:#148367}.kx-kpi.out strong{color:#b07519}
  .kx-kpi span{font-size:12px;color:var(--muted);display:block}
  .kx-sec{display:flex;align-items:center;gap:10px;margin:22px 0 10px;font-size:12px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
  .kx-sec b{background:#f3e7bf;color:#805214;border-radius:20px;padding:2px 9px;font-size:11px;letter-spacing:0}
  .kx-sec span{margin-left:auto;text-transform:none;letter-spacing:0;font-weight:650}
  .kx-sec em{font-style:normal}.kx-sec .in{color:#148367}.kx-sec .out{color:#b07519}
  .kx-mov .kx-meta .time{margin-left:0}
  .kx-card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:4px 18px;margin-bottom:12px}
  .kx-card.accion{border-color:#d9bd6b;box-shadow:0 0 0 4px #f6edcc}
  .kx-mov{align-items:center}
  .kx-mov>div:nth-child(2){min-width:0;flex:1}
  .kx-mov b{overflow-wrap:anywhere}
  .kx-mov .kx-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px}
  .kx-mov .kx-meta .pill{padding:2px 8px;font-size:11px}
  .kx-side{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:none}
  .kx-qty{font-size:18px;font-weight:750;letter-spacing:-.02em;white-space:nowrap}
  .kx-qty.in{color:#148367}.kx-qty.out{color:#b07519}
  .kx-link{border:0;background:none;color:var(--blue);font-weight:650;font-size:12px;padding:4px 0;display:inline-flex;align-items:center;gap:2px}
  .kx-link .icon{width:14px;height:14px}
  .kx-alerta{display:flex;align-items:center;gap:14px;padding:14px 0;border-bottom:1px solid var(--line)}
  .kx-alerta:last-child{border-bottom:0}
  .kx-alerta>div{min-width:0;flex:1}
  .kx-alerta b{display:block;font-size:14px;overflow-wrap:anywhere}
  .kx-alerta small{color:var(--muted)}
  .kx-alerta .btn{flex:none}
  .kx-picker{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px;align-items:end}
  .kx-picker .field{margin:0}
  .kx-stock{text-align:right;padding-bottom:4px}
  .kx-stock strong{display:block;font-size:24px;line-height:1.1;letter-spacing:-.03em}
  .kx-stock span{font-size:12px;color:var(--muted)}
  .kx-tabla{background:var(--card);border:1px solid var(--line);border-radius:20px;overflow:hidden}
  .kx-tabla table{font-size:13px}
  .kx-tabla th{padding:12px 14px}.kx-tabla td{padding:12px 14px;vertical-align:middle}
  .kx-tabla tr:last-child td{border-bottom:0}
  .kx-tabla td.num,.kx-tabla th.num{text-align:right;white-space:nowrap}
  .kx-tabla td.saldo{font-weight:750;background:#faf6e8;color:#6d5718}
  .kx-tabla th.saldo{background:#efe5c4;color:#6d5718}
  .kx-tabla tr.ultima td{background:#f6efd7;font-weight:650}
  .kx-tabla tr.ultima td.saldo{background:#ecdca7;color:#4c3c0e;font-size:15px}
  .kx-tabla tr.inicial td{color:var(--muted);font-style:italic}
  .kx-tabla .sub{display:block;color:var(--muted);font-size:11px}
  .kx-mcards{display:none}
  .kx-mcard{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;margin-bottom:10px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:center}
  .kx-mcard.ultima{border-color:#d9bd6b;box-shadow:0 0 0 3px #f6edcc}
  .kx-mcard .top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--muted)}
  .kx-mcard .top .pill{padding:2px 8px;font-size:11px}
  .kx-mcard p{font-size:13px;overflow-wrap:anywhere}.kx-mcard p small{display:block;color:var(--muted)}
  .kx-mcard .saldo{text-align:right;font-size:11px;color:var(--muted);white-space:nowrap}
  .kx-mcard .saldo strong{display:block;font-size:20px;color:#6d5718;line-height:1.1}
  .kx-mcard.ultima .saldo strong{color:#4c3c0e}
  .kx-stats{grid-template-columns:1.4fr 1fr 1fr;margin-bottom:16px}
  .kx-stat{text-align:left;color:inherit;min-width:0;transition:border-color .15s}
  .kx-stat:hover{border-color:#d9bd6b}
  .kx-stat.on{border-color:#b1913e;box-shadow:0 0 0 3px #f3e7bf}
  .kx-stat.big strong{font-size:34px}
  .kx-stat small{display:block;color:var(--muted);font-size:12px;margin-top:4px}
  .kx-barras{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:10px 18px}
  .kx-bar{display:grid;grid-template-columns:130px minmax(0,1fr) 150px;gap:14px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)}
  .kx-bar:last-child{border-bottom:0}
  .kx-bar .dia{font-size:13px;font-weight:650}.kx-bar .dia small{display:block;font-weight:500;color:var(--muted);font-size:11px}
  .kx-bar .pista{height:12px;border-radius:8px;background:#f1eee3;overflow:hidden}
  .kx-bar .relleno{height:100%;border-radius:8px;background:#d9bd6b;min-width:4px}
  .kx-bar.top .relleno{background:var(--blue)}
  .kx-bar .monto{text-align:right;font-weight:700;font-size:14px;white-space:nowrap}
  .kx-bar.top .monto{color:var(--blue)}
  .kx-bar .pill{margin-left:6px;padding:1px 7px;font-size:10px;vertical-align:middle}
  .kx-retry{margin-top:4px}
  @media(max-width:640px){
    .kx-tabs{max-width:none}.kx-tab .icon{display:none}
    .kx-panel{padding:14px}
    .kx-fechas{grid-template-columns:1fr 1fr;gap:10px}
    .kx-fechas .field input{min-width:0;padding:10px}
    .kx-fechas .btn{grid-column:1/-1;width:100%}
    .kx-kpis{gap:8px}
    .kx-kpi{padding:12px;flex-direction:column;align-items:flex-start;gap:8px}
    .kx-kpi .ic{width:34px;height:34px;border-radius:11px}
    .kx-kpi strong{font-size:21px}.kx-kpi span{font-size:11px;line-height:1.3}
    .kx-card{padding:2px 14px}
    .kx-alerta{flex-wrap:wrap}.kx-alerta .btn{width:100%}
    .kx-picker{grid-template-columns:1fr}.kx-stock{text-align:left;display:flex;align-items:baseline;gap:8px}
    .kx-tabla{display:none}.kx-mcards{display:block}
    .kx-stats{grid-template-columns:1fr 1fr}.kx-stats .big{grid-column:1/-1}
    .kx-stat.big strong{font-size:32px}.kx-stat:not(.big) strong{font-size:22px;overflow-wrap:anywhere}
    .kx-barras{padding:6px 14px}
    .kx-bar{grid-template-columns:minmax(0,1fr) auto;gap:6px 10px}
    .kx-bar .pista{grid-column:1/-1;grid-row:2}
  }`;
  document.head.appendChild(css);
}

// ---------- Entrada ----------
export async function render(view) {
  estilos();
  if (ui.sucursal !== state.sucursalId) { ui.sucursal = state.sucursalId; ui.idProducto = null; }
  datos = {}; // cada vez que se entra o cambia la sucursal se piden datos frescos
  pintar(view);
  await cargar(view);
}

function rangoValido() {
  ui.errorRango = !ui.desde || !ui.hasta ? 'Elige las dos fechas del período.'
    : ui.desde > ui.hasta ? 'La fecha «desde» no puede ser mayor que «hasta».' : '';
  return !ui.errorRango;
}

async function cargar(view) {
  const d = datos;
  const seccion = ui.seccion;
  const params = { idSucursal: state.sucursalId };
  // El stock bajo es un extra: si falla, la pantalla sigue funcionando sin el aviso.
  const stockBajo = d.stockBajo ? null : api('/reporte/stock-bajo', { params }).catch(() => []);
  try {
    if (seccion === 'movimientos' && !d.movimientos && rangoValido()) {
      d.movimientos = await api('/movimiento/listar', { params: { ...params, desde: ui.desde, hasta: ui.hasta } }) || [];
    }
    if (seccion === 'ventas' && !d.ventas && rangoValido()) {
      d.ventas = await api('/reporte/ventas', { params: { desde: ui.desde, hasta: ui.hasta, ...params } }) || [];
    }
    if (seccion === 'kardex') {
      if (!d.inventario) d.inventario = await api('/inventario/listar', { params }) || [];
      const id = ui.idProducto;
      if (id && !d.inventario.some(i => i.producto?.id === id)) ui.idProducto = null;
      d.kardex ??= {};
      if (ui.idProducto && !d.kardex[ui.idProducto]) {
        try {
          d.kardex[ui.idProducto] = await api('/movimiento/kardex', { params: { idProducto: ui.idProducto, ...params } }) || [];
        } catch (error) {
          // El backend responde 404 cuando el producto no tiene movimientos: es un estado vacío, no un error.
          if (/no hay movimientos/i.test(error.message)) d.kardex[ui.idProducto] = { vacio: error.message };
          else throw error;
        }
      }
    }
    d.error = '';
  } catch (error) {
    d.error = error.message;
  }
  if (stockBajo) d.stockBajo = await stockBajo;
  // Solo se pinta si la pantalla sigue abierta y nadie la reinició mientras llegaba la respuesta.
  if (d === datos && view.isConnected && ui.seccion === seccion) pintar(view);
}

// ---------- Dibujo ----------
function pintar(view) {
  const cuerpo = ui.seccion === 'kardex' ? seccionKardex() : panelPeriodo() + (ui.seccion === 'movimientos' ? seccionMovimientos() : seccionVentas());
  view.innerHTML =
    head('Kárdex y reportes', `${escape(sucursalNombre())} · Entradas, salidas, saldo por producto y ventas del período.`) +
    `<div class="kx-tabs" role="tablist" aria-label="Secciones">${SECCIONES.map(([k, t, ic]) =>
      `<button class="kx-tab ${k === ui.seccion ? 'on' : ''}" role="tab" aria-selected="${k === ui.seccion}" data-seccion="${k}" type="button">${icon(ic)}${t}</button>`).join('')}</div>` +
    cuerpo;
  enlazar(view);
}

const cargando = () => '<div class="skeleton"></div><div class="skeleton" style="margin-top:12px;height:180px"></div>';
const errorCaja = () => `<div class="form-error" role="alert" style="display:block">${escape(datos.error)}</div><button class="btn secondary kx-retry" id="kx-reintentar" type="button">Volver a intentar</button>`;

function panelPeriodo() {
  const dias = ui.desde && ui.hasta && ui.desde <= ui.hasta ? diasEntre(ui.desde, ui.hasta) : 0;
  const resumen = dias ? `${fechaCorta(aFecha(ui.desde))} – ${fechaCorta(aFecha(ui.hasta))} · ${dias} día${dias === 1 ? '' : 's'}` : 'Elige un rango válido';
  return `<section class="kx-panel" aria-label="Período">
    <div class="kx-panel-top"><div><b>Período</b><small>${resumen}</small></div>
      <div class="filters">${Object.entries(PERIODOS).map(([k, p]) => `<button class="filter ${ui.periodo === k ? 'active' : ''}" data-periodo="${k}" type="button">${p.nombre}</button>`).join('')}</div></div>
    <form class="kx-fechas" id="kx-fechas" novalidate>
      <div class="field"><label for="kx-desde">Desde</label><input id="kx-desde" type="date" value="${ui.desde}" required></div>
      <div class="field"><label for="kx-hasta">Hasta</label><input id="kx-hasta" type="date" value="${ui.hasta}" required></div>
      <button class="btn" type="submit">${icon('search')} Ver</button>
    </form>
    <div class="form-error" id="kx-rango" role="alert" style="display:${ui.errorRango ? 'block' : 'none'}">${escape(ui.errorRango)}</div>
  </section>`;
}

function kpis(lista, terceraEtiqueta, terceraValor) {
  const ent = lista.filter(m => esEntrada(m.tipo));
  const sal = lista.filter(m => !esEntrada(m.tipo));
  const uE = unidades(ent), uS = unidades(sal);
  const plural = n => `${number(n)} movimiento${n === 1 ? '' : 's'}`;
  return `<div class="kx-kpis">
    <button class="kx-kpi in ${ui.tipo === 'Entrada' ? 'on' : ''}" data-tipo="Entrada" type="button"><div class="ic">${icon('arrow')}</div><div><strong>+${number(uE)}</strong><span>Unidades que entraron · ${plural(ent.length)}</span></div></button>
    <button class="kx-kpi out ${ui.tipo === 'Salida' ? 'on' : ''}" data-tipo="Salida" type="button"><div class="ic">${icon('up')}</div><div><strong>${uS ? MENOS : ''}${number(uS)}</strong><span>Unidades que salieron · ${plural(sal.length)}</span></div></button>
    <button class="kx-kpi ${ui.tipo === 'Todos' ? 'on' : ''}" data-tipo="Todos" type="button"><div class="ic">${icon('check')}</div><div><strong>${terceraValor ?? neto(uE - uS)}</strong><span>${terceraEtiqueta || 'Neto del período · ver todos'}</span></div></button>
  </div>
  <div class="filters">${TIPOS.map(([k, t]) => {
    const n = k === 'Todos' ? lista.length : k === 'Entrada' ? ent.length : sal.length;
    return `<button class="filter ${ui.tipo === k ? 'active' : ''}" data-tipo="${k}" type="button">${t} · ${number(n)}</button>`;
  }).join('')}</div>`;
}

const pillTipo = t => `<span class="pill ${esEntrada(t) ? 'good' : 'warn'}">${esEntrada(t) ? 'Entrada' : 'Salida'}</span>`;

function avisoStockBajo() {
  const bajos = datos.stockBajo || [];
  if (!bajos.length) return '';
  return `<div class="notice warn">${icon('bell')}<div><strong>${number(bajos.length)} producto${bajos.length === 1 ? ' está' : 's están'} bajo el stock mínimo</strong><p>Revisa su kárdex para ver qué salió y planifica la reposición. <button class="kx-link" data-ir-kardex type="button">Ver en Kárdex ${icon('chevron')}</button></p></div></div>`;
}

function seccionMovimientos() {
  if (ui.errorRango) return '';
  if (datos.error) return errorCaja();
  if (!datos.movimientos) return cargando();
  const lista = datos.movimientos.map(m => ({ ...m, tipo: m.tipoMovimiento, f: aFecha(m.fecha) }));
  if (!lista.length) return avisoStockBajo() + empty('Sin movimientos en este período', 'No hubo entradas ni salidas entre esas fechas. Prueba con «30 días» o amplía el rango y toca «Ver».', 'list');

  const visibles = lista.filter(m => ui.tipo === 'Todos' || (ui.tipo === 'Entrada') === esEntrada(m.tipo))
    .sort((a, b) => b.f - a.f || (b.id ?? 0) - (a.id ?? 0));
  const grupos = new Map();
  visibles.forEach(m => { const k = iso(m.f); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(m); });

  const html = [...grupos.values()].map(items => {
    const e = unidades(items.filter(m => esEntrada(m.tipo))), s = unidades(items.filter(m => !esEntrada(m.tipo)));
    const totales = [e ? `<em class="in">+${number(e)}</em>` : '', s ? `<em class="out">${MENOS}${number(s)}</em>` : ''].filter(Boolean).join(' · ');
    return `<div class="kx-sec">${escape(tituloDia(items[0].f))} <b>${items.length}</b><span>${totales}</span></div>
      <div class="kx-card">${items.map(movimiento).join('')}</div>`;
  }).join('');

  return avisoStockBajo() + kpis(lista) +
    (visibles.length ? html : empty(`Sin ${ui.tipo === 'Entrada' ? 'entradas' : 'salidas'} en este período`, 'Toca «Todos» para ver el resto de movimientos.', 'list'));
}

function movimiento(m) {
  const entrada = esEntrada(m.tipo);
  const detalle = [m.motivo, m.usuario?.nombre && `por ${m.usuario.nombre}`].filter(Boolean).map(escape).join(' · ');
  return `<div class="movement-item kx-mov ${entrada ? '' : 'out'}">
    <div class="symbol">${icon(entrada ? 'arrow' : 'up')}</div>
    <div><b>${escape(m.producto?.nombre || 'Producto')}</b>${detalle ? `<p>${detalle}</p>` : ''}
      <div class="kx-meta">${pillTipo(m.tipo)}<span class="time">${hora(m.f)}</span></div></div>
    <div class="kx-side"><span class="kx-qty ${entrada ? 'in' : 'out'}">${firmado(m.cantidad, entrada)}</span>
      ${m.producto?.id ? `<button class="kx-link" data-kardex="${m.producto.id}" type="button">Kárdex ${icon('chevron')}</button>` : ''}</div>
  </div>`;
}

function seccionKardex() {
  if (datos.error) return errorCaja();
  if (!datos.inventario) return cargando();
  const inventario = [...datos.inventario].sort((a, b) => String(a.producto?.nombre).localeCompare(String(b.producto?.nombre), 'es'));
  if (!inventario.length) return empty('Esta sucursal no tiene productos', 'Registra una compra o un traslado hacia esta sucursal y aquí verás su kárdex.', 'box');

  const bajos = (datos.stockBajo || []).filter(b => b.idProducto !== ui.idProducto);
  const accion = bajos.length ? `<div class="kx-sec">Requieren tu acción <b>${bajos.length}</b></div>
    <div class="kx-card accion">${bajos.slice(0, 4).map(b => `<div class="kx-alerta">
      <div><b>${escape(b.producto)}</b><small>Quedan ${number(b.disponible)} · mínimo ${number(b.minimo)}</small></div>
      <span class="pill warn">Stock bajo</span>
      <button class="btn small" data-kardex="${b.idProducto}" type="button">${icon('clock')} Ver kárdex</button></div>`).join('')}
      ${bajos.length > 4 ? `<div class="kx-alerta"><small>y ${bajos.length - 4} producto${bajos.length - 4 === 1 ? '' : 's'} más con stock bajo.</small></div>` : ''}</div>` : '';

  const inv = inventario.find(i => i.producto?.id === ui.idProducto);
  const picker = `<section class="kx-panel" aria-label="Producto"><div class="kx-picker">
    <div class="field"><label for="kx-producto">Producto</label><select id="kx-producto">
      <option value="">Elige un producto…</option>
      ${inventario.map(i => `<option value="${i.producto.id}" ${i.producto.id === ui.idProducto ? 'selected' : ''}>${escape(i.producto.nombre)}${i.producto.codigo ? ' · ' + escape(i.producto.codigo) : ''}</option>`).join('')}
    </select></div>
    ${inv ? `<div class="kx-stock"><strong>${number(inv.cantidadDisponible)}</strong><span>en stock hoy</span></div>` : ''}
  </div></section>`;

  return accion + picker + (ui.idProducto ? tablaKardex(inv) : empty('Elige un producto', 'Selecciona un producto arriba para ver cada entrada y salida con el saldo después de cada movimiento.', 'clock'));
}

function tablaKardex(inv) {
  const filas = datos.kardex?.[ui.idProducto];
  if (!filas) return cargando();
  if (filas.vacio || !filas.length) return empty('Este producto aún no tiene movimientos', 'Cuando se venda, compre o traslade aparecerá aquí. Elige otro producto para revisar su kárdex.', 'clock');

  // Saldo acumulado de más antiguo a más reciente. Si el stock de hoy no cuadra con la suma de movimientos,
  // la diferencia es el stock que ya existía antes del primer movimiento registrado (saldo inicial).
  const lista = filas.map(r => ({ ...r, f: aFecha(r.fecha) })).sort((a, b) => a.f - b.f);
  const totalNeto = lista.reduce((s, r) => s + (esEntrada(r.tipo) ? 1 : -1) * (Number(r.cantidad) || 0), 0);
  const inicial = inv ? Number(inv.cantidadDisponible) - totalNeto : 0;
  let saldo = inicial;
  lista.forEach(r => { saldo += (esEntrada(r.tipo) ? 1 : -1) * (Number(r.cantidad) || 0); r.saldo = saldo; });
  const ultimo = lista[lista.length - 1];

  const visibles = lista.filter(r => ui.tipo === 'Todos' || (ui.tipo === 'Entrada') === esEntrada(r.tipo));
  const verInicial = inicial !== 0 && ui.tipo === 'Todos';

  const filaTabla = r => {
    const e = esEntrada(r.tipo);
    return `<tr class="${r === ultimo ? 'ultima' : ''}">
      <td>${fechaCorta(r.f)}<span class="sub">${hora(r.f)}</span></td><td>${pillTipo(r.tipo)}</td>
      <td class="num"><span class="kx-qty ${e ? 'in' : 'out'}" style="font-size:14px">${firmado(r.cantidad, e)}</span></td>
      <td>${escape(r.motivo || '—')}</td><td>${escape(r.usuario || '—')}</td><td class="num saldo">${number(r.saldo)}</td></tr>`;
  };
  const tarjeta = r => {
    const e = esEntrada(r.tipo);
    return `<article class="kx-mcard ${r === ultimo ? 'ultima' : ''}">
      <div class="top">${pillTipo(r.tipo)}<span>${fechaCorta(r.f)} · ${hora(r.f)}</span>${r === ultimo ? '<span class="pill">Último</span>' : ''}</div>
      <span class="kx-qty ${e ? 'in' : 'out'}">${firmado(r.cantidad, e)}</span>
      <p>${escape(r.motivo || 'Sin motivo')}<small>${escape(r.usuario || '')}</small></p>
      <div class="saldo"><strong>${number(r.saldo)}</strong>saldo</div></article>`;
  };

  const tercera = `Saldo actual · ${inv ? 'cuadra con el stock' : 'calculado'}`;
  return kpis(lista, tercera, number(ultimo.saldo)) +
    (!visibles.length ? empty(`Sin ${ui.tipo === 'Entrada' ? 'entradas' : 'salidas'} para este producto`, 'Toca «Todos» para ver el kárdex completo.', 'clock') :
      `<div class="kx-tabla"><table><thead><tr><th>Fecha</th><th>Tipo</th><th class="num">Cantidad</th><th>Motivo</th><th>Usuario</th><th class="num saldo">Saldo</th></tr></thead><tbody>
        ${verInicial ? `<tr class="inicial"><td colspan="5">Saldo inicial (stock antes del primer movimiento registrado)</td><td class="num saldo">${number(inicial)}</td></tr>` : ''}
        ${visibles.map(filaTabla).join('')}</tbody></table></div>
      <div class="kx-mcards">${verInicial ? `<article class="kx-mcard"><p>Saldo inicial<small>Stock antes del primer movimiento registrado</small></p><div class="saldo"><strong>${number(inicial)}</strong>saldo</div></article>` : ''}
        ${visibles.map(tarjeta).join('')}</div>`);
}

function seccionVentas() {
  if (ui.errorRango) return '';
  if (datos.error) return errorCaja();
  if (!datos.ventas) return cargando();
  const filas = datos.ventas.map(v => ({ f: aFecha(v.dia), total: Number(v.total) || 0 }));
  if (!filas.length) return empty('Sin ventas en este período', 'No hay ventas registradas entre esas fechas en esta sucursal. Prueba con un rango más amplio y toca «Ver».', 'file');

  const total = filas.reduce((s, v) => s + v.total, 0);
  const mejor = filas.reduce((a, b) => (b.total > a.total ? b : a));
  const maximo = mejor.total || 1;
  const diasPeriodo = diasEntre(ui.desde, ui.hasta);
  const ordenadas = ui.orden === 'monto' ? [...filas].sort((a, b) => b.total - a.total) : [...filas].sort((a, b) => a.f - b.f);

  return `<div class="cards kx-stats">
      <button class="card stat kx-stat big ${ui.orden === 'fecha' ? 'on' : ''}" data-orden="fecha" type="button"><div class="icon-wrap">${icon('file')}</div><strong>${money(total)}</strong><span>Total vendido en el período</span><small>Promedio ${money(total / filas.length)} por día con ventas</small></button>
      <button class="card stat kx-stat" data-orden="fecha" type="button"><div class="icon-wrap">${icon('clock')}</div><strong>${number(filas.length)}</strong><span>Días con ventas</span><small>de ${number(diasPeriodo)} día${diasPeriodo === 1 ? '' : 's'} del período</small></button>
      <button class="card stat kx-stat ${ui.orden === 'monto' ? 'on' : ''}" data-orden="monto" type="button"><div class="icon-wrap">${icon('up')}</div><strong>${money(mejor.total)}</strong><span>Mejor día</span><small>${diaSemana(mejor.f)} · ${fechaCorta(mejor.f)}</small></button>
    </div>
    <div class="filters">
      <button class="filter ${ui.orden === 'fecha' ? 'active' : ''}" data-orden="fecha" type="button">Por fecha · ${number(filas.length)}</button>
      <button class="filter ${ui.orden === 'monto' ? 'active' : ''}" data-orden="monto" type="button">Mayor venta primero</button>
    </div>
    <div class="kx-sec">Ventas por día <b>${number(filas.length)}</b></div>
    <div class="kx-barras">${ordenadas.map(v => `<div class="kx-bar ${v === mejor ? 'top' : ''}">
      <div class="dia">${diaSemana(v.f)}<small>${fechaCorta(v.f)}</small></div>
      <div class="pista" role="img" aria-label="${Math.round(v.total / maximo * 100)}% del mejor día"><div class="relleno" style="width:${(v.total / maximo * 100).toFixed(1)}%"></div></div>
      <div class="monto">${money(v.total)}${v === mejor ? '<span class="pill good">Mejor</span>' : ''}</div></div>`).join('')}</div>`;
}

// ---------- Eventos ----------
function enlazar(view) {
  const recargar = () => { pintar(view); cargar(view); };

  $$('[data-seccion]', view).forEach(b => b.onclick = () => {
    if (ui.seccion === b.dataset.seccion) return;
    ui.seccion = b.dataset.seccion; ui.tipo = 'Todos'; ui.errorRango = ''; datos.error = '';
    recargar();
  });

  $$('[data-periodo]', view).forEach(b => b.onclick = () => {
    ui.periodo = b.dataset.periodo; ui.desde = PERIODOS[ui.periodo].desde(); ui.hasta = iso(hoy());
    delete datos.movimientos; delete datos.ventas; datos.error = '';
    recargar();
  });

  const form = $('#kx-fechas', view);
  if (form) {
    form.onsubmit = e => {
      e.preventDefault();
      ui.desde = $('#kx-desde', view).value; ui.hasta = $('#kx-hasta', view).value; ui.periodo = null;
      delete datos.movimientos; delete datos.ventas; datos.error = '';
      if (!rangoValido()) { pintar(view); $('#kx-desde', view)?.focus(); return; }
      recargar();
    };
    $$('input[type=date]', form).forEach(i => i.oninput = () => { $('#kx-rango', view).style.display = 'none'; });
  }

  $$('[data-tipo]', view).forEach(b => b.onclick = () => { ui.tipo = b.dataset.tipo; pintar(view); });
  $$('[data-orden]', view).forEach(b => b.onclick = () => { ui.orden = b.dataset.orden; pintar(view); });

  const irKardex = id => { ui.seccion = 'kardex'; ui.idProducto = id; ui.tipo = 'Todos'; datos.error = ''; recargar(); window.scrollTo({ top: 0 }); };
  $$('[data-kardex]', view).forEach(b => b.onclick = () => irKardex(Number(b.dataset.kardex)));
  $$('[data-ir-kardex]', view).forEach(b => b.onclick = () => irKardex(null));

  const select = $('#kx-producto', view);
  if (select) select.onchange = () => { ui.idProducto = Number(select.value) || null; ui.tipo = 'Todos'; recargar(); };

  const reintentar = $('#kx-reintentar', view);
  if (reintentar) reintentar.onclick = () => { datos = {}; recargar(); };
}
