import { api } from '../api.js';
import { chipTipo, dinero, fecha, h, icono, limpiar, numero, signo, vacio } from '../ui.js';

// Una gaveta "llena" tiene tres veces su stock mínimo; así el nivel se compara entre referencias.
const VECES_MINIMO_LLENA = 3;

function nivelGaveta(p) {
  const tope = Math.max(p.stock_minimo * VECES_MINIMO_LLENA, 1);
  return Math.min(1, p.existencia / tope);
}

function estadoGaveta(p) {
  if (p.existencia === 0) return 'vacia';
  if (p.existencia <= p.stock_minimo) return 'baja';
  return 'ok';
}

// El gavetero: cada referencia activa es una gaveta de la cajonera, agrupadas por categoría.
function gavetero(productos) {
  const porCategoria = new Map();
  for (const p of productos) {
    if (!porCategoria.has(p.categoria)) porCategoria.set(p.categoria, []);
    porCategoria.get(p.categoria).push(p);
  }
  return h('div', { class: 'gavetero' },
    [...porCategoria.entries()].map(([categoria, lista]) =>
      h('div', { class: 'gavetero-fila' },
        h('span', { class: 'gavetero-rotulo' }, categoria),
        h('div', { class: 'gavetero-cajones' }, lista.map((p) => {
          const estado = estadoGaveta(p);
          const nivel = Math.round(nivelGaveta(p) * 100);
          const texto = { vacia: 'vacía', baja: 'bajo el mínimo', ok: 'disponible' }[estado];
          // La CSP prohíbe style="" en el HTML; asignar la propiedad desde JavaScript sí está permitido.
          const relleno = h('span', { class: 'gaveta-nivel-relleno' });
          relleno.style.width = `${nivel}%`;
          return h('a', {
            href: `#/producto/${p.id}`,
            class: `gaveta gaveta-${estado}`,
            title: `${p.codigo} · ${p.nombre}: ${numero(p.existencia)} (mín. ${numero(p.stock_minimo)})`,
            'aria-label': `${p.codigo} ${p.nombre}, ${numero(p.existencia)} unidades, ${texto}`,
          },
          h('span', { class: 'gaveta-etiqueta' }, p.codigo),
          h('span', { class: 'gaveta-cantidad' }, numero(p.existencia)),
          h('span', { class: 'gaveta-nivel', 'aria-hidden': 'true' }, relleno),
          h('span', { class: 'gaveta-tirador', 'aria-hidden': 'true' }));
        })))));
}

export async function vistaPanel(contenedor, { esAdmin }) {
  const [{ indicadores: i, alertas, ultimosMovimientos }, { productos }] = await Promise.all([
    api.panel(),
    api.productos({ estado: 'activos' }),
  ]);

  // El hallazgo del día, en palabras del oficio.
  const partes = [];
  if (i.agotados) partes.push(`${numero(i.agotados)} ${i.agotados === 1 ? 'gaveta vacía' : 'gavetas vacías'}`);
  if (i.existencias_bajas) partes.push(`${numero(i.existencias_bajas)} bajo el mínimo`);
  if (i.diferencias_pendientes) partes.push(`${numero(i.diferencias_pendientes)} ${i.diferencias_pendientes === 1 ? 'diferencia de conteo por ajustar' : 'diferencias de conteo por ajustar'}`);
  const hallazgo = partes.length
    ? `Hoy: ${partes.join(', ')}.`
    : 'Todas las gavetas están por encima de su mínimo.';

  const cifra = (titulo, valor, { tono = '', enlace, nota } = {}) =>
    h(enlace ? 'a' : 'div', { class: `cifra-bloque ${tono}`, href: enlace },
      h('strong', { class: 'cifra-valor' }, valor),
      h('span', { class: 'cifra-titulo' }, titulo),
      nota ? h('small', { class: 'cifra-nota' }, nota) : null);

  const vistaGavetero = gavetero(productos);

  limpiar(contenedor,
    h('div', { class: 'encabezado encabezado-acciones' },
      h('div', {},
        h('h1', {}, 'Panel de control'),
        h('p', { class: `hallazgo ${partes.length ? 'hallazgo-alerta' : ''}` }, hallazgo)),
      h('a', { class: 'btn btn-primario', href: '#/movimientos' }, icono('movimientos'), 'Registrar movimiento')),

    h('section', { class: 'cifras', 'aria-label': 'Indicadores del inventario' },
      cifra('referencias activas', numero(i.total_referencias), { enlace: '#/inventario' }),
      cifra('unidades en gavetas', numero(i.total_unidades), { nota: esAdmin ? `${dinero(i.valor_inventario)} al costo` : null }),
      cifra('gavetas vacías', numero(i.agotados), { tono: i.agotados ? 'cifra-roja' : '', enlace: '#/inventario/agotados' }),
      cifra('bajo el mínimo', numero(i.existencias_bajas), { tono: i.existencias_bajas ? 'cifra-ambar' : '', enlace: '#/inventario/bajos' }),
      cifra('movimientos', numero(i.movimientos), { enlace: '#/movimientos' }),
      cifra('diferencias de conteo', numero(i.diferencias_auditoria), {
        tono: i.diferencias_pendientes ? 'cifra-ambar' : '',
        enlace: '#/auditoria',
        nota: `${numero(i.diferencias_pendientes)} por ajustar`,
      })),

    h('div', { class: 'panel-rejilla' },
      h('section', { class: 'tarjeta tarjeta-gavetero' },
        h('div', { class: 'tarjeta-cabecera' },
          h('h2', {}, 'Gavetero'),
          h('ul', { class: 'leyenda', 'aria-label': 'Leyenda' },
            h('li', {}, h('span', { class: 'muestra muestra-ok' }), 'Disponible'),
            h('li', {}, h('span', { class: 'muestra muestra-baja' }), 'Bajo el mínimo'),
            h('li', {}, h('span', { class: 'muestra muestra-vacia' }), 'Vacía'))),
        productos.length ? vistaGavetero : vacio('No hay referencias activas.'),
        h('p', { class: 'nota' }, `El nivel de cada gaveta se mide contra ${VECES_MINIMO_LLENA} veces su stock mínimo.`)),

      h('div', { class: 'panel-lateral' },
        h('section', { class: 'tarjeta' },
          h('h2', {}, 'Reponer primero'),
          alertas.length
            ? h('ul', { class: 'lista' }, alertas.slice(0, 6).map((p) =>
              h('li', {},
                h('a', { href: `#/producto/${p.id}`, class: 'lista-fila' },
                  h('span', {}, h('code', {}, p.codigo), h('small', { class: 'tenue bloque' }, p.nombre)),
                  h('span', { class: `lista-der ${p.alerta === 'AGOTADO' ? 'negativo' : 'aviso-texto'}` },
                    h('strong', {}, numero(p.existencia)), h('small', { class: 'tenue' }, ` / ${numero(p.stock_minimo)}`))))))
            : vacio('Nada por reponer: todas las gavetas superan su mínimo.')),

        h('section', { class: 'tarjeta' },
          h('h2', {}, 'Últimos movimientos'),
          ultimosMovimientos.length
            ? h('ul', { class: 'lista' }, ultimosMovimientos.slice(0, 6).map((m) =>
              h('li', { class: 'lista-fila' },
                h('span', {}, chipTipo(m.tipo), ' ', h('code', {}, m.codigo), h('small', { class: 'tenue bloque' }, `${m.usuario_nombre} · ${fecha(m.fecha)}`)),
                h('strong', { class: m.tipo.includes('ENTRADA') ? 'positivo' : 'negativo' }, signo(m.tipo, m.cantidad)))))
            : vacio('Aún no hay movimientos.')))));
}
