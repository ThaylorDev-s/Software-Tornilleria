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

// Íconos de línea (trazos estilo Lucide, licencia ISC). Se dibujan como SVG, sin innerHTML.
const SVG = 'http://www.w3.org/2000/svg';
const ICONOS = {
  panel: [['rect', { x: 3, y: 3, width: 7, height: 9, rx: 1.5 }], ['rect', { x: 14, y: 3, width: 7, height: 5, rx: 1.5 }], ['rect', { x: 14, y: 12, width: 7, height: 9, rx: 1.5 }], ['rect', { x: 3, y: 16, width: 7, height: 5, rx: 1.5 }]],
  inventario: [['path', { d: 'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z' }], ['path', { d: 'M12 22V12' }], ['path', { d: 'm3.3 7 7.7 4.73a2 2 0 0 0 2 0L20.7 7' }]],
  movimientos: [['path', { d: 'M8 3 4 7l4 4' }], ['path', { d: 'M4 7h16' }], ['path', { d: 'm16 21 4-4-4-4' }], ['path', { d: 'M20 17H4' }]],
  auditoria: [['rect', { x: 8, y: 2, width: 8, height: 4, rx: 1 }], ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2' }], ['path', { d: 'm9 14 2 2 4-4' }]],
  usuarios: [['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }], ['circle', { cx: 9, cy: 7, r: 4 }], ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }], ['path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }]],
  bitacora: [['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }], ['path', { d: 'm9 12 2 2 4-4' }]],
  celular: [['rect', { x: 5, y: 2, width: 14, height: 20, rx: 2 }], ['path', { d: 'M12 18h.01' }]],
  salir: [['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }], ['path', { d: 'm16 17 5-5-5-5' }], ['path', { d: 'M21 12H9' }]],
  mas: [['path', { d: 'M12 5v14' }], ['path', { d: 'M5 12h14' }]],
};

export function icono(nombre, clase = 'icono') {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: clase })) {
    svg.setAttribute(k, String(v));
  }
  for (const [etiqueta, atributos] of ICONOS[nombre] ?? []) {
    const el = document.createElementNS(SVG, etiqueta);
    for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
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
