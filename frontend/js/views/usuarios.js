import { api } from '../api.js';
import { aviso, campo, fecha, h, limpiar, modal } from '../ui.js';

export async function vistaUsuarios(contenedor, { usuario: yo, recargar }) {
  const { usuarios } = await api.usuarios();

  const registrar = async () => {
    const creado = await modal('Registrar usuario', h('div', { class: 'rejilla-form' },
      campo('Nombre completo', h('input', { name: 'nombre', required: true, minlength: 3, maxlength: 100 })),
      campo('Usuario', h('input', { name: 'usuario', required: true, pattern: '[a-z0-9._\\-]{3,40}', maxlength: 40, autocapitalize: 'none' }),
        'Minúsculas, números, punto o guion.'),
      campo('Rol', h('select', { name: 'rol' },
        h('option', { value: 'OPERADOR' }, 'Operador'),
        h('option', { value: 'ADMINISTRADOR' }, 'Administrador'))),
      campo('Contraseña inicial', h('input', { name: 'contrasena', type: 'password', required: true, minlength: 8, maxlength: 72, autocomplete: 'new-password' }),
        'Mínimo 8 caracteres, con letras y números.')),
    {
      textoBoton: 'Registrar',
      alEnviar: (d) => api.crearUsuario({
        nombre: d.get('nombre'), usuario: d.get('usuario'), rol: d.get('rol'), contrasena: d.get('contrasena'),
      }),
    });
    if (creado) { aviso('Usuario registrado'); recargar(); }
  };

  const restablecer = async (u) => {
    const ok = await modal(`Nueva contraseña para ${u.usuario}`,
      campo('Contraseña', h('input', { name: 'contrasena', type: 'password', required: true, minlength: 8, maxlength: 72, autocomplete: 'new-password' })),
      { textoBoton: 'Restablecer', alEnviar: (d) => api.editarUsuario(u.id, { contrasena: d.get('contrasena') }) });
    if (ok) aviso('Contraseña restablecida');
  };

  const cambiar = async (u, cambios, mensaje) => {
    try {
      await api.editarUsuario(u.id, cambios);
      aviso(mensaje);
      recargar();
    } catch (e) {
      aviso(e.message, 'error');
    }
  };

  limpiar(contenedor,
    h('div', { class: 'encabezado encabezado-acciones' },
      h('div', {}, h('h1', {}, 'Usuarios'), h('p', { class: 'sub' }, 'Registro de usuarios y asignación de roles')),
      h('button', { class: 'btn btn-primario', type: 'button', onclick: registrar }, '+ Registrar usuario')),
    h('section', { class: 'tarjeta' },
      h('table', { class: 'tabla tabla-tarjetas' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Nombre'), h('th', {}, 'Usuario'), h('th', {}, 'Rol'), h('th', {}, 'Estado'), h('th', {}, 'Creado'), h('th', {}, 'Acciones'))),
        h('tbody', {}, usuarios.map((u) => {
          const soyYo = u.id === yo.id;
          return h('tr', { class: u.activo ? '' : 'inactivo' },
            h('td', { 'data-etiqueta': 'Nombre' }, u.nombre, soyYo ? h('small', { class: 'tenue' }, ' (usted)') : null),
            h('td', { 'data-etiqueta': 'Usuario' }, h('code', {}, u.usuario)),
            h('td', { 'data-etiqueta': 'Rol' }, h('span', { class: `rol rol-${u.rol.toLowerCase()}` }, u.rol === 'ADMINISTRADOR' ? 'Administrador' : 'Operador')),
            h('td', { 'data-etiqueta': 'Estado' }, u.activo ? 'Activo' : 'Inactivo'),
            h('td', { 'data-etiqueta': 'Creado' }, fecha(u.creado_en)),
            h('td', { 'data-etiqueta': 'Acciones' }, h('div', { class: 'acciones' },
              soyYo ? null : h('button', {
                class: 'btn btn-chico', type: 'button',
                onclick: () => cambiar(u, { rol: u.rol === 'ADMINISTRADOR' ? 'OPERADOR' : 'ADMINISTRADOR' }, 'Rol actualizado'),
              }, u.rol === 'ADMINISTRADOR' ? 'Hacer operador' : 'Hacer administrador'),
              soyYo ? null : h('button', {
                class: 'btn btn-chico', type: 'button',
                onclick: () => cambiar(u, { activo: !u.activo }, u.activo ? 'Usuario desactivado' : 'Usuario activado'),
              }, u.activo ? 'Desactivar' : 'Activar'),
              h('button', { class: 'btn btn-chico', type: 'button', onclick: () => restablecer(u) }, 'Contraseña'))));
        })))));
}
