import { api } from '../api.js';
import { campo, h } from '../ui.js';

export function vistaLogin({ alEntrar }) {
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const boton = h('button', { type: 'submit', class: 'btn btn-primario btn-bloque' }, 'Ingresar');

  const form = h('form', {
    class: 'login-form',
    onsubmit: async (e) => {
      e.preventDefault();
      error.hidden = true;
      boton.disabled = true;
      boton.textContent = 'Verificando…';
      const datos = new FormData(form);
      try {
        const { usuario } = await api.login(String(datos.get('usuario')), String(datos.get('contrasena')));
        alEntrar(usuario);
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        boton.disabled = false;
        boton.textContent = 'Ingresar';
        form.querySelector('[name=contrasena]').value = '';
      }
    },
  },
  campo('Usuario', h('input', { name: 'usuario', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, maxlength: 40 })),
  campo('Contraseña', h('input', { name: 'contrasena', type: 'password', autocomplete: 'current-password', required: true, maxlength: 72 })),
  error,
  boton);

  setTimeout(() => form.querySelector('[name=usuario]').focus(), 0);

  return h('div', { class: 'login' },
    h('section', { class: 'login-tarjeta' },
      h('div', { class: 'franja-precaucion', 'aria-hidden': 'true' }),
      h('div', { class: 'login-marca' },
        h('span', { class: 'logo-placa logo-grande' }, h('img', { src: '/icons/icono.svg', alt: '', width: 40, height: 40 })),
        h('div', {},
          h('h1', {}, 'SIGET'),
          h('p', {}, 'Sistema Integral de Gestión de Existencias y Trazabilidad'))),
      h('p', { class: 'login-empresa' }, 'Tornillería El Tornillo Maestro'),
      form,
      h('p', { class: 'login-nota' }, 'Acceso solo para personal autorizado. Cada acción queda registrada a su nombre.')));
}
