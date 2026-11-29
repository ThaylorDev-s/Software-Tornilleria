import { api } from '../api.js';
import { fecha, h, limpiar, vacio } from '../ui.js';

const DESCRIPCION = {
  LOGIN_OK: 'Inicio de sesión',
  LOGIN_FALLIDO: 'Inicio de sesión fallido',
  LOGIN_BLOQUEADO: 'Inicio de sesión bloqueado por intentos',
  LOGOUT: 'Cierre de sesión',
  ACCESO_DENEGADO: 'Acceso denegado por rol',
  MOVIMIENTO_RECHAZADO: 'Movimiento rechazado',
  CONTEO_REGISTRADO: 'Conteo físico registrado',
  AJUSTE_AUTORIZADO: 'Ajuste autorizado',
  USUARIO_CREADO: 'Usuario registrado',
  USUARIO_MODIFICADO: 'Usuario modificado',
  PRODUCTO_CREADO: 'Referencia creada',
  PRODUCTO_ACTUALIZADO: 'Referencia actualizada',
  PRODUCTO_ACTIVADO: 'Referencia activada',
  PRODUCTO_DESACTIVADO: 'Referencia desactivada',
};

const ALERTA = new Set(['LOGIN_FALLIDO', 'LOGIN_BLOQUEADO', 'ACCESO_DENEGADO', 'MOVIMIENTO_RECHAZADO']);

function resumen(detalle) {
  if (!detalle || !Object.keys(detalle).length) return '';
  if (detalle.motivo) return detalle.motivo;
  if (detalle.ruta) return `${detalle.metodo} ${detalle.ruta}`;
  return Object.entries(detalle).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => `${k}: ${v}`).join(' · ');
}

export async function vistaBitacora(contenedor) {
  const { eventos } = await api.bitacora();
  limpiar(contenedor,
    h('div', { class: 'encabezado' }, h('h1', {}, 'Bitácora de seguridad'), h('p', { class: 'sub' }, 'Sesiones, accesos denegados e intentos rechazados (solo lectura)')),
    h('section', { class: 'tarjeta' },
      eventos.length
        ? h('table', { class: 'tabla tabla-tarjetas' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Fecha'), h('th', {}, 'Evento'), h('th', {}, 'Usuario'), h('th', {}, 'Detalle'), h('th', {}, 'IP'))),
          h('tbody', {}, eventos.map((e) => h('tr', { class: ALERTA.has(e.tipo) ? 'fila-alerta' : '' },
            h('td', { 'data-etiqueta': 'Fecha' }, fecha(e.fecha)),
            h('td', { 'data-etiqueta': 'Evento' }, DESCRIPCION[e.tipo] ?? e.tipo),
            h('td', { 'data-etiqueta': 'Usuario' }, e.usuario_nombre ?? e.usuario_intentado ?? '—'),
            h('td', { 'data-etiqueta': 'Detalle' }, resumen(e.detalle)),
            h('td', { 'data-etiqueta': 'IP' }, e.ip ?? '')))))
        : vacio('Sin eventos.')));
}
