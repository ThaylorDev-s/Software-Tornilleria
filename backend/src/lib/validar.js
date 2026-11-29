import { invalido } from './errores.js';

// Validaciones de entrada. Todo dato del cliente se revisa aquí antes de llegar a SQL
// (y además la base de datos tiene sus propias restricciones CHECK).

export function texto(valor, campo, { min = 1, max = 200, opcional = false } = {}) {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    throw invalido(`El campo "${campo}" es obligatorio`);
  }
  if (typeof valor !== 'string') throw invalido(`El campo "${campo}" debe ser texto`);
  const limpio = valor.trim();
  if (limpio.length < min) throw invalido(`El campo "${campo}" debe tener al menos ${min} caracteres`);
  if (limpio.length > max) throw invalido(`El campo "${campo}" admite máximo ${max} caracteres`);
  return limpio;
}

export function entero(valor, campo, { min = 0, max = 1_000_000, opcional = false } = {}) {
  if (valor === undefined || valor === null || valor === '') {
    if (opcional) return null;
    throw invalido(`El campo "${campo}" es obligatorio`);
  }
  const numero = typeof valor === 'string' ? Number(valor) : valor;
  if (typeof numero !== 'number' || !Number.isInteger(numero)) {
    throw invalido(`El campo "${campo}" debe ser un número entero`);
  }
  if (numero < min) throw invalido(`El campo "${campo}" debe ser mayor o igual a ${min}`);
  if (numero > max) throw invalido(`El campo "${campo}" debe ser menor o igual a ${max}`);
  return numero;
}

export function dinero(valor, campo) {
  const numero = typeof valor === 'string' ? Number(valor) : valor;
  if (typeof numero !== 'number' || !Number.isFinite(numero) || numero < 0 || numero > 1e9) {
    throw invalido(`El campo "${campo}" debe ser un valor mayor o igual a 0`);
  }
  return Math.round(numero * 100) / 100;
}

export function booleano(valor, campo) {
  if (typeof valor !== 'boolean') throw invalido(`El campo "${campo}" debe ser verdadero o falso`);
  return valor;
}

export function opcion(valor, campo, opciones) {
  if (!opciones.includes(valor)) {
    throw invalido(`El campo "${campo}" debe ser uno de: ${opciones.join(', ')}`);
  }
  return valor;
}

export function id(valor, campo = 'id') {
  return entero(valor, campo, { min: 1, max: 2_147_483_647 });
}

export function codigoProducto(valor) {
  const limpio = texto(valor, 'código', { min: 3, max: 20 }).toUpperCase();
  if (!/^[A-Z0-9-]{3,20}$/.test(limpio)) {
    throw invalido('El código solo admite letras, números y guiones (ej. TOR-001)');
  }
  return limpio;
}

export function nombreUsuario(valor) {
  const limpio = texto(valor, 'usuario', { min: 3, max: 40 }).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(limpio)) {
    throw invalido('El usuario solo admite minúsculas, números, punto, guion y guion bajo');
  }
  return limpio;
}

export function contrasena(valor) {
  if (typeof valor !== 'string') throw invalido('La contraseña es obligatoria');
  if (valor.length < 8 || valor.length > 72) {
    throw invalido('La contraseña debe tener entre 8 y 72 caracteres');
  }
  if (!/[A-Za-z]/.test(valor) || !/[0-9]/.test(valor)) {
    throw invalido('La contraseña debe combinar letras y números');
  }
  return valor;
}

export function fecha(valor, campo) {
  if (valor === undefined || valor === '') return null;
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor) || Number.isNaN(Date.parse(valor))) {
    throw invalido(`El campo "${campo}" debe tener formato AAAA-MM-DD`);
  }
  return valor;
}
