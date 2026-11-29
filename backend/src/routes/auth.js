import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ErrorHttp } from '../lib/errores.js';
import { registrarEvento } from '../lib/bitacora.js';
import { HASH_RELLENO, buscarUsuarioSesion, requiereSesion, verificarContrasena } from '../lib/auth.js';

export function rutasAuth(pool) {
  const router = Router();

  // Máximo 10 intentos de inicio de sesión cada 15 minutos por IP.
  const limiteLogin = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: async (req, res) => {
      await registrarEvento(pool, req, 'LOGIN_BLOQUEADO', {}, { usuarioIntentado: String(req.body?.usuario ?? '').slice(0, 60) });
      res.status(429).json({ error: 'Demasiados intentos. Espere 15 minutos.', codigo: 'DEMASIADOS_INTENTOS' });
    },
  });

  router.post('/login', limiteLogin, async (req, res) => {
    const usuario = typeof req.body?.usuario === 'string' ? req.body.usuario.trim().toLowerCase() : '';
    const contrasena = typeof req.body?.contrasena === 'string' ? req.body.contrasena : '';
    if (!usuario || !contrasena) {
      throw new ErrorHttp(422, 'Usuario y contraseña son obligatorios', 'DATOS_INVALIDOS');
    }

    const { rows } = await pool.query(
      'SELECT id, password_hash, activo FROM usuarios WHERE usuario = $1',
      [usuario.slice(0, 40)],
    );
    const fila = rows[0];
    const coincide = await verificarContrasena(contrasena, fila?.password_hash ?? HASH_RELLENO);

    if (!fila || !coincide || !fila.activo) {
      await registrarEvento(pool, req, 'LOGIN_FALLIDO', { motivo: fila && coincide ? 'usuario inactivo' : 'credenciales' }, {
        usuarioId: fila?.id ?? null,
        usuarioIntentado: usuario.slice(0, 60),
      });
      // Mensaje genérico: no revela si el usuario existe.
      throw new ErrorHttp(401, 'Usuario o contraseña incorrectos', 'CREDENCIALES');
    }

    // Nueva sesión tras autenticarse (evita fijación de sesión).
    await new Promise((resolver, rechazar) => req.session.regenerate((e) => (e ? rechazar(e) : resolver())));
    req.session.usuarioId = fila.id;
    await new Promise((resolver, rechazar) => req.session.save((e) => (e ? rechazar(e) : resolver())));

    const datos = await buscarUsuarioSesion(pool, fila.id);
    await registrarEvento(pool, req, 'LOGIN_OK', {}, { usuarioId: fila.id });
    res.json({ usuario: datos });
  });

  router.post('/logout', async (req, res) => {
    const usuarioId = req.session?.usuarioId;
    if (usuarioId) await registrarEvento(pool, req, 'LOGOUT', {}, { usuarioId });
    await new Promise((resolver) => req.session.destroy(() => resolver()));
    res.clearCookie('siget.sid');
    res.json({ ok: true });
  });

  router.get('/yo', requiereSesion(pool), (req, res) => {
    res.json({ usuario: req.usuario });
  });

  return router;
}
