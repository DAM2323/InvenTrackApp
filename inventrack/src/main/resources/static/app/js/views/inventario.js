// HU04 · Inventario por sucursal y alertas de stock bajo
import { api } from '../api.js';
import { state, sucursalNombre } from '../state.js';
import { $, $$, escape, number, icon, empty, head, toast, openModal } from '../ui.js';

let revision = 0;
const stock = i => Number(i.cantidadDisponible ?? 0);
const minimo = i => Number(i.producto?.stockMinimo ?? 0);
const bajo = i => stock(i) <= minimo(i);
const normalizar = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function estilos() {
  if ($('#in-css')) return;
  const css = document.createElement('style');
  css.id = 'in-css';
  css.textContent = `
  .in-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:20px}
  .in-kpi{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;display:flex;align-items:center;gap:12px;text-align:left;font:inherit;color:inherit;cursor:pointer;min-width:0}
  .in-kpi:hover,.in-kpi[aria-pressed=true]{border-color:#b99943}.in-kpi .icon-wrap{flex:none}
  .in-kpi strong{display:block;font-size:26px;line-height:1.15}.in-kpi small,.in-muted{color:var(--muted);font-size:12px}
  .in-alerts{border:1px solid #d9bd6b;border-radius:18px;padding:16px;margin-bottom:22px;background:var(--card)}
  .in-heading{display:flex;align-items:center;gap:8px;margin:0 0 12px;color:#a66d19;font-size:16px}
  .in-alert{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
  .in-alert b,.in-title{overflow-wrap:anywhere}.in-alert small{display:block;color:var(--muted);margin-top:3px}
  .in-search{margin-bottom:12px}.in-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:14px}
  .in-product{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;display:grid;gap:12px;min-width:0;cursor:pointer}
  .in-product:hover{border-color:#b99943}.in-top,.in-foot,.in-level{display:flex;align-items:center;justify-content:space-between;gap:10px}
  .in-top>div,.in-foot>div{min-width:0;overflow-wrap:anywhere}.in-title{font-size:16px;margin:0 0 4px}.in-qty{font-size:25px;font-weight:700;white-space:nowrap}
  .in-bar{height:8px;background:var(--line);border-radius:10px;overflow:hidden}.in-bar span{display:block;height:100%;border-radius:10px;background:var(--in-color)}
  .in-foot{border-top:1px solid var(--line);padding-top:12px}.in-foot .btn{flex:none}.in-more{margin:18px auto;display:block}.in-counter{text-align:right;color:var(--muted);font-size:12px;margin:4px 0 12px}
  .in-modal-info{display:grid;gap:8px;padding:12px;border:1px solid var(--line);border-radius:12px;margin-bottom:16px}.in-modal-info p{margin:0}
  @media(max-width:640px){.in-kpis,.in-list{grid-template-columns:1fr;gap:10px}.in-kpi{padding:12px}.in-kpi strong{font-size:22px}.in-alert,.in-foot{align-items:stretch;flex-direction:column}.in-alert .btn,.in-foot .btn,.in-more{width:100%}.in-product{padding:14px}.in-top{align-items:flex-start}.in-alerts{padding:12px}}
  `;
  document.head.appendChild(css);
}

function tarjeta(i) {
  const p = i.producto;
  const cantidad = stock(i), min = minimo(i);
  const color = cantidad < min ? '#c64a47' : cantidad <= min * 1.5 ? '#b7791f' : '#21866b';
  const nivel = Math.min(100, Math.max(0, cantidad / Math.max(1, min * 2) * 100));
  return `<article class="card product in-product" data-in-product="${Number(p.id)}">
    <div class="in-top"><div><h3 class="in-title">${escape(p.nombre)}</h3><span class="in-muted">${escape(p.codigo)}</span></div><span class="pill ${bajo(i) ? 'warn' : 'good'}">${bajo(i) ? 'Bajo stock' : 'Disponible'}</span></div>
    <div class="in-level"><span><strong class="in-qty">${number(cantidad)}</strong> <small class="in-muted">unidades</small></span><span class="in-muted">Mínimo: ${number(min)}</span></div>
    <div class="in-bar" role="meter" aria-label="Nivel de stock" aria-valuemin="0" aria-valuemax="${Math.max(1,min*2,cantidad)}" aria-valuenow="${Math.max(0,cantidad)}"><span style="width:${nivel}%;--in-color:${color}"></span></div>
    <div class="in-foot"><div><small class="in-muted">Ubicación</small><div>${escape(i.ubicacion || 'Sin ubicación')}</div></div><button type="button" class="btn secondary" data-in-detail="${Number(p.id)}">${icon('edit')} Ver / editar</button></div>
  </article>`;
}

export async function render(view) {
  estilos();
  const actual = ++revision, sucursal = state.sucursalId;
  const vigente = () => actual === revision && sucursal === state.sucursalId && view.contains($('#in-root', view));
  view.innerHTML = head('Inventario y alertas', `${escape(sucursalNombre())} · Control de existencias`) + '<div id="in-root"><div class="skeleton">Cargando inventario…</div></div>';
  let filas, alertas;
  try {
    [filas, alertas] = await Promise.all([
      api('/inventario/listar', { params: { idSucursal: sucursal } }),
      api('/reporte/stock-bajo', { params: { idSucursal: sucursal } })
    ]);
  } catch (error) {
    if (vigente()) { $('#in-root', view).innerHTML = empty('No se pudo cargar el inventario', error.message) + '<button class="btn secondary" id="in-retry">Reintentar</button>'; $('#in-retry',view).onclick = () => render(view); toast(error.message); }
    return;
  }
  if (!vigente()) return;
  const root = $('#in-root',view);
  const bajos = filas.filter(bajo).length;
  let filtro = 'todos', consulta = '', limite = 40;
  const kpi = (key, label, valor, ic) => `<button class="in-kpi" type="button" data-in-filter="${key}" aria-pressed="false"><div class="icon-wrap">${icon(ic)}</div><div><strong>${number(valor)}</strong><small>${label}</small></div></button>`;
  root.innerHTML = `<div class="in-kpis">${kpi('todos','Productos',filas.length,'box')}${kpi('unidades','Unidades totales',filas.reduce((n,i)=>n+stock(i),0),'list')}${kpi('bajo','Por reponer',alertas.length,'bell')}</div>
    <section class="in-alerts"><h2 class="in-heading">${icon('bell')} Por reponer · ${number(alertas.length)}</h2>${alertas.length ? alertas.map(a => `<div class="in-alert"><div><b>${escape(a.producto)}</b><small>${number(a.disponible)} disponibles · mínimo ${number(a.minimo)} · ${Math.max(0,Number(a.minimo)-Number(a.disponible)) ? `Faltan ${number(Math.max(0,Number(a.minimo)-Number(a.disponible)))} unidades` : 'En el mínimo'}</small></div><button type="button" class="btn secondary" data-in-detail="${Number(a.idProducto)}">Ver producto</button></div>`).join('') : empty('Stock al día','No hay productos pendientes de reposición.','check')}</section>
    <label class="searchbar in-search">${icon('search')}<input id="in-search" type="search" placeholder="Buscar por nombre o código" aria-label="Buscar por nombre o código"></label>
    <div class="filters" id="in-filters"><button type="button" class="filter active" data-in-filter="todos">Todos · ${number(filas.length)}</button><button type="button" class="filter" data-in-filter="bajo">Bajo stock · ${number(bajos)}</button></div><div id="in-results" aria-live="polite"></div>`;
  function dibujar() {
    const lista = filas.filter(i => (filtro !== 'bajo' || bajo(i)) && normalizar(`${i.producto.nombre} ${i.producto.codigo}`).includes(consulta));
    if (filtro === 'unidades') lista.sort((a,b)=>stock(b)-stock(a));
    $$('[data-in-filter]',root).forEach(b=>{const activo=b.dataset.inFilter===filtro; b.setAttribute('aria-pressed',String(activo)); if(b.classList.contains('filter')) b.classList.toggle('active',activo || (filtro==='unidades' && b.dataset.inFilter==='todos'));});
    $('#in-results',root).innerHTML = lista.length ? `<p class="in-muted">Mostrando ${number(Math.min(limite,lista.length))} de ${number(lista.length)} productos${filtro==='unidades'?' · Mayor stock primero':''}</p><div class="in-list">${lista.slice(0,limite).map(tarjeta).join('')}</div>${lista.length>limite?'<button type="button" class="btn secondary in-more" id="in-more">Ver más productos</button>':''}` : empty('Sin productos','Prueba otro nombre o código, cambia el filtro o selecciona otra sucursal.');
    const mas = $('#in-more',root); if(mas) mas.onclick=()=>{limite+=40;dibujar();};
  }
  $$('[data-in-filter]',root).forEach(b=>b.onclick=()=>{filtro=b.dataset.inFilter;limite=40;dibujar();});
  $('#in-search',root).oninput=e=>{consulta=normalizar(e.target.value.trim());limite=40;dibujar();};
  let abriendo = false;
  root.onclick=async e=>{
    const target=e.target.closest('[data-in-detail],[data-in-product]');
    if(!target || abriendo) return;
    const id=Number(target.dataset.inDetail ?? target.dataset.inProduct);
    if(!Number.isInteger(id)||id<=0) return;
    abriendo=true;
    try{const detalle=await api('/inventario/buscar',{params:{idSucursal:sucursal,idProducto:id}});if(vigente()) modal(detalle,view,vigente);}catch(error){if(vigente())toast(error.message);}finally{abriendo=false;}
  };
  dibujar();
}

function modal(i, view, vigente) {
  const p=i.producto;
  const dialog=openModal('Detalle de inventario',p.nombre,
    `<div class="in-modal-info"><p><b>Código:</b> ${escape(p.codigo)}</p><p><b>Disponible:</b> ${number(stock(i))} unidades</p><p><b>Stock mínimo:</b> ${number(minimo(i))}</p></div><form id="in-form"><div class="field"><label for="in-location">Ubicación física</label><input id="in-location" required maxlength="100" value="${escape(i.ubicacion)}" placeholder="Ej.: Pasillo A, estante 2" aria-describedby="in-count"></div><div id="in-count" class="in-counter" aria-live="polite"></div><p class="in-muted">Se actualizará únicamente la ubicación de este producto en la sucursal activa.</p><div class="form-error" id="in-error" role="alert"></div></form>`,
    '<button type="button" class="btn secondary" id="in-cancel">Cancelar</button><button class="btn" type="submit" form="in-form" id="in-save">Guardar ubicación</button>');
  const input=$('#in-location',dialog), form=$('#in-form',dialog), save=$('#in-save',dialog), errorBox=$('#in-error',dialog);
  const contar=()=>{$('#in-count',dialog).textContent=`${input.value.length}/100 caracteres`;};
  input.oninput=()=>{contar();errorBox.style.display='none';};contar();
  $('#in-cancel',dialog).onclick=()=>dialog.close();
  form.onsubmit=async e=>{
    e.preventDefault(); if(save.disabled)return;
    const ubicacion=input.value.trim();
    if(!ubicacion||ubicacion.length>100){errorBox.textContent='Ingresa una ubicación de 1 a 100 caracteres.';errorBox.style.display='block';return;}
    if(!vigente()){dialog.close();return;}
    save.disabled=true;
    try{await api('/inventario/actualizar-ubicacion',{method:'PUT',body:{idInventario:i.id,ubicacion}});if(dialog.contains(form)&&dialog.open)dialog.close();toast('Ubicación actualizada correctamente.');if(vigente())await render(view);}catch(error){if(dialog.contains(form)){errorBox.textContent=error.message;errorBox.style.display='block';save.disabled=false;}else{toast(error.message);}}
  };
}
