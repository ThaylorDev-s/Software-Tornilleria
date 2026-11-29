import { api } from '../api.js';
import { aviso, chipAlerta, debounce, h, limpiar, numero, vacio } from '../ui.js';
import { formularioProducto } from './formularios.js';

export async function vistaProductos(contenedor, { esAdmin, parametro, ir }) {
  const { categorias } = await api.categorias();
  const filtros = {
    q: '',
    categoria_id: '',
    estado: 'activos',
    alerta: ['agotados', 'bajos'].includes(parametro) ? parametro : '',
  };

  const resultados = h('div', { class: 'resultados', 'aria-live': 'polite' });

  async function buscar() {
    const { productos } = await api.productos(filtros);
    if (!productos.length) {
      limpiar(resultados, vacio('No hay referencias con esos criterios.'));
      return;
    }
    limpiar(resultados,
      h('p', { class: 'tenue' }, `${productos.length} referencia(s)`),
      h('table', { class: 'tabla tabla-tarjetas' },
        h('thead', {}, h('tr', {},
          h('th', {}, 'Código'), h('th', {}, 'Producto'), h('th', {}, 'Categoría'), h('th', {}, 'Material'),
          h('th', { class: 'num' }, 'Existencia'), h('th', { class: 'num' }, 'Mínimo'), h('th', {}, 'Estado'))),
        h('tbody', {}, productos.map((p) =>
          h('tr', {
            class: p.activo ? 'fila-enlace' : 'fila-enlace inactivo',
            tabindex: 0,
            onclick: () => ir(`producto/${p.id}`),
            onkeydown: (e) => { if (e.key === 'Enter') ir(`producto/${p.id}`); },
          },
          h('td', { 'data-etiqueta': 'Código' }, h('code', {}, p.codigo)),
          h('td', { 'data-etiqueta': 'Producto' }, h('strong', {}, p.nombre), h('small', { class: 'tenue bloque' }, `${p.medida} · ${p.unidad_medida.toLowerCase()}`)),
          h('td', { 'data-etiqueta': 'Categoría' }, p.categoria),
          h('td', { 'data-etiqueta': 'Material' }, p.material),
          h('td', { 'data-etiqueta': 'Existencia', class: 'num' }, h('strong', { class: 'cifra' }, numero(p.existencia))),
          h('td', { 'data-etiqueta': 'Mínimo', class: 'num' }, numero(p.stock_minimo)),
          h('td', { 'data-etiqueta': 'Estado' }, p.activo ? chipAlerta(p.alerta) : h('span', { class: 'chip' }, 'Inactivo')))))));
  }

  const actualizar = debounce(() => buscar().catch((e) => aviso(e.message, 'error')));

  const busqueda = h('input', {
    type: 'search', placeholder: 'Buscar por código, nombre, medida o material…', 'aria-label': 'Buscar referencias',
    oninput: (e) => { filtros.q = e.target.value; actualizar(); },
  });

  limpiar(contenedor,
    h('div', { class: 'encabezado encabezado-acciones' },
      h('div', {}, h('h1', {}, 'Inventario'), h('p', { class: 'sub' }, 'Consulta de existencias y referencias')),
      esAdmin ? h('button', {
        class: 'btn btn-primario', type: 'button',
        onclick: async () => {
          const creado = await formularioProducto();
          if (creado) { aviso(`Referencia ${creado.codigo} creada`); ir(`producto/${creado.id}`); }
        },
      }, '+ Nueva referencia') : null),

    h('div', { class: 'filtros' },
      busqueda,
      h('select', { 'aria-label': 'Categoría', onchange: (e) => { filtros.categoria_id = e.target.value; actualizar(); } },
        h('option', { value: '' }, 'Todas las categorías'),
        categorias.map((c) => h('option', { value: c.id }, c.nombre))),
      h('select', { 'aria-label': 'Alerta', onchange: (e) => { filtros.alerta = e.target.value; actualizar(); } },
        h('option', { value: '' }, 'Cualquier existencia'),
        h('option', { value: 'agotados', selected: filtros.alerta === 'agotados' }, 'Solo agotados'),
        h('option', { value: 'bajos', selected: filtros.alerta === 'bajos' }, 'Solo stock bajo')),
      esAdmin ? h('select', { 'aria-label': 'Estado', onchange: (e) => { filtros.estado = e.target.value; actualizar(); } },
        h('option', { value: 'activos' }, 'Activos'),
        h('option', { value: 'inactivos' }, 'Inactivos'),
        h('option', { value: 'todos' }, 'Todos')) : null),
    resultados);

  await buscar();
}
