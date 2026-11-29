// Utilidades de interfaz. Todo el texto se inserta con textContent (nunca innerHTML),
// así un nombre de producto malicioso no puede ejecutar código (XSS).

export function h(etiqueta, atributos = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos ?? {})) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (clave.startsWith('on') && typeof valor === 'function') {
      el.addEventListener(clave.slice(2).toLowerCase(), valor);
    } else if (clave === 'class') {
      el.className = valor;
    } else if (clave === 'dataset') {
      Object.assign(el.dataset, valor);
    } else if (valor === true) {
      el.setAttribute(clave, '');
    } else {
      el.setAttribute(clave, String(valor));
    }
  }
  agregar(el, hijos);
  return el;
}

function agregar(el, hijos) {
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
}

export function limpiar(el, ...hijos) {
  el.replaceChildren();
  agregar(el, hijos);
  return el;
}

const fmtNumero = new Intl.NumberFormat('es-CO');
const fmtDinero = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const fmtFecha = new Intl.DateTimeFormat('es-CO', { dateStyle: 'short', timeStyle: 'short' });

export const numero = (n) => fmtNumero.format(n ?? 0);
export const dinero = (n) => fmtDinero.format(n ?? 0);
export const fecha = (f) => (f ? fmtFecha.format(new Date(f)) : '');

export const ETIQUETA_TIPO = {
  ENTRADA: 'Entrada',
  SALIDA: 'Salida',
  AJUSTE_ENTRADA: 'Ajuste +',
  AJUSTE_SALIDA: 'Ajuste −',
};

export function chipTipo(tipo) {
  const clase = tipo.includes('ENTRADA') ? 'chip chip-entrada' : 'chip chip-salida';
  return h('span', { class: clase }, ETIQUETA_TIPO[tipo] ?? tipo);
}

export function chipAlerta(alerta) {
  const texto = { AGOTADO: 'Agotado', BAJO: 'Stock bajo', OK: 'Disponible' }[alerta] ?? alerta;
  return h('span', { class: `chip chip-${(alerta ?? '').toLowerCase()}` }, texto);
}

export function signo(tipo, cantidad) {
  return `${tipo.includes('ENTRADA') ? '+' : '−'}${numero(cantidad)}`;
}

// Aviso flotante breve.
export function aviso(mensaje, tipo = 'ok') {
  const zona = document.getElementById('avisos');
  const el = h('div', { class: `aviso aviso-${tipo}`, role: tipo === 'error' ? 'alert' : 'status' }, mensaje);
  zona.append(el);
  setTimeout(() => el.classList.add('saliendo'), 3800);
  setTimeout(() => el.remove(), 4300);
}

// Ventana modal con un formulario. Devuelve una promesa con el resultado de alEnviar.
export function modal(titulo, contenido, { textoBoton = 'Guardar', alEnviar, peligro = false } = {}) {
  return new Promise((resolver) => {
    const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
    const boton = h('button', { type: 'submit', class: peligro ? 'btn btn-peligro' : 'btn btn-primario' }, textoBoton);
    const cerrar = (valor) => { fondo.remove(); resolver(valor); };
    const form = h('form', {
      class: 'modal',
      onsubmit: async (e) => {
        e.preventDefault();
        error.hidden = true;
        boton.disabled = true;
        try {
          const resultado = await alEnviar(new FormData(form), form);
          cerrar(resultado ?? true);
        } catch (err) {
          error.textContent = err.message;
          error.hidden = false;
          boton.disabled = false;
        }
      },
    },
    h('header', { class: 'modal-cabecera' },
      h('h2', {}, titulo),
      h('button', { type: 'button', class: 'btn-icono', 'aria-label': 'Cerrar', onclick: () => cerrar(null) }, '×')),
    h('div', { class: 'modal-cuerpo' }, contenido, error),
    h('footer', { class: 'modal-pie' },
      h('button', { type: 'button', class: 'btn', onclick: () => cerrar(null) }, 'Cancelar'),
      boton));
    const fondo = h('div', { class: 'modal-fondo', onclick: (e) => { if (e.target === fondo) cerrar(null); } }, form);
    fondo.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(null); });
    document.body.append(fondo);
    form.querySelector('input, select, textarea')?.focus();
  });
}

// Ventana informativa (sin formulario), con botón Cerrar.
export function ventana(titulo, contenido) {
  const cerrar = () => fondo.remove();
  const caja = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo },
    h('header', { class: 'modal-cabecera' },
      h('h2', {}, titulo),
      h('button', { type: 'button', class: 'btn-icono', 'aria-label': 'Cerrar', onclick: cerrar }, '×')),
    h('div', { class: 'modal-cuerpo' }, contenido),
    h('footer', { class: 'modal-pie' }, h('button', { type: 'button', class: 'btn btn-primario', onclick: cerrar }, 'Cerrar')));
  const fondo = h('div', { class: 'modal-fondo', onclick: (e) => { if (e.target === fondo) cerrar(); } }, caja);
  fondo.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
  document.body.append(fondo);
  caja.querySelector('button')?.focus();
}

// Imagen a partir de un SVG generado por el servidor (como data URL: no se inserta HTML).
export function imagenSvg(svg, alt, clase) {
  return h('img', { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, alt, class: clase });
}

// Campo de formulario con etiqueta.
export function campo(etiqueta, control, ayuda) {
  return h('label', { class: 'campo' },
    h('span', { class: 'campo-etiqueta' }, etiqueta),
    control,
    ayuda ? h('small', { class: 'campo-ayuda' }, ayuda) : null);
}

export function vacio(texto) {
  return h('p', { class: 'vacio' }, texto);
}

export function cargando() {
  return h('p', { class: 'cargando' }, 'Cargando…');
}

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
