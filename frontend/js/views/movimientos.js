import { api } from '../api.js';
import { aviso, campo, chipTipo, debounce, fecha, h, limpiar, numero, signo, vacio } from '../ui.js';

// Selector de producto por código o nombre (sirve en el celular y con lector de códigos).
export function selectorProducto(productos, { nombre = 'producto', alElegir } = {}) {
  const idLista = `lista-${nombre}-${Math.random().toString(36).slice(2, 8)}`;
  const porTexto = new Map(productos.map((p) => [`${p.codigo} — ${p.nombre}`, p]));
  const porCodigo = new Map(productos.map((p) => [p.codigo, p]));
  const entrada = h('input', {
    name: nombre, list: idLista, required: true, autocomplete: 'off', autocapitalize: 'characters',
    placeholder: 'Código o nombre (ej. TOR-001)',
  });
  const resolver = () => porTexto.get(entrada.value) ?? porCodigo.get(entrada.value.trim().toUpperCase()) ?? null;
  entrada.addEventListener('change', () => alElegir?.(resolver()));
  entrada.addEventListener('input', () => alElegir?.(resolver()));
  return {
    elemento: h('span', {}, entrada, h('datalist', { id: idLista }, [...porTexto.keys()].map((t) => h('option', { value: t })))),
    entrada,
    resolver,
  };
}

export async function vistaMovimientos(contenedor) {
  const { productos } = await api.productos({ estado: 'activos' });

  // ---- Registro de entrada / salida ----
  const info = h('p', { class: 'nota' }, 'Seleccione un producto para ver su existencia.');
  const selector = selectorProducto(productos, {
    alElegir: (p) => {
      info.textContent = p ? `${p.codigo}: existencia actual ${numero(p.existencia)} (${p.unidad_medida.toLowerCase()})` : 'Seleccione un producto de la lista.';
    },
  });
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const form = h('form', {
    class: 'tarjeta form-movimiento',
    onsubmit: async (e) => {
      e.preventDefault();
      error.hidden = true;
      const producto = selector.resolver();
      if (!producto) { error.textContent = 'Elija un producto válido de la lista.'; error.hidden = false; return; }
      const datos = new FormData(form);
      const boton = form.querySelector('button[type=submit]');
      boton.disabled = true;
      try {
        const { movimiento: m } = await api.registrarMovimiento({
          producto_id: producto.id,
          tipo: datos.get('tipo'),
          cantidad: Number(datos.get('cantidad')),
          justificacion: datos.get('justificacion'),
        });
        aviso(`${m.tipo === 'ENTRADA' ? 'Entrada' : 'Salida'} de ${numero(m.cantidad)} ${m.producto.codigo}: ${numero(m.existenciaAnterior)} → ${numero(m.existenciaResultante)}`);
        producto.existencia = m.existenciaResultante;
        form.reset();
        info.textContent = 'Seleccione un producto para ver su existencia.';
        cargarHistorial();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      } finally {
        boton.disabled = false;
      }
    },
  },
  h('h2', {}, 'Registrar movimiento'),
  h('div', { class: 'rejilla-form' },
    campo('Producto', selector.elemento),
    h('fieldset', { class: 'campo segmentado' },
      h('legend', { class: 'campo-etiqueta' }, 'Tipo'),
      h('label', {}, h('input', { type: 'radio', name: 'tipo', value: 'ENTRADA', checked: true }), h('span', {}, '+ Entrada')),
      h('label', {}, h('input', { type: 'radio', name: 'tipo', value: 'SALIDA' }), h('span', {}, '− Salida'))),
    campo('Cantidad', h('input', { name: 'cantidad', type: 'number', inputmode: 'numeric', min: 1, step: 1, required: true })),
    campo('Justificación', h('input', { name: 'justificacion', required: true, minlength: 5, maxlength: 300, placeholder: 'Compra, venta, devolución… y su soporte' }))),
  info,
  error,
  h('button', { type: 'submit', class: 'btn btn-primario' }, 'Registrar'));

  // ---- Historial ----
  const filtros = { q: '', tipo: '', desde: '', hasta: '', limite: 200 };
  const historial = h('div', { 'aria-live': 'polite' });
  async function cargarHistorial() {
    try {
      const { movimientos } = await api.movimientos(filtros);
      if (!movimientos.length) return limpiar(historial, vacio('No hay movimientos con esos filtros.'));
      limpiar(historial, h('table', { class: 'tabla tabla-tarjetas' },
        h('thead', {}, h('tr', {},
          h('th', {}, '#'), h('th', {}, 'Fecha'), h('th', {}, 'Referencia'), h('th', {}, 'Tipo'),
          h('th', { class: 'num' }, 'Cantidad'), h('th', { class: 'num' }, 'Anterior → Resultante'),
          h('th', {}, 'Responsable'), h('th', {}, 'Justificación'))),
        h('tbody', {}, movimientos.map((m) => h('tr', {},
          h('td', { 'data-etiqueta': '#' }, m.id),
          h('td', { 'data-etiqueta': 'Fecha' }, fecha(m.fecha)),
          h('td', { 'data-etiqueta': 'Referencia' }, h('a', { href: `#/producto/${m.producto_id}` }, h('code', {}, m.codigo)), ' ', h('small', { class: 'tenue' }, m.producto)),
          h('td', { 'data-etiqueta': 'Tipo' }, chipTipo(m.tipo)),
          h('td', { 'data-etiqueta': 'Cantidad', class: 'num' }, h('strong', { class: m.tipo.includes('ENTRADA') ? 'positivo' : 'negativo' }, signo(m.tipo, m.cantidad))),
          h('td', { 'data-etiqueta': 'Existencia', class: 'num' }, `${numero(m.existencia_anterior)} → ${numero(m.existencia_resultante)}`),
          h('td', { 'data-etiqueta': 'Responsable' }, m.usuario_nombre),
          h('td', { 'data-etiqueta': 'Justificación' }, m.justificacion))))));
    } catch (err) {
      aviso(err.message, 'error');
    }
  }
  const recargarFiltrado = debounce(cargarHistorial);
  const filtro = (clave) => (e) => { filtros[clave] = e.target.value; recargarFiltrado(); };

  limpiar(contenedor,
    h('div', { class: 'encabezado' }, h('h1', {}, 'Movimientos'), h('p', { class: 'sub' }, 'Entradas, salidas y ajustes con responsable y justificación')),
    form,
    h('section', { class: 'tarjeta' },
      h('h2', {}, 'Historial'),
      h('div', { class: 'filtros' },
        h('input', { type: 'search', placeholder: 'Código o nombre…', 'aria-label': 'Buscar en historial', oninput: filtro('q') }),
        h('select', { 'aria-label': 'Tipo de movimiento', onchange: filtro('tipo') },
          h('option', { value: '' }, 'Todos los tipos'),
          h('option', { value: 'ENTRADA' }, 'Entradas'),
          h('option', { value: 'SALIDA' }, 'Salidas'),
          h('option', { value: 'AJUSTE_ENTRADA' }, 'Ajustes +'),
          h('option', { value: 'AJUSTE_SALIDA' }, 'Ajustes −')),
        h('label', { class: 'filtro-fecha' }, 'Desde', h('input', { type: 'date', onchange: filtro('desde') })),
        h('label', { class: 'filtro-fecha' }, 'Hasta', h('input', { type: 'date', onchange: filtro('hasta') }))),
      historial));

  await cargarHistorial();
}
