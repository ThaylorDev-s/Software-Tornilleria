import { Router } from 'express';
import * as v from '../lib/validar.js';
import { ErrorHttp, noEncontrado } from '../lib/errores.js';
import { registrarEvento } from '../lib/bitacora.js';
import { ROLES, hashContrasena } from '../lib/auth.js';

// Registro y administración de usuarios. Solo el ADMINISTRADOR entra aquí
// (el control de rol se aplica al montar el router en app.js).
export function rutasUsuarios(pool) {
  const router = Router();

  router.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT u.id, u.usuario, u.nombre, r.nombre AS rol, u.activo, u.creado_en
         FROM usuarios u JOIN roles r ON r.id = u.rol_id
        ORDER BY u.activo DESC, u.nombre`,
    );
    res.json({ usuarios: rows });
  });

  // RF-01: registro de usuarios.
  router.post('/', async (req, res) => {
    const usuario = v.nombreUsuario(req.body?.usuario);
    const nombre = v.texto(req.body?.nombre, 'nombre', { min: 3, max: 100 });
    const contrasena = v.contrasena(req.body?.contrasena);
    const rol = v.opcion(req.body?.rol, 'rol', Object.values(ROLES));

    const hash = await hashContrasena(contrasena);
    const { rows } = await pool.query(
      `INSERT INTO usuarios (usuario, nombre, password_hash, rol_id)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE nombre = $4))
       RETURNING id, usuario, nombre, activo`,
      [usuario, nombre, hash, rol],
    );
    await registrarEvento(pool, req, 'USUARIO_CREADO', { id: rows[0].id, usuario, rol });
    res.status(201).json({ usuario: { ...rows[0], rol } });
  });

  // Cambiar rol, activar/desactivar o restablecer contraseña.
  router.patch('/:id', async (req, res) => {
    const id = v.id(req.params.id);
    const cambios = {};
    if (req.body?.rol !== undefined) cambios.rol = v.opcion(req.body.rol, 'rol', Object.values(ROLES));
    if (req.body?.activo !== undefined) cambios.activo = v.booleano(req.body.activo, 'activo');
    if (req.body?.contrasena !== undefined) cambios.contrasena = v.contrasena(req.body.contrasena);
    if (!Object.keys(cambios).length) throw new ErrorHttp(422, 'No hay cambios para aplicar', 'DATOS_INVALIDOS');

    if (id === req.usuario.id && (cambios.activo === false || (cambios.rol && cambios.rol !== ROLES.ADMINISTRADOR))) {
      throw new ErrorHttp(409, 'No puede desactivarse ni quitarse el rol de administrador a sí mismo', 'AUTOPROTECCION');
    }

    const hash = cambios.contrasena ? await hashContrasena(cambios.contrasena) : null;
    const { rows } = await pool.query(
      `UPDATE usuarios SET
         rol_id = COALESCE((SELECT id FROM roles WHERE nombre = $2), rol_id),
         activo = COALESCE($3, activo),
         password_hash = COALESCE($4, password_hash),
         actualizado_en = now()
       WHERE id = $1
       RETURNING id`,
      [id, cambios.rol ?? null, cambios.activo ?? null, hash],
    );
    if (!rows[0]) throw noEncontrado('Usuario');

    await registrarEvento(pool, req, 'USUARIO_MODIFICADO', {
      id,
      rol: cambios.rol,
      activo: cambios.activo,
      contrasenaRestablecida: Boolean(hash),
    });
    res.json({ ok: true });
  });

  return router;
}
