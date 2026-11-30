import { api, configurarApi } from './api.js';
import { aviso, h, limpiar, cargando, ventana, imagenSvg, icono } from './ui.js';
import { vistaLogin } from './views/login.js';
import { vistaPanel } from './views/panel.js';
import { vistaProductos } from './views/productos.js';
import { vistaProducto } from './views/producto.js';
import { vistaMovimientos } from './views/movimientos.js';
import { vistaAuditorias } from './views/auditorias.js';
import { vistaUsuarios } from './views/usuarios.js';
import { vistaBitacora } from './views/bitacora.js';

const raiz = document.getElementById('app');
const estado = { usuario: null };

// Rutas: #/ruta/parametro. "admin" = visible solo para ADMINISTRADOR.
const RUTAS = [
  { ruta: 'panel', titulo: 'Panel', icono: 'panel', vista: vistaPanel },
  { ruta: 'inventario', titulo: 'Inventario', icono: 'inventario', vista: vistaProductos },
  { ruta: 'producto', titulo: 'Producto', vista: vistaProducto, oculta: true },
  { ruta: 'movimientos', titulo: 'Movimientos', icono: 'movimientos', vista: vistaMovimientos },
  { ruta: 'auditoria', titulo: 'Auditoría', icono: 'auditoria', vista: vistaAuditorias },
  { ruta: 'usuarios', titulo: 'Usuarios', icono: 'usuarios', vista: vistaUsuarios, admin: true },
  { ruta: 'bitacora', titulo: 'Bitácora', icono: 'bitacora', vista: vistaBitacora, admin: true },
];

export function ir(ruta) {
  location.hash = `#/${ruta}`;
}

function rutaActual() {
  const [nombre = 'panel', ...resto] = location.hash.replace(/^#\/?/, '').split('/');
  return { nombre: nombre || 'panel', parametro: resto.join('/') || null };
}

configurarApi({
  sinSesion: () => {
    if (estado.usuario) aviso('La sesión terminó. Inicie sesión de nuevo.', 'error');
    estado.usuario = null;
    pintar();
  },
});

async function cerrarSesion() {
  await api.logout().catch(() => {});
  estado.usuario = null;
  location.hash = '';
  pintar();
}

// QR para abrir SIGET desde un celular de la misma red (como el QR del mesero en un POS).
async function abrirEnCelular() {
  try {
    const { direcciones, desdeLocal } = await api.acceso();
    if (!direcciones.length) return aviso('El servidor no tiene una IP de red local.', 'error');
    const d = direcciones[0];
    const paso = (n, texto) => h('li', {}, h('strong', {}, `${n}. `), texto);
    ventana('Abrir SIGET en el celular', h('div', { class: 'acceso' },
      desdeLocal ? h('p', { class: 'nota' }, 'Está usando SIGET por "localhost"; se muestra la IP de red local del servidor.') : null,
      h('ol', { class: 'acceso-pasos' },
        paso(1, 'Conecte el celular a la misma red Wi-Fi que el servidor.'),
        d.certificado ? paso(2, 'Solo la primera vez: escanee el QR del certificado e instálelo como «Certificado de CA».') : null,
        paso(d.certificado ? 3 : 2, 'Escanee el QR de SIGET con la cámara.')),
      h('div', { class: 'acceso-qrs' },
        d.certificado ? h('figure', { class: 'acceso-qr' },
          imagenSvg(d.qrCertificado, 'Código QR del certificado de la CA de laboratorio', 'qr qr-chico'),
          h('figcaption', {}, 'Certificado (1.ª vez)', h('code', { class: 'bloque' }, d.certificado))) : null,
        h('figure', { class: 'acceso-qr' },
          imagenSvg(d.qr, `Código QR para abrir ${d.url}`, 'qr'),
          h('figcaption', {}, 'Abrir SIGET', h('code', { class: 'bloque' }, d.url)))),
      direcciones.length > 1
        ? h('p', { class: 'nota' }, `Otras direcciones del servidor: ${direcciones.slice(1).map((x) => x.url).join(' · ')}`)
        : null));
  } catch (error) {
    aviso(error.message, 'error');
  }
}

function iniciales(nombre) {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}

function marco(definicion, contenido) {
  const esAdmin = estado.usuario.rol === 'ADMINISTRADOR';
  const enlaces = RUTAS.filter((r) => !r.oculta && (!r.admin || esAdmin)).map((r) => {
    const activa = definicion.ruta === r.ruta || (definicion.ruta === 'producto' && r.ruta === 'inventario');
    return h('a', { href: `#/${r.ruta}`, class: activa ? 'nav-enlace activo' : 'nav-enlace', 'aria-current': activa ? 'page' : null },
      icono(r.icono, 'nav-icono'),
      h('span', { class: 'nav-texto' }, r.titulo));
  });

  return h('div', { class: 'marco' },
    h('header', { class: 'barra' },
      h('a', { href: '#/panel', class: 'marca' },
        h('span', { class: 'logo-placa' }, h('img', { src: '/icons/icono.svg', alt: '', width: 26, height: 26 })),
        h('span', { class: 'marca-texto' }, h('strong', {}, 'SIGET'), h('small', {}, 'El Tornillo Maestro'))),
      h('div', { class: 'barra-usuario' },
        h('span', { class: 'avatar', 'aria-hidden': 'true' }, iniciales(estado.usuario.nombre)),
        h('span', { class: 'usuario-nombre' }, estado.usuario.nombre,
          h('small', { class: `rol rol-${estado.usuario.rol.toLowerCase()}` }, estado.usuario.rol === 'ADMINISTRADOR' ? 'Administrador' : 'Operador')),
        h('button', { class: 'btn btn-vidrio btn-celular', type: 'button', onclick: abrirEnCelular, title: 'Abrir SIGET en el celular con un código QR' }, icono('celular'), h('span', {}, 'Celular')),
        h('button', { class: 'btn btn-vidrio btn-salir', type: 'button', onclick: cerrarSesion, title: 'Cerrar sesión' }, icono('salir'), h('span', { class: 'btn-salir-texto' }, 'Salir')))),
    h('nav', { class: 'nav', 'aria-label': 'Secciones' }, enlaces),
    h('main', { class: 'contenido', id: 'contenido' }, contenido));
}

async function pintar() {
  if (!estado.usuario) {
    limpiar(raiz, vistaLogin({
      alEntrar: (usuario) => {
        estado.usuario = usuario;
        if (!location.hash || location.hash === '#/') ir('panel');
        pintar();
      },
    }));
    return;
  }

  const { nombre, parametro } = rutaActual();
  const esAdmin = estado.usuario.rol === 'ADMINISTRADOR';
  const definicion = RUTAS.find((r) => r.ruta === nombre && (!r.admin || esAdmin)) ?? RUTAS[0];
  document.title = `${definicion.titulo} · SIGET`;

  const contenedor = h('div', {}, cargando());
  limpiar(raiz, marco(definicion, contenedor));
  try {
    await definicion.vista(contenedor, { usuario: estado.usuario, esAdmin, parametro, ir, recargar: pintar });
  } catch (error) {
    if (error.estado !== 401) limpiar(contenedor, h('p', { class: 'form-error' }, error.message));
  }
  document.getElementById('contenido')?.focus?.();
}

window.addEventListener('hashchange', () => { if (estado.usuario) pintar(); });

// Indicador de conexión (útil al probar en el celular).
function marcarConexion() {
  document.body.classList.toggle('sin-conexion', !navigator.onLine);
}
window.addEventListener('online', marcarConexion);
window.addEventListener('offline', marcarConexion);

async function iniciar() {
  marcarConexion();
  try {
    const { usuario } = await api.yo();
    estado.usuario = usuario;
  } catch {
    estado.usuario = null;
  }
  pintar();
}

// PWA: registrar el service worker (requiere HTTPS o localhost).
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('Service worker no registrado:', e.message));
  });
}

iniciar();
