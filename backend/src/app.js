import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import helmet from 'helmet';

import { ErrorHttp } from './lib/errores.js';
import { ROLES, requiereRol, requiereSesion } from './lib/auth.js';
import { rutasAuth } from './routes/auth.js';
import { rutasUsuarios } from './routes/usuarios.js';
import { rutasProductosAdmin, rutasProductosLectura } from './routes/productos.js';
import { rutasMovimientos } from './routes/movimientos.js';
import { rutasAjustes, rutasAuditorias } from './routes/auditorias.js';
import { rutasBitacora, rutasCategorias, rutasCategoriasAdmin, rutasPanel } from './routes/panel.js';
import { rutasAcceso } from './routes/acceso.js';

const DIR_FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend');

export function crearApp({ pool, config }) {
  const app = express();
  app.disable('x-powered-by');

  // Detrás de Nginx: req.ip toma la IP real desde X-Forwarded-For (un solo salto).
  if (config.confiarProxy) app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
  }));

  app.use('/api', express.json({ limit: '100kb' }));

  // Protección CSRF: toda petición que modifica datos debe ser JSON.
  // Un formulario de otro sitio no puede enviar application/json sin permiso CORS.
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.is('application/json')) {
      return next(new ErrorHttp(415, 'Las peticiones deben enviarse como JSON', 'TIPO_NO_SOPORTADO'));
    }
    next();
  });

  // Sesiones guardadas en PostgreSQL: sobreviven a reinicios del backend.
  const PgStore = connectPgSimple(session);
  app.use('/api', session({
    store: new PgStore({ pool, tableName: 'sesiones', pruneSessionInterval: 15 * 60 }),
    name: 'siget.sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSegura,
      maxAge: config.horasSesion * 60 * 60 * 1000,
    },
  }));

  // Las respuestas de la API nunca se guardan en caché (datos de inventario vivos).
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Estado del servicio (lo usan Nginx, el script de diagnóstico y la sustentación).
  app.get('/api/salud', async (req, res) => {
    const inicio = Date.now();
    await pool.query('SELECT 1');
    res.json({
      estado: 'ok',
      baseDatos: 'ok',
      latenciaBdMs: Date.now() - inicio,
      pid: process.pid,
      activoDesdeSeg: Math.round(process.uptime()),
      memoriaMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      node: process.version,
    });
  });

  const sesion = requiereSesion(pool);
  const soloAdmin = requiereRol(pool, ROLES.ADMINISTRADOR);

  app.use('/api/auth', rutasAuth(pool));
  app.use('/api/panel', sesion, rutasPanel(pool));
  app.use('/api/acceso', sesion, rutasAcceso());
  app.use('/api/categorias', sesion, rutasCategorias(pool));
  app.use('/api/categorias', sesion, soloAdmin, rutasCategoriasAdmin(pool));
  app.use('/api/productos', sesion, rutasProductosLectura(pool));
  app.use('/api/productos', sesion, soloAdmin, rutasProductosAdmin(pool));
  app.use('/api/movimientos', sesion, rutasMovimientos(pool));
  app.use('/api/auditorias/detalles', sesion, soloAdmin, rutasAjustes(pool));
  app.use('/api/auditorias', sesion, rutasAuditorias(pool));
  app.use('/api/usuarios', sesion, soloAdmin, rutasUsuarios(pool));
  app.use('/api/bitacora', sesion, soloAdmin, rutasBitacora(pool));

  app.use('/api', (req, res, next) => next(new ErrorHttp(404, 'Ruta no encontrada', 'NO_ENCONTRADO')));

  // En desarrollo Express sirve el frontend. En producción lo hace Nginx.
  if (config.servirFrontend) {
    app.use(express.static(DIR_FRONTEND, { index: 'index.html' }));
  }

  // Manejador central de errores: mensajes claros al usuario, detalles solo en el log.
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error instanceof ErrorHttp) {
      return res.status(error.estado).json({ error: error.message, codigo: error.codigo });
    }
    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'JSON mal formado', codigo: 'JSON_INVALIDO' });
    }
    if (error?.code === '23505') {
      const campo = /codigo/.test(error.constraint ?? '') ? 'código'
        : /usuario/.test(error.constraint ?? '') ? 'usuario'
          : /nombre/.test(error.constraint ?? '') ? 'nombre' : 'valor';
      return res.status(409).json({ error: `Ya existe un registro con ese ${campo}`, codigo: 'DUPLICADO' });
    }
    if (error?.code === '23503') {
      return res.status(422).json({ error: 'Referencia inexistente (categoría, producto o usuario)', codigo: 'REFERENCIA_INVALIDA' });
    }
    if (error?.code === '23514') {
      return res.status(422).json({ error: 'Los datos violan una regla del inventario', codigo: 'REGLA_VIOLADA' });
    }
    if (error?.code === 'P0001') {
      return res.status(409).json({ error: error.message, codigo: 'REGLA_BD' });
    }
    console.error('[error]', req.method, req.originalUrl, error);
    res.status(500).json({ error: 'Error interno del servidor', codigo: 'ERROR_INTERNO' });
  });

  return app;
}
