import bcrypt from 'bcryptjs';
import { ErrorHttp } from './errores.js';
import { registrarEvento } from './bitacora.js';

// Costo 12: ~250 ms por verificación; hace muy lento un ataque de fuerza bruta.
const COSTO_BCRYPT = 12;

export const ROLES = Object.freeze({ ADMINISTRADOR: 'ADMINISTRADOR', OPERADOR: 'OPERADOR' });

export function hashContrasena(contrasena) {
  return bcrypt.hash(contrasena, COSTO_BCRYPT);
}

export function verificarContrasena(contrasena, hash) {
  return bcrypt.compare(contrasena, hash);
}

// Hash de relleno: si el usuario no existe igual se hace una comparación bcrypt,
// para que el tiempo de respuesta no revele qué usuarios existen.
export const HASH_RELLENO = bcrypt.hashSync('relleno-no-es-una-clave-1', COSTO_BCRYPT);

export async function buscarUsuarioSesion(db, id) {
  const { rows } = await db.query(
    `SELECT u.id, u.usuario, u.nombre, u.activo, r.nombre AS rol
       FROM usuarios u JOIN roles r ON r.id = u.rol_id
      WHERE u.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// Exige sesión iniciada. El usuario se relee de la BD en cada petición:
// si un administrador lo desactiva o le cambia el rol, aplica de inmediato.
export function requiereSesion(pool) {
  return async (req, res, next) => {
    const id = req.session?.usuarioId;
    if (!id) return next(new ErrorHttp(401, 'Debe iniciar sesión', 'SIN_SESION'));
    const usuario = await buscarUsuarioSesion(pool, id);
    if (!usuario || !usuario.activo) {
      await new Promise((resolver) => req.session.destroy(() => resolver()));
      return next(new ErrorHttp(401, 'La sesión ya no es válida', 'SIN_SESION'));
    }
    req.usuario = usuario;
    next();
  };
}

// Exige un rol concreto. Los intentos denegados quedan en la bitácora.
export function requiereRol(pool, rol) {
  return async (req, res, next) => {
    if (req.usuario?.rol === rol) return next();
    await registrarEvento(pool, req, 'ACCESO_DENEGADO', {
      metodo: req.method,
      ruta: req.originalUrl,
      rolRequerido: rol,
      rolUsuario: req.usuario?.rol,
    });
    next(new ErrorHttp(403, `Acción reservada al rol ${rol}`, 'PROHIBIDO'));
  };
}
