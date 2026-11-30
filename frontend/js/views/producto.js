import { api } from '../api.js';
import { aviso, chipAlerta, chipTipo, dinero, fecha, h, limpiar, modal, numero, signo, vacio } from '../ui.js';
import { formularioMovimiento, formularioProducto } from './formularios.js';

// Escala "redonda" para la regla: 10, 20, 50, 100, 200, 500...
function topeRegla(valor) {
  const base = 10 ** Math.floor(Math.log10(Math.max(valor, 10)));
  for (const m of [1, 2, 5, 10]) if (base * m >= valor) return base * m;
  return base * 10;
}

// Regla de existencias, como la escala de un calibrador: marcas, nivel actual y el stock mínimo.
function regla(p) {
  const tope = topeRegla(Math.max(p.existencia, p.stock_minimo * 2, 10));
  const pct = (v) => `${Math.min(100, (v / tope) * 100)}%`;
  const estado = p.existencia === 0 ? 'vacia' : p.existencia <= p.stock_minimo ? 'baja' : 'ok';

  const relleno = h('span', { class: `regla-relleno regla-${estado}` });
  relleno.style.width = pct(p.existencia);
  const minimo = h('span', { class: 'regla-minimo' }, h('small', {}, `mín. ${numero(p.stock_minimo)}`));
  minimo.style.left = pct(p.stock_minimo);
  const marcas = Array.from({ length: 11 }, (_, i) => {
    const m = h('span', { class: i % 5 === 0 ? 'regla-marca regla-marca-larga' : 'regla-marca' },
      i % 5 === 0 ? h('small', {}, numero((tope / 10) * i)) : null);
    m.style.left = `${i * 10}%`;
    return m;
  });

  return h('div', { class: 'regla', role: 'img', 'aria-label': `Existencia ${numero(p.existencia)} de una escala de ${numero(tope)}; mínimo ${numero(p.stock_minimo)}` },
    h('div', { class: 'regla-pista' }, relleno, minimo),
    h('div', { class: 'regla-escala' }, marcas));
}

export async function vistaProducto(contenedor, { esAdmin, parametro, ir, recargar }) {
  const id = Number(parametro);
  if (!Number.isInteger(id)) return ir('inventario');
  const [{ producto: p }, { movimientos }] = await Promise.all([
    api.producto(id),
    api.movimientos({ producto_id: id, limite: 100 }),
  ]);

  const mover = async (tipo) => {
    const m = await formularioMovimiento(p, tipo);
    if (m) {
      aviso(`${tipo === 'ENTRADA' ? 'Entrada' : 'Salida'} registrada: ${numero(m.existenciaAnterior)} → ${numero(m.existenciaResultante)}`);
      recargar();
    }
  };

  const dato = (etiqueta, valor) => h('div', { class: 'dato' }, h('dt', {}, etiqueta), h('dd', {}, valor));

  limpiar(contenedor,
    h('a', { href: '#/inventario', class: 'volver' }, '← Inventario'),
    h('div', { class: 'encabezado encabezado-acciones' },
      h('div', {},
        h('h1', {}, p.nombre),
        h('p', { class: 'sub' }, h('code', {}, p.codigo), ' · ', p.categoria, ' ', p.activo ? chipAlerta(p.alerta) : h('span', { class: 'chip' }, 'Inactivo'))),
      h('div', { class: 'acciones' },
        p.activo ? h('button', { class: 'btn btn-entrada', type: 'button', onclick: () => mover('ENTRADA') }, '+ Entrada') : null,
        p.activo ? h('button', { class: 'btn btn-salida', type: 'button', onclick: () => mover('SALIDA'), disabled: p.existencia === 0 }, '− Salida') : null)),

    h('section', { class: 'existencia-grande' },
      h('div', { class: 'existencia-cifra' },
        h('span', {}, 'Existencia actual'),
        h('strong', {}, numero(p.existencia)),
        h('small', {}, `${p.unidad_medida.toLowerCase()} · mínimo ${numero(p.stock_minimo)}`)),
      regla(p)),

    h('section', { class: 'tarjeta' },
      h('h2', {}, 'Ficha de la referencia'),
      h('dl', { class: 'datos' },
        dato('Código', p.codigo),
        dato('Nombre comercial', p.nombre),
        dato('Categoría', p.categoria),
        dato('Medida', p.medida),
        dato('Material', p.material),
        dato('Unidad de medida', p.unidad_medida),
        dato('Precio de compra', dinero(p.precio_compra)),
        dato('Precio de venta', dinero(p.precio_venta)),
        dato('Stock mínimo', numero(p.stock_minimo)),
        dato('Estado', p.activo ? 'Activo' : 'Inactivo')),
      esAdmin ? h('div', { class: 'acciones' },
        h('button', {
          class: 'btn', type: 'button',
          onclick: async () => { if (await formularioProducto(p)) { aviso('Referencia actualizada'); recargar(); } },
        }, 'Editar'),
        h('button', {
          class: p.activo ? 'btn btn-peligro-suave' : 'btn', type: 'button',
          onclick: async () => {
            const ok = await modal(p.activo ? 'Desactivar referencia' : 'Activar referencia',
              h('p', {}, p.activo
                ? `La referencia ${p.codigo} dejará de aparecer en el inventario activo y no admitirá movimientos. Su historial se conserva.`
                : `La referencia ${p.codigo} volverá a estar disponible.`),
              { textoBoton: p.activo ? 'Desactivar' : 'Activar', peligro: p.activo, alEnviar: () => api.estadoProducto(p.id, !p.activo) });
            if (ok) { aviso(p.activo ? 'Referencia desactivada' : 'Referencia activada'); recargar(); }
          },
        }, p.activo ? 'Desactivar' : 'Activar')) : null),

    h('section', { class: 'tarjeta' },
      h('h2', {}, 'Historial de movimientos (trazabilidad)'),
      movimientos.length
        ? h('table', { class: 'tabla tabla-tarjetas' },
          h('thead', {}, h('tr', {},
            h('th', {}, 'Fecha'), h('th', {}, 'Tipo'), h('th', { class: 'num' }, 'Cantidad'),
            h('th', { class: 'num' }, 'Anterior'), h('th', { class: 'num' }, 'Resultante'),
            h('th', {}, 'Responsable'), h('th', {}, 'Justificación'))),
          h('tbody', {}, movimientos.map((m) => h('tr', {},
            h('td', { 'data-etiqueta': 'Fecha' }, fecha(m.fecha)),
            h('td', { 'data-etiqueta': 'Tipo' }, chipTipo(m.tipo)),
            h('td', { 'data-etiqueta': 'Cantidad', class: 'num' }, h('strong', { class: m.tipo.includes('ENTRADA') ? 'positivo' : 'negativo' }, signo(m.tipo, m.cantidad))),
            h('td', { 'data-etiqueta': 'Anterior', class: 'num' }, numero(m.existencia_anterior)),
            h('td', { 'data-etiqueta': 'Resultante', class: 'num' }, numero(m.existencia_resultante)),
            h('td', { 'data-etiqueta': 'Responsable' }, m.usuario_nombre),
            h('td', { 'data-etiqueta': 'Justificación' }, m.justificacion)))))
        : vacio('Esta referencia aún no tiene movimientos.')));
}
