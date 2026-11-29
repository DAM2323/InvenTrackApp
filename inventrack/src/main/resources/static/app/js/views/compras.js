// HU02 · Reponer mercadería con órdenes de compra
// Flujo: registrar la orden (queda Pendiente y NO mueve stock) -> recibir (sube el stock de la sucursal y deja la Entrada en el kárdex).
import { api } from '../api.js';
import { state, sucursalNombre } from '../state.js';
import { $, $$, escape, number, money, icon, empty, head, toast, openModal } from '../ui.js';

// Estados reales de una orden en el backend (CHECK de Ordenes_compra): Pendiente y Recibida.
// «Anulada» NO existe en el backend: es una marca solo de esta pantalla (ver más abajo).
const ESTADOS = [['Todas', 'Todas'], ['Pendiente', 'Pendientes'], ['Recibida', 'Recibidas'], ['Anulada', 'Anuladas']];
const PILL = { Pendiente: 'pill warn', Recibida: 'pill good', Anulada: 'pill cp-no' };
let filtro = 'Todas';

const fecha = valor => valor ? new Date(valor).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/\./g, '') : '';
const plural = (n, uno, varios) => `${number(n)} ${n === 1 ? uno : varios}`;

// El listado de órdenes no trae su detalle (qué productos y cuántas unidades se pidieron). Se obtiene así:
//  - Órdenes Recibidas: del kárdex (GET /movimiento/listar), porque cada ingreso por compra apunta a su orden.
//  - Órdenes Pendientes: aún no hay movimientos; solo se conoce si la orden se creó desde esta pantalla,
//    donde se recuerda en este navegador. Si no, se avisa que el detalle no está disponible.
const CLAVE_DETALLE = 'inventrack-compras-detalle';
const leerDetalles = () => { try { return JSON.parse(localStorage.getItem(CLAVE_DETALLE)) || {}; } catch { return {}; } };
const guardarDetalle = (idCompra, lineas) => {
  try { localStorage.setItem(CLAVE_DETALLE, JSON.stringify({ ...leerDetalles(), [idCompra]: lineas })); } catch { /* sin storage */ }
};
const totalUnidades = lineas => lineas.reduce((n, l) => n + (Number(l.cantidad) || 0), 0);

// Productos y cantidades de las órdenes Recibidas, tomados de las Entradas del kárdex (agrupadas por orden).
async function detallesRecibidas(ordenes) {
  const dias = ordenes.filter(o => o.estado === 'Recibida' && /^\d{4}-\d{2}-\d{2}/.test(String(o.fechaCompra))).map(o => String(o.fechaCompra).slice(0, 10)).sort();
  if (!dias.length) return {};
  const manana = new Date(); manana.setDate(manana.getDate() + 1);
  try {
    const movimientos = await api('/movimiento/listar', { params: { idSucursal: state.sucursalId, desde: dias[0], hasta: manana.toLocaleDateString('en-CA') } });
    const porOrden = {};
    movimientos.forEach(m => {
      const id = m.detalleCompra?.ordenCompra?.id;
      if (id != null && m.producto) (porOrden[id] ||= []).push({ nombre: m.producto.nombre, cantidad: m.cantidad });
    });
    return porOrden;
  } catch { return {}; } // si falla, la pantalla sigue funcionando sin ese detalle
}

// El backend no tiene endpoint ni estado para anular una orden. Para que el encargado pueda apartar una orden
// registrada por error, la marcamos como «Anulada» solo en este navegador (no cambia nada en el sistema ni en el stock).
const CLAVE_ANULADAS = 'inventrack-compras-anuladas';
const leerAnuladas = () => { try { return JSON.parse(localStorage.getItem(CLAVE_ANULADAS)) || []; } catch { return []; } };
const guardarAnuladas = ids => { try { localStorage.setItem(CLAVE_ANULADAS, JSON.stringify(ids)); } catch { /* sin storage */ } };

// Estilos propios de esta pantalla (se inyectan una sola vez; usan las variables de app.css).
function estilos() {
  if (document.getElementById('cp-css')) return;
  const css = document.createElement('style');
  css.id = 'cp-css';
  css.textContent = `
  .cp-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:22px}
  .cp-kpi{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 18px;display:flex;align-items:center;gap:14px;text-align:left;font:inherit;color:inherit;cursor:pointer;transition:border-color .15s,transform .15s}
  .cp-kpi:hover{border-color:#d9bd6b;transform:translateY(-1px)}
  .cp-kpi .ic{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;background:#f3edd8;color:var(--blue);flex:none}
  .cp-kpi.warn .ic{background:#fff0d7;color:#b07519}.cp-kpi.ok .ic{background:#e3f7f0;color:#148367}
  .cp-kpi strong{display:block;font-size:26px;line-height:1.1;letter-spacing:-.03em;overflow-wrap:anywhere}
  .cp-kpi span{font-size:12px;color:var(--muted)}
  .cp-sec{display:flex;align-items:center;gap:10px;margin:26px 0 12px;font-size:12px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
  .cp-sec b{background:#f3e7bf;color:#805214;border-radius:20px;padding:2px 9px;font-size:11px;letter-spacing:0}
  .cp-card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:18px 20px;margin-bottom:14px;display:grid;gap:16px}
  .cp-card.accion{border-color:#d9bd6b;box-shadow:0 0 0 4px #f6edcc}
  .cp-top{display:flex;justify-content:space-between;align-items:center;gap:10px}
  .cp-prov{display:flex;align-items:center;gap:12px;min-width:0}
  .cp-prov i{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:#fff0d7;color:#b07519;flex:none}
  .cp-card:not(.accion) .cp-prov i{background:#e3f7f0;color:#148367}
  .cp-prov b{display:block;font-size:15px;overflow-wrap:anywhere}
  .cp-prov small{display:block;font-size:12px;color:var(--muted)}
  .cp-steps{list-style:none;margin:0;padding:0;display:flex}
  .cp-steps li{flex:1;position:relative;padding-top:20px;font-size:12px;font-weight:650;color:#a7a99a}
  .cp-steps li:before{content:"";position:absolute;top:5px;left:0;width:11px;height:11px;border-radius:50%;background:#e5e3d8}
  .cp-steps li:after{content:"";position:absolute;top:10px;left:15px;right:6px;height:2px;background:#e5e3d8}
  .cp-steps li:last-child:after{display:none}
  .cp-steps li small{display:block;font-weight:500;font-size:11px;color:#a7a99a}
  .cp-steps li.ok{color:var(--text)}.cp-steps li.ok small{color:var(--muted)}
  .cp-steps li.ok:before{background:var(--blue)}.cp-steps li.ok:after{background:var(--blue)}
  .cp-foot{display:flex;align-items:center;gap:16px;border-top:1px solid var(--line);padding-top:14px}
  .cp-meta{flex:1;min-width:0;font-size:12px;color:var(--muted);display:grid;gap:2px}
  .cp-meta em{color:var(--text);font-style:normal;font-size:13px;overflow-wrap:anywhere}
  .cp-total{text-align:right}
  .cp-total small{display:block;font-size:11px;color:var(--muted)}
  .cp-total strong{font-size:22px;letter-spacing:-.03em;white-space:nowrap}
  .cp-confirm{display:grid;gap:14px}
  .cp-confirm p{font-size:14px;color:var(--muted);line-height:1.5}
  .cp-confirm .btns{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .cp-row{grid-template-columns:minmax(0,1fr) 250px 44px}
  .cp-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .cp-row .cp-fields .quantity-field{display:grid}
  .cp-row .cp-fields .quantity-field input{width:100%;flex:none}
  .cp-row .cp-fields .quantity-field input[readonly]{background:#f4f2e9;color:var(--muted);cursor:not-allowed;border-style:dashed}
  .cp-help{font-size:12px;color:var(--muted);margin:0 0 8px}
  .pill.cp-no{color:#b9414a;background:#fdecec}
  .cp-card.anulada{background:#fcfbf8}
  .cp-card.anulada .cp-prov i{background:#fdecec;color:#b9414a}
  .cp-steps li.no{color:#b9414a}.cp-steps li.no small{color:#b9414a}
  .cp-steps li.no:before{background:#d9777f}.cp-steps li.no:after{background:#d9777f}
  .cp-items{border:1px solid var(--line);border-radius:14px;background:#faf8f1;padding:2px 14px}
  .cp-items-t{display:flex;justify-content:space-between;gap:10px;padding:11px 0 6px;font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}
  .cp-item{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:9px 0;border-top:1px solid var(--line);font-size:13px}
  .cp-item span{min-width:0;overflow-wrap:anywhere}
  .cp-item b{white-space:nowrap;font-size:14px}
  .cp-sin{margin:0;font-size:12px;color:var(--muted);padding:2px 2px 0}
  .cp-actions{display:flex;gap:10px;align-items:center}
  .cp-aviso{display:flex;gap:10px;align-items:flex-start;background:#fff6e4;border:1px solid #f2e4c5;color:#916722;border-radius:14px;padding:12px 14px;font-size:13px;line-height:1.5}
  .btn.cp-anular{background:#fff0f0;color:#b9414a;box-shadow:none;border:1px solid #f3d3d5}
  @media(max-width:640px){
    .cp-kpis{gap:8px}
    .cp-kpi{padding:12px;flex-direction:column;align-items:flex-start;gap:8px}
    .cp-kpi .ic{width:34px;height:34px;border-radius:11px}
    .cp-kpi strong{font-size:22px}.cp-kpi span{font-size:11px;line-height:1.3;display:block}
    .cp-kpi.dinero strong{font-size:16px;padding-top:4px}
    .cp-foot{flex-direction:column;align-items:stretch}
    .cp-total{text-align:left;display:flex;justify-content:space-between;align-items:baseline}
    .cp-actions{flex-direction:column-reverse;align-items:stretch}.cp-actions .btn,.cp-foot .btn{width:100%}
    .cp-row{grid-template-columns:minmax(0,1fr) 44px}
  }`;
  document.head.appendChild(css);
}

// Vuelve a dibujar la pantalla desde un evento (chips, botones) mostrando el error del backend en un toast.
async function refrescar(view) {
  try { await render(view); } catch (error) { toast(error.message); }
}

export async function render(view) {
  estilos();
  // Se piden todas las órdenes de la sucursal (para los contadores) y, si hay un chip activo, se vuelve a pedir con &estado=.
  const anuladas = leerAnuladas();
  let porOrden = {}; // detalle de las órdenes Recibidas (se pide más abajo)
  // Estado que ve el usuario: una Pendiente marcada como anulada en esta pantalla se muestra «Anulada».
  const guardados = leerDetalles();
  const conEstado = o => ({
    ...o,
    ui: o.estado === 'Pendiente' && anuladas.includes(o.id) ? 'Anulada' : o.estado,
    detalle: (o.estado === 'Recibida' && porOrden[o.id]) || guardados[o.id] || null
  });
  const estadoApi = filtro === 'Anulada' ? 'Pendiente' : filtro; // las anuladas siguen Pendientes en el backend
  const [listaTodas, listaFiltro] = await Promise.all([
    api('/orden-compra/listar', { params: { idSucursal: state.sucursalId } }),
    filtro === 'Todas' ? null : api('/orden-compra/listar', { params: { idSucursal: state.sucursalId, estado: estadoApi } })
  ]);
  porOrden = await detallesRecibidas(listaTodas);
  const todas = listaTodas.map(conEstado);
  const pendientes = todas.filter(o => o.ui === 'Pendiente');
  const montoPendiente = pendientes.reduce((suma, o) => suma + Number(o.total || 0), 0);
  const cuenta = e => e === 'Todas' ? todas.length : todas.filter(o => o.ui === e).length;

  const visibles = (listaFiltro ? listaFiltro.map(conEstado).filter(o => o.ui === filtro) : todas).sort((a, b) => b.id - a.id);
  const urgentes = visibles.filter(o => o.ui === 'Pendiente');
  const resto = visibles.filter(o => o.ui !== 'Pendiente');

  view.innerHTML =
    head('Compras', `${escape(sucursalNombre())} · Reponer mercadería con órdenes de compra.`,
      `<button class="btn" id="nueva-orden">${icon('plus')} Nueva orden</button>`) +
    `<div class="cp-kpis">
      <button class="cp-kpi warn" data-kpi="Pendiente" type="button"><div class="ic">${icon('clock')}</div><div><strong>${pendientes.length}</strong><span>Órdenes por recibir</span></div></button>
      <button class="cp-kpi ok" data-kpi="Recibida" type="button"><div class="ic">${icon('check')}</div><div><strong>${cuenta('Recibida')}</strong><span>Órdenes recibidas</span></div></button>
      <button class="cp-kpi dinero" data-kpi="Pendiente" type="button"><div class="ic">${icon('file')}</div><div><strong>${money(montoPendiente)}</strong><span>Monto pendiente</span></div></button>
    </div>` +
    `<div class="filters">${ESTADOS.map(([valor, texto]) => `<button class="filter ${valor === filtro ? 'active' : ''}" data-estado="${valor}" type="button">${texto} · ${cuenta(valor)}</button>`).join('')}</div>` +
    (urgentes.length ? `<div class="cp-sec">Requieren tu acción <b>${urgentes.length}</b></div>${urgentes.map(o => tarjeta(o, true)).join('')}` : '') +
    (resto.length ? `<div class="cp-sec">${urgentes.length ? 'Otras órdenes' : 'Historial'} <b>${resto.length}</b></div>${resto.map(o => tarjeta(o, false)).join('')}` : '') +
    (!visibles.length ? empty('Sin órdenes de compra',
      filtro === 'Todas' ? 'Esta sucursal aún no tiene órdenes. Crea la primera con «Nueva orden».' : `No hay órdenes ${{ Pendiente: 'pendientes', Recibida: 'recibidas', Anulada: 'anuladas' }[filtro]} en esta sucursal.`, 'file') : '');

  $('#nueva-orden').onclick = () => modalNueva(view);
  $$('[data-estado]', view).forEach(b => b.onclick = () => { filtro = b.dataset.estado; refrescar(view); });
  $$('[data-kpi]', view).forEach(b => b.onclick = () => { filtro = b.dataset.kpi; refrescar(view); });
  $$('[data-recibir]', view).forEach(b => b.onclick = () => confirmarRecibo(view, todas.find(o => o.id === Number(b.dataset.recibir))));
  $$('[data-anular]', view).forEach(b => b.onclick = () => confirmarAnulacion(view, todas.find(o => o.id === Number(b.dataset.anular))));
  $$('[data-deshacer]', view).forEach(b => b.onclick = () => {
    guardarAnuladas(leerAnuladas().filter(id => id !== Number(b.dataset.deshacer)));
    toast('Listo: la orden vuelve a estar pendiente de recibir.');
    refrescar(view);
  });
}

// Lista de lo que se pidió: producto y cantidad (el precio ya se ve en el total de la orden).
function bloqueProductos(lineas) {
  if (!lineas?.length) return '<p class="cp-sin">El detalle de productos de esta orden no está disponible.</p>';
  return `<div class="cp-items"><div class="cp-items-t"><span>Productos pedidos</span><span>${plural(totalUnidades(lineas), 'unidad', 'unidades')}</span></div>${lineas.map(l => `<div class="cp-item"><span>${escape(l.nombre)}</span><b>× ${number(l.cantidad)}</b></div>`).join('')}</div>`;
}

function tarjeta(o, urgente) {
  const pendiente = o.ui === 'Pendiente';
  const recibida = o.ui === 'Recibida';
  const anulada = o.ui === 'Anulada';
  const paso = (clase, nombre, detalle) => `<li class="${clase}">${nombre}<small>${detalle}</small></li>`;
  const segundo = recibida ? paso('ok', 'Recibida', 'Stock actualizado') : anulada ? paso('no', 'Anulada', 'No se recibió') : paso('', 'Recibida', 'Esperando la mercadería');
  const acciones = pendiente
    ? `<div class="cp-actions"><button class="btn cp-anular" data-anular="${o.id}" type="button">${icon('x')} Anular</button><button class="btn" data-recibir="${o.id}" type="button">${icon('check')} Recibir mercadería</button></div>`
    : anulada ? `<div class="cp-actions"><button class="btn secondary" data-deshacer="${o.id}" type="button">Volver a pendiente</button></div>` : '';
  return `<article class="cp-card ${urgente ? 'accion' : ''} ${anulada ? 'anulada' : ''}">
    <div class="cp-top">
      <div class="cp-prov"><i>${icon('box')}</i><div><b>${escape(o.proveedor?.nombre)}</b><small>Orden #${o.id} · ${fecha(o.fechaCompra)}</small></div></div>
      <span class="${PILL[o.ui] || 'pill'}">${escape(o.ui)}</span>
    </div>
    <ol class="cp-steps">${paso('ok', 'Registrada', fecha(o.fechaCompra))}${segundo}</ol>
    ${bloqueProductos(o.detalle)}
    <div class="cp-foot">
      <div class="cp-meta"><span>Registrada por ${escape(o.usuario?.nombre)}</span>${o.observacion ? `<em>“${escape(o.observacion)}”</em>` : ''}</div>
      <div class="cp-total"><small>Total</small><strong>${money(o.total)}</strong></div>
      ${acciones}
    </div>
  </article>`;
}

function confirmarAnulacion(view, o) {
  if (!o) return;
  openModal('Anular orden', `Orden #${o.id} · ${o.proveedor?.nombre} · ${money(o.total)}`,
    `<div class="cp-confirm"><p>Usa esta opción si la orden se registró por error (por ejemplo, te equivocaste de proveedor o de producto). No se sumará nada al stock.</p>
     <div class="cp-aviso">${icon('shield')}<span><b>Importante:</b> el sistema todavía no guarda anulaciones. Esta marca solo se ve en este navegador; en el sistema la orden seguirá como Pendiente. Puedes deshacerla con «Volver a pendiente».</span></div></div>`,
    `<div class="cp-confirm"><div class="btns"><button class="btn secondary" id="cancelar" type="button">Cancelar</button><button class="btn cp-anular" id="confirmar" type="button">${icon('x')} Sí, anular</button></div></div>`);
  $('#cancelar').onclick = () => $('#modal').close();
  $('#confirmar').onclick = async () => {
    guardarAnuladas([...new Set([...leerAnuladas(), o.id])]);
    $('#modal').close();
    toast(`Orden #${o.id} marcada como anulada en esta pantalla. El stock no cambió.`);
    await refrescar(view);
  };
}

function confirmarRecibo(view, o) {
  if (!o) return;
  const unidades = o.detalle?.length ? totalUnidades(o.detalle) : 0;
  const destino = `<b>${escape(sucursalNombre())}</b>`;
  const efecto = unidades
    ? `Se sumarán <b>${plural(unidades, 'unidad', 'unidades')}</b> al stock de ${destino} y se registrará una Entrada en el kárdex por cada producto.`
    : `Se sumarán al stock de ${destino} las unidades de todos los productos de esta orden y se registrará una Entrada en el kárdex por cada uno.`;
  openModal('Recibir mercadería', `Orden #${o.id} · ${o.proveedor?.nombre} · ${money(o.total)}`,
    `<div class="cp-confirm"><p>${efecto}</p>${o.detalle?.length ? bloqueProductos(o.detalle) : ''}<p>Confirma solo cuando la mercadería ya llegó: una orden recibida no se puede recibir otra vez.</p><div id="error" class="form-error" role="alert"></div></div>`,
    `<div class="cp-confirm"><div class="btns"><button class="btn secondary" id="cancelar" type="button">Cancelar</button><button class="btn" id="confirmar" type="button">${icon('check')} Sí, recibir</button></div></div>`);
  $('#cancelar').onclick = () => $('#modal').close();
  $('#confirmar').onclick = async () => {
    const boton = $('#confirmar');
    boton.disabled = true;
    try {
      const r = await api('/orden-compra/recibir', { method: 'PUT', params: { idCompra: o.id } });
      $('#modal').close();
      toast(`${r?.mensaje || 'Mercadería recibida.'} El stock de la sucursal ya subió.`);
      await refrescar(view);
    } catch (error) {
      $('#error').textContent = error.message; $('#error').style.display = 'block';
      if (/recibida/i.test(error.message)) { // 409: otra persona ya la recibió; no tiene sentido reintentar
        $('#cancelar').textContent = 'Cerrar';
        await refrescar(view);
      } else boton.disabled = false;
    }
  };
}

async function modalNueva(view) {
  let proveedores;
  try { proveedores = (await api('/proveedor/listar')).filter(p => p.activo !== false); } catch (error) { return toast(error.message); }
  if (!proveedores.length) return toast('No hay proveedores activos para crear una orden.');

  let catalogo = null;   // GET /producto-proveedor/listar: se pide al elegir el primer proveedor
  let ofertas = [];      // productos del proveedor elegido
  const carrito = new Map(); // idProducto -> { producto, codigo, cantidad, precio }

  openModal('Nueva orden de compra', `La mercadería llegará a ${sucursalNombre()}. El stock no cambia hasta que la recibas.`,
    `<div class="field"><label for="proveedor">Proveedor</label>
       <select id="proveedor"><option value="" selected disabled>Selecciona un proveedor</option>${proveedores.map(p => `<option value="${p.id}">${escape(p.nombre)}</option>`).join('')}</select>
       <small>Al cambiar de proveedor se vacía el detalle de la orden.</small></div>
     <div id="oferta">${empty('Elige un proveedor', 'Verás aquí los productos que vende y su precio de compra.')}</div>
     <div id="carrito"></div>
     <div class="field spaced"><label for="nota">Observación opcional</label><textarea id="nota" rows="2" maxlength="300" placeholder="Ej.: reposición de electrónica"></textarea></div>
     <div id="error" class="form-error" role="alert"></div>`,
    `<button class="btn full" id="guardar" type="button" disabled>${icon('check')} Registrar orden</button>`);

  const mostrarError = mensaje => { $('#error').textContent = mensaje; $('#error').style.display = 'block'; };
  const ocultarError = () => { $('#error').style.display = 'none'; };
  const subtotal = f => (Number(f.cantidad) || 0) * (Number(f.precio) || 0);

  // Actualiza subtotales, resumen y botón sin volver a dibujar las filas (así no se pierde el foco al escribir).
  const pintarTotales = () => {
    const filas = [...carrito.values()];
    const unidades = filas.reduce((n, f) => n + (Number(f.cantidad) || 0), 0);
    const total = filas.reduce((n, f) => n + subtotal(f), 0);
    const resumen = $('#cp-unidades');
    if (resumen) { resumen.textContent = `${plural(filas.length, 'producto', 'productos')} · ${plural(unidades, 'unidad', 'unidades')}`; $('#cp-total').textContent = money(total); }
    filas.forEach(f => { const el = $(`[data-sub="${f.producto.id}"]`); if (el) el.textContent = money(subtotal(f)); });
    $('#guardar').innerHTML = `${icon('check')} Registrar orden · ${money(total)}`;
    $('#guardar').disabled = !filas.length;
  };

  const dibujarCarrito = () => {
    const filas = [...carrito.values()];
    $('#carrito').innerHTML = filas.length
      ? `<div class="cp-sec">Detalle de la orden</div>` + filas.map(f => `<div class="cart-row cp-row">
          <div class="cart-product"><b>${escape(f.producto.nombre)}</b><small>${escape(f.codigo || f.producto.codigo)} · Subtotal <span data-sub="${f.producto.id}"></span></small></div>
          <div class="cp-fields">
            <label class="quantity-field" for="cant-${f.producto.id}"><span>Unidades</span><input id="cant-${f.producto.id}" data-cant="${f.producto.id}" type="number" inputmode="numeric" min="1" step="1" value="${f.cantidad}"></label>
            <label class="quantity-field" for="prec-${f.producto.id}"><span>Precio de catálogo (S/)</span><input id="prec-${f.producto.id}" type="number" value="${f.precio}" readonly tabindex="-1" aria-readonly="true" title="Este precio viene del catálogo del proveedor y no se puede cambiar"></label>
          </div>
          <button class="icon-button" data-quitar="${f.producto.id}" type="button" aria-label="Quitar producto">${icon('x')}</button></div>`).join('')
        + `<div class="cart-summary"><span id="cp-unidades"></span><b id="cp-total"></b></div>`
      : '';
    $$('[data-cant]').forEach(i => i.oninput = () => { carrito.get(Number(i.dataset.cant)).cantidad = i.value; ocultarError(); pintarTotales(); });
    $$('[data-quitar]').forEach(b => b.onclick = () => { carrito.delete(Number(b.dataset.quitar)); dibujarCarrito(); });
    pintarTotales();
  };

  const dibujarOferta = () => {
    $('#oferta').innerHTML = ofertas.length
      ? `<p class="cp-help">Productos de este proveedor con su precio de catálogo (no editable). Toca uno para agregarlo.</p>
         <div class="pick-results" style="max-height:none">${ofertas.map(pp => `<button class="pick-row" data-pick="${pp.id}" type="button"><div><b>${escape(pp.producto.nombre)}</b><small>${escape(pp.codigoProveedor || pp.producto.codigo)} · ${money(pp.precioCompra)} c/u</small></div><span class="plus">+</span></button>`).join('')}</div>`
      : empty('Sin productos', 'Este proveedor no tiene productos activos en su catálogo.');
    $$('[data-pick]').forEach(b => b.onclick = () => {
      const pp = ofertas.find(x => x.id === Number(b.dataset.pick));
      const previo = carrito.get(pp.producto.id);
      if (previo) previo.cantidad = (Number(previo.cantidad) || 0) + 1;
      else carrito.set(pp.producto.id, { producto: pp.producto, codigo: pp.codigoProveedor, cantidad: 1, precio: pp.precioCompra });
      ocultarError(); dibujarCarrito();
    });
  };

  $('#proveedor').onchange = async e => {
    const elegido = Number(e.target.value);
    carrito.clear(); dibujarCarrito(); ocultarError();
    $('#oferta').innerHTML = '<div class="skeleton"></div>';
    try {
      if (!catalogo) catalogo = await api('/producto-proveedor/listar');
      if (Number($('#proveedor').value) !== elegido) return; // eligió otro proveedor mientras cargaba
      ofertas = catalogo.filter(pp => pp.proveedor?.id === elegido && pp.activo !== false && pp.producto?.activo !== false);
      dibujarOferta();
    } catch (error) {
      $('#oferta').innerHTML = '';
      mostrarError(error.message);
    }
  };

  $('#guardar').onclick = async () => {
    const boton = $('#guardar');
    try {
      const idProveedor = Number($('#proveedor').value);
      const filas = [...carrito.values()];
      if (!idProveedor) throw new Error('Elige un proveedor.');
      if (!filas.length) throw new Error('Agrega al menos un producto a la orden.');
      if (filas.some(f => !Number.isInteger(Number(f.cantidad)) || Number(f.cantidad) < 1)) throw new Error('Ingresa cantidades enteras mayores a 0.');
      const sinPrecio = filas.find(f => !(Number(f.precio) > 0));
      if (sinPrecio) throw new Error(`«${sinPrecio.producto.nombre}» no tiene un precio de compra válido en el catálogo del proveedor.`);
      boton.disabled = true;
      const r = await api('/orden-compra/registrar', {
        method: 'POST',
        body: {
          idProveedor,
          idSucursal: state.sucursalId,
          idUsuario: state.user.idUsuario,
          observacion: $('#nota').value.trim() || null,
          detalle: filas.map(f => ({ idProducto: f.producto.id, cantidad: Number(f.cantidad), precioUnitario: Number(f.precio) }))
        }
      });
      if (r?.idCompra) guardarDetalle(r.idCompra, filas.map(f => ({ nombre: f.producto.nombre, cantidad: Number(f.cantidad) })));
      $('#modal').close();
      filtro = 'Todas';
      toast(`Orden #${r?.idCompra ?? ''} registrada como Pendiente. Recíbela cuando llegue la mercadería.`);
      await refrescar(view);
    } catch (error) {
      mostrarError(error.message);
      boton.disabled = false;
    }
  };
}