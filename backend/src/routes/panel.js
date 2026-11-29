import { Router } from 'express';
import * as v from '../lib/validar.js';

// RF-06. Todos los indicadores se calculan en la base de datos en cada consulta.
export function rutasPanel(pool) {
  const router = Router();

  router.get('/', async (req, res) => {
    const indicadores = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM productos WHERE activo)::int                                   AS total_referencias,
        (SELECT COALESCE(SUM(existencia), 0) FROM productos WHERE activo)::int               AS total_unidades,
        (SELECT COUNT(*) FROM productos WHERE activo AND existencia = 0)::int                AS agotados,
        (SELECT COUNT(*) FROM productos
          WHERE activo AND existencia > 0 AND existencia <= stock_minimo)::int               AS existencias_bajas,
        (SELECT COUNT(*) FROM movimientos)::int                                              AS movimientos,
        (SELECT COUNT(*) FROM auditoria_detalles WHERE diferencia <> 0)::int                 AS diferencias_auditoria,
        (SELECT COUNT(*) FROM auditoria_detalles WHERE estado = 'PENDIENTE')::int            AS diferencias_pendientes,
        (SELECT COALESCE(SUM(existencia * precio_compra), 0) FROM productos WHERE activo)    AS valor_inventario`);

    const alertas = await pool.query(`
      SELECT id, codigo, nombre, existencia, stock_minimo,
             CASE WHEN existencia = 0 THEN 'AGOTADO' ELSE 'BAJO' END AS alerta
        FROM productos
       WHERE activo AND existencia <= stock_minimo
       ORDER BY existencia, codigo
       LIMIT 20`);

    const ultimos = await pool.query(`
      SELECT m.id, m.fecha, m.tipo, m.cantidad, m.existencia_resultante,
             p.codigo, p.nombre AS producto, u.nombre AS usuario_nombre
        FROM movimientos m
        JOIN productos p ON p.id = m.producto_id
        JOIN usuarios u ON u.id = m.usuario_id
       ORDER BY m.id DESC
       LIMIT 8`);

    res.json({
      indicadores: indicadores.rows[0],
      alertas: alertas.rows,
      ultimosMovimientos: ultimos.rows,
    });
  });

  return router;
}

export function rutasCategorias(pool) {
  const router = Router();
  router.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT c.id, c.nombre, c.descripcion, COUNT(p.id)::int AS productos
         FROM categorias c LEFT JOIN productos p ON p.categoria_id = c.id
        GROUP BY c.id ORDER BY c.nombre`,
    );
    res.json({ categorias: rows });
  });
  return router;
}

export function rutasCategoriasAdmin(pool) {
  const router = Router();
  router.post('/', async (req, res) => {
    const nombre = v.texto(req.body?.nombre, 'nombre', { min: 3, max: 50 });
    const descripcion = v.texto(req.body?.descripcion, 'descripción', { max: 200, opcional: true });
    const { rows } = await pool.query(
      'INSERT INTO categorias (nombre, descripcion) VALUES ($1, $2) RETURNING id, nombre, descripcion',
      [nombre, descripcion],
    );
    res.status(201).json({ categoria: rows[0] });
  });
  return router;
}

export function rutasBitacora(pool) {
  const router = Router();
  router.get('/', async (req, res) => {
    const limite = v.entero(req.query.limite ?? 200, 'límite', { min: 1, max: 1000 });
    const { rows } = await pool.query(
      `SELECT b.id, b.fecha, b.tipo, b.detalle, b.ip, b.usuario_intentado,
              u.usuario, u.nombre AS usuario_nombre
         FROM bitacora b LEFT JOIN usuarios u ON u.id = b.usuario_id
        ORDER BY b.id DESC
        LIMIT ${limite}`,
    );
    res.json({ eventos: rows });
  });
  return router;
}
