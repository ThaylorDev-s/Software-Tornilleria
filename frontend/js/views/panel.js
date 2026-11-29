import { api } from '../api.js';
import { chipAlerta, chipTipo, dinero, fecha, h, limpiar, numero, signo, vacio } from '../ui.js';

export async function vistaPanel(contenedor, { esAdmin }) {
  const { indicadores: i, alertas, ultimosMovimientos } = await api.panel();

  const tarjeta = (titulo, valor, { tono = '', enlace, nota } = {}) =>
    h(enlace ? 'a' : 'div', { class: `kpi ${tono}`, href: enlace },
      h('span', { class: 'kpi-titulo' }, titulo),
      h('strong', { class: 'kpi-valor' }, valor),
      nota ? h('small', { class: 'kpi-nota' }, nota) : null);

  limpiar(contenedor,
    h('div', { class: 'encabezado' },
      h('h1', {}, 'Panel de control'),
      h('p', { class: 'sub' }, 'Indicadores calculados en tiempo real desde la base de datos')),

    h('section', { class: 'kpis', 'aria-label': 'Indicadores' },
      tarjeta('Total de referencias', numero(i.total_referencias), { enlace: '#/inventario' }),
      tarjeta('Unidades disponibles', numero(i.total_unidades), {
        nota: esAdmin ? `Valor al costo: ${dinero(i.valor_inventario)}` : null,
      }),
      tarjeta('Productos agotados', numero(i.agotados), { tono: i.agotados ? 'kpi-rojo' : '', enlace: '#/inventario/agotados' }),
      tarjeta('Existencias bajas', numero(i.existencias_bajas), { tono: i.existencias_bajas ? 'kpi-ambar' : '', enlace: '#/inventario/bajos' }),
      tarjeta('Movimientos registrados', numero(i.movimientos), { enlace: '#/movimientos' }),
      tarjeta('Diferencias de auditoría', numero(i.diferencias_auditoria), {
        tono: i.diferencias_pendientes ? 'kpi-ambar' : '',
        enlace: '#/auditoria',
        nota: `${numero(i.diferencias_pendientes)} pendientes de ajuste`,
      })),

    h('div', { class: 'columnas' },
      h('section', { class: 'tarjeta' },
        h('h2', {}, 'Requieren reposición'),
        alertas.length
          ? h('ul', { class: 'lista' }, alertas.map((p) =>
            h('li', {},
              h('a', { href: `#/producto/${p.id}`, class: 'lista-fila' },
                h('span', {}, h('code', {}, p.codigo), ' ', p.nombre),
                h('span', { class: 'lista-der' }, `${numero(p.existencia)} / mín. ${numero(p.stock_minimo)} `, chipAlerta(p.alerta))))))
          : vacio('Todas las referencias están por encima del mínimo.')),

      h('section', { class: 'tarjeta' },
        h('h2', {}, 'Últimos movimientos'),
        ultimosMovimientos.length
          ? h('ul', { class: 'lista' }, ultimosMovimientos.map((m) =>
            h('li', { class: 'lista-fila' },
              h('span', {}, chipTipo(m.tipo), ' ', h('code', {}, m.codigo), ' ', h('small', { class: 'tenue' }, `${m.usuario_nombre} · ${fecha(m.fecha)}`)),
              h('strong', { class: m.tipo.includes('ENTRADA') ? 'positivo' : 'negativo' }, signo(m.tipo, m.cantidad)))))
          : vacio('Aún no hay movimientos.'))));
}
