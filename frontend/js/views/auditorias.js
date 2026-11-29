import { api } from '../api.js';
import { aviso, campo, fecha, h, limpiar, modal, numero, vacio } from '../ui.js';
import { selectorProducto } from './movimientos.js';

const ETIQUETA_ESTADO = { PENDIENTE: 'Pendiente de ajuste', AJUSTADO: 'Ajustado', SIN_DIFERENCIA: 'Sin diferencia' };

function chipEstado(estado) {
  return h('span', { class: `chip chip-estado-${estado.toLowerCase()}` }, ETIQUETA_ESTADO[estado] ?? estado);
}

function diferenciaTexto(d) {
  return h('strong', { class: d > 0 ? 'positivo' : d < 0 ? 'negativo' : '' }, d > 0 ? `+${numero(d)}` : numero(d));
}

export async function vistaAuditorias(contenedor, { esAdmin, recargar }) {
  const [{ productos }, { diferencias }, { auditorias }] = await Promise.all([
    api.productos({ estado: 'todos' }),
    api.diferencias('TODAS'),
    api.auditorias(),
  ]);

  // ---- Nuevo conteo físico ----
  const filas = h('div', { class: 'conteo-filas' });
  const agregarFila = () => {
    const sistema = h('span', { class: 'tenue' }, '—');
    const diferencia = h('span', {}, '');
    const conteo = h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, required: true, 'aria-label': 'Conteo físico' });
    let producto = null;
    const calcular = () => {
      sistema.textContent = producto ? numero(producto.existencia) : '—';
      const n = Number(conteo.value);
      limpiar(diferencia, producto && conteo.value !== '' && Number.isInteger(n) ? diferenciaTexto(n - producto.existencia) : '');
    };
    const selector = selectorProducto(productos, { nombre: 'conteo', alElegir: (p) => { producto = p; calcular(); } });
    conteo.addEventListener('input', calcular);
    const fila = h('div', { class: 'conteo-fila' },
      campo('Producto', selector.elemento),
      campo('Conteo físico', conteo),
      h('div', { class: 'conteo-dato' }, h('small', {}, 'Sistema'), sistema),
      h('div', { class: 'conteo-dato' }, h('small', {}, 'Diferencia'), diferencia),
      campo('Observación', h('input', { maxlength: 300, placeholder: 'Opcional', 'aria-label': 'Observación' })),
      h('button', { type: 'button', class: 'btn-icono', 'aria-label': 'Quitar fila', onclick: () => { if (filas.children.length > 1) fila.remove(); } }, '×'));
    fila.leer = () => ({ producto: selector.resolver(), conteo: conteo.value, observacion: fila.querySelector('input[placeholder=Opcional]').value });
    filas.append(fila);
    selector.entrada.focus();
  };

  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const form = h('form', {
    class: 'tarjeta',
    onsubmit: async (e) => {
      e.preventDefault();
      error.hidden = true;
      const lineas = [...filas.children].map((f) => f.leer());
      if (lineas.some((l) => !l.producto)) { error.textContent = 'Cada fila debe tener un producto válido de la lista.'; error.hidden = false; return; }
      try {
        const { auditoria } = await api.registrarConteo({
          observacion: new FormData(form).get('observacion') || undefined,
          conteos: lineas.map((l) => ({ producto_id: l.producto.id, conteo_fisico: Number(l.conteo), observacion: l.observacion || undefined })),
        });
        const conDiferencia = auditoria.detalles.filter((d) => d.diferencia !== 0).length;
        aviso(`Conteo #${auditoria.id} registrado: ${conDiferencia} diferencia(s). El inventario NO se modificó.`);
        recargar();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
    },
  },
  h('h2', {}, 'Registrar conteo físico'),
  h('p', { class: 'nota' }, 'El conteo se compara con la existencia del sistema y documenta la diferencia. No modifica el inventario: el ajuste lo autoriza el administrador.'),
  filas,
  h('div', { class: 'acciones' }, h('button', { type: 'button', class: 'btn', onclick: agregarFila }, '+ Otra referencia')),
  campo('Observación general', h('input', { name: 'observacion', maxlength: 300, placeholder: 'Ej.: Conteo estantería A' })),
  error,
  h('button', { type: 'submit', class: 'btn btn-primario' }, 'Registrar conteo'));
  agregarFila();

  // ---- Diferencias ----
  const ajustar = async (d) => {
    const resultado = await modal('Autorizar ajuste',
      h('div', {},
        h('p', {}, h('code', {}, d.codigo), ' ', d.producto),
        h('p', {}, `Sistema al contar: ${numero(d.existencia_sistema)} · Conteo: ${numero(d.conteo_fisico)} · Diferencia: `, diferenciaTexto(d.diferencia)),
        h('p', { class: 'nota' }, `Se registrará un ajuste de ${d.diferencia > 0 ? '+' : ''}${numero(d.diferencia)}. Existencia actual: ${numero(d.existencia_actual)} → ${numero(d.existencia_actual + d.diferencia)}.`),
        campo('Justificación del ajuste', h('textarea', { name: 'justificacion', required: true, minlength: 5, maxlength: 300, rows: 2 }))),
      { textoBoton: 'Autorizar ajuste', alEnviar: (datos) => api.ajustar(d.id, datos.get('justificacion')) });
    if (resultado) { aviso('Ajuste autorizado y registrado en el historial'); recargar(); }
  };

  const pendientes = diferencias.filter((d) => d.estado === 'PENDIENTE');

  limpiar(contenedor,
    h('div', { class: 'encabezado' }, h('h1', {}, 'Auditoría física'), h('p', { class: 'sub' }, 'Conteos, diferencias y ajustes autorizados')),
    form,
    h('section', { class: 'tarjeta' },
      h('h2', {}, `Diferencias registradas (${diferencias.length})`, pendientes.length ? h('span', { class: 'chip chip-bajo' }, ` ${pendientes.length} pendientes`) : null),
      !esAdmin && pendientes.length ? h('p', { class: 'nota' }, 'Solo el administrador puede autorizar ajustes.') : null,
      diferencias.length
        ? h('table', { class: 'tabla tabla-tarjetas' },
          h('thead', {}, h('tr', {},
            h('th', {}, 'Auditoría'), h('th', {}, 'Referencia'), h('th', { class: 'num' }, 'Sistema'), h('th', { class: 'num' }, 'Conteo'),
            h('th', { class: 'num' }, 'Diferencia'), h('th', {}, 'Contó'), h('th', {}, 'Estado'), h('th', {}, ''))),
          h('tbody', {}, diferencias.map((d) => h('tr', {},
            h('td', { 'data-etiqueta': 'Auditoría' }, `#${d.auditoria_id} · ${fecha(d.fecha)}`),
            h('td', { 'data-etiqueta': 'Referencia' }, h('code', {}, d.codigo), ' ', h('small', { class: 'tenue' }, d.producto)),
            h('td', { 'data-etiqueta': 'Sistema', class: 'num' }, numero(d.existencia_sistema)),
            h('td', { 'data-etiqueta': 'Conteo', class: 'num' }, numero(d.conteo_fisico)),
            h('td', { 'data-etiqueta': 'Diferencia', class: 'num' }, diferenciaTexto(d.diferencia)),
            h('td', { 'data-etiqueta': 'Contó' }, d.contado_por, d.observacion ? h('small', { class: 'tenue bloque' }, d.observacion) : null),
            h('td', { 'data-etiqueta': 'Estado' }, chipEstado(d.estado),
              d.estado === 'AJUSTADO' ? h('small', { class: 'tenue bloque' }, `${d.ajustado_por} · ${fecha(d.ajustado_en)}: ${d.justificacion_ajuste}`) : null),
            h('td', {}, d.estado === 'PENDIENTE'
              // El botón se muestra a todos; el servidor rechaza al operador (prueba de aceptación, paso 10).
              ? h('button', {
                class: esAdmin ? 'btn btn-primario btn-chico' : 'btn btn-chico', type: 'button',
                onclick: () => ajustar(d).catch((e) => aviso(e.message, 'error')),
              }, 'Ajustar')
              : null)))))
        : vacio('No hay diferencias registradas.')),
    h('section', { class: 'tarjeta' },
      h('h2', {}, 'Conteos realizados'),
      auditorias.length
        ? h('ul', { class: 'lista' }, auditorias.map((a) => h('li', { class: 'lista-fila' },
          h('span', {}, h('strong', {}, `#${a.id}`), ` ${fecha(a.fecha)} · ${a.usuario}`, a.observacion ? h('small', { class: 'tenue bloque' }, a.observacion) : null),
          h('span', { class: 'lista-der' }, `${a.productos_contados} contado(s) · ${a.con_diferencia} con diferencia`))))
        : vacio('Aún no se han registrado conteos.')));
}
