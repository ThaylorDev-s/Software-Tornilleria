// Cliente de la API REST. La sesión viaja en una cookie HttpOnly que JavaScript no puede leer.

export class ErrorApi extends Error {
  constructor(estado, mensaje, codigo) {
    super(mensaje);
    this.estado = estado;
    this.codigo = codigo;
  }
}

let alPerderSesion = () => {};
export function configurarApi({ sinSesion }) {
  alPerderSesion = sinSesion;
}

async function pedir(metodo, ruta, cuerpo) {
  let respuesta;
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method: metodo,
      credentials: 'same-origin',
      headers: cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new ErrorApi(0, 'Sin conexión con el servidor. Revise la red e intente de nuevo.', 'SIN_RED');
  }

  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    if (respuesta.status === 401 && ruta !== '/auth/login') alPerderSesion();
    throw new ErrorApi(respuesta.status, datos.error ?? `Error ${respuesta.status}`, datos.codigo);
  }
  return datos;
}

function consulta(parametros = {}) {
  const limpio = Object.entries(parametros).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return limpio.length ? `?${new URLSearchParams(limpio)}` : '';
}

export const api = {
  login: (usuario, contrasena) => pedir('POST', '/auth/login', { usuario, contrasena }),
  logout: () => pedir('POST', '/auth/logout', {}),
  yo: () => pedir('GET', '/auth/yo'),

  panel: () => pedir('GET', '/panel'),
  acceso: () => pedir('GET', '/acceso'),
  categorias: () => pedir('GET', '/categorias'),
  crearCategoria: (datos) => pedir('POST', '/categorias', datos),

  productos: (filtros) => pedir('GET', `/productos${consulta(filtros)}`),
  producto: (id) => pedir('GET', `/productos/${id}`),
  crearProducto: (datos) => pedir('POST', '/productos', datos),
  editarProducto: (id, datos) => pedir('PUT', `/productos/${id}`, datos),
  estadoProducto: (id, activo) => pedir('PATCH', `/productos/${id}/estado`, { activo }),

  movimientos: (filtros) => pedir('GET', `/movimientos${consulta(filtros)}`),
  registrarMovimiento: (datos) => pedir('POST', '/movimientos', datos),

  auditorias: () => pedir('GET', '/auditorias'),
  auditoria: (id) => pedir('GET', `/auditorias/${id}`),
  diferencias: (estado) => pedir('GET', `/auditorias/diferencias${consulta({ estado })}`),
  registrarConteo: (datos) => pedir('POST', '/auditorias', datos),
  ajustar: (detalleId, justificacion) => pedir('POST', `/auditorias/detalles/${detalleId}/ajuste`, { justificacion }),

  usuarios: () => pedir('GET', '/usuarios'),
  crearUsuario: (datos) => pedir('POST', '/usuarios', datos),
  editarUsuario: (id, datos) => pedir('PATCH', `/usuarios/${id}`, datos),

  bitacora: () => pedir('GET', '/bitacora'),
};
