import { Router } from 'express';
import * as v from '../lib/validar.js';
import { transaccion } from '../db.js';
import { ErrorHttp, invalido, noEncontrado } from '../lib/errores.js';
import { registrarEvento } from '../lib/bitacora.js';
import { registrarMovimiento } from '../services/inventario.js';

const SELECT_DETALLE = `
  SELECT d.id, d.auditoria_id, d.producto_id, p.codigo, p.nombre AS producto,
         d.existencia_sistema, d.conteo_fisico, d.diferencia, d.observacion, d.estado,
         d.ajustado_en, d.justificacion_ajuste, ua.nombre AS ajustado_por,
         a.fecha, uc.nombre AS contado_por, p.existencia AS existencia_actual
    FROM auditoria_detalles d
    JOIN auditorias a ON a.id = d.auditoria_id
    JOIN productos p ON p.id = d.producto_id
    JOIN usuarios uc ON uc.id = a.usuario_id
    LEFT JOIN usuarios ua ON ua.id = d.ajustado_por`;

// RF-05. Auditoría física.
export function rutasAuditorias(pool) {
  const router = Router();

  router.get('/', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT a.id, a.fecha, a.observacion, u.nombre AS usuario,
              COUNT(d.id)::int AS productos_contados,
              COUNT(d.id) FILTER (WHERE d.diferencia <> 0)::int AS con_diferencia,
              COUNT(d.id) FILTER (WHERE d.estado = 'PENDIENTE')::int AS pendientes
         FROM auditorias a
         JOIN usuarios u ON u.id = a.usuario_id
         LEFT JOIN auditoria_detalles d ON d.auditoria_id = a.id
        GROUP BY a.id, u.nombre
        ORDER BY a.id DESC
        LIMIT 200`,
    );
    res.json({ auditorias: rows });
  });

  // Diferencias registradas (por defecto las pendientes de ajuste).
  router.get('/diferencias', async (req, res) => {
    const estado = v.opcion(req.query.estado ?? 'PENDIENTE', 'estado', ['PENDIENTE', 'AJUSTADO', 'TODAS']);
    const where = estado === 'TODAS' ? 'WHERE d.diferencia <> 0' : 'WHERE d.estado = $1';
    const { rows } = await pool.query(
      `${SELECT_DETALLE} ${where} ORDER BY d.id DESC LIMIT 300`,
      estado === 'TODAS' ? [] : [estado],
    );
    res.json({ diferencias: rows });
  });

  router.get('/:id', async (req, res) => {
    const id = v.id(req.params.id);
    const cabecera = await pool.query(
      `SELECT a.id, a.fecha, a.observacion, u.nombre AS usuario
         FROM auditorias a JOIN usuarios u ON u.id = a.usuario_id WHERE a.id = $1`,
      [id],
    );
    if (!cabecera.rows[0]) throw noEncontrado('Auditoría');
    const detalles = await pool.query(`${SELECT_DETALLE} WHERE d.auditoria_id = $1 ORDER BY p.codigo`, [id]);
    res.json({ auditoria: { ...cabecera.rows[0], detalles: detalles.rows } });
  });

  // Registrar un conteo físico. Compara contra el sistema y documenta la diferencia,
  // pero NO modifica la existencia (el ajuste es un paso aparte del administrador).
  router.post('/', async (req, res) => {
    const observacion = v.texto(req.body?.observacion, 'observación', { max: 300, opcional: true });
    const conteos = req.body?.conteos;
    if (!Array.isArray(conteos) || conteos.length === 0) throw invalido('Debe registrar al menos un conteo');
    if (conteos.length > 200) throw invalido('Máximo 200 productos por conteo');

    const lineas = conteos.map((c, i) => ({
      productoId: v.id(c?.producto_id, `producto (línea ${i + 1})`),
      conteo: v.entero(c?.conteo_fisico, `conteo físico (línea ${i + 1})`, { min: 0 }),
      observacion: v.texto(c?.observacion, `observación (línea ${i + 1})`, { max: 300, opcional: true }),
    }));
    const ids = new Set(lineas.map((l) => l.productoId));
    if (ids.size !== lineas.length) throw invalido('Un producto aparece repetido en el conteo');

    const auditoria = await transaccion(pool, async (cliente) => {
      const cab = await cliente.query(
        'INSERT INTO auditorias (usuario_id, observacion) VALUES ($1, $2) RETURNING id, fecha',
        [req.usuario.id, observacion],
      );
      const auditoriaId = cab.rows[0].id;
      for (const linea of lineas) {
        // FOR SHARE: la existencia comparada no cambia mientras se registra el conteo.
        const prod = await cliente.query('SELECT existencia FROM productos WHERE id = $1 FOR SHARE', [linea.productoId]);
        if (!prod.rows[0]) throw noEncontrado(`Producto ${linea.productoId}`);
        const sistema = prod.rows[0].existencia;
        await cliente.query(
          `INSERT INTO auditoria_detalles
             (auditoria_id, producto_id, existencia_sistema, conteo_fisico, observacion, estado)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [auditoriaId, linea.productoId, sistema, linea.conteo, linea.observacion,
            sistema === linea.conteo ? 'SIN_DIFERENCIA' : 'PENDIENTE'],
        );
      }
      return cab.rows[0];
    });

    await registrarEvento(pool, req, 'CONTEO_REGISTRADO', { auditoriaId: auditoria.id, productos: lineas.length });
    const detalles = await pool.query(`${SELECT_DETALLE} WHERE d.auditoria_id = $1 ORDER BY p.codigo`, [auditoria.id]);
    res.status(201).json({ auditoria: { ...auditoria, detalles: detalles.rows } });
  });

  return router;
}

// Ajuste de una diferencia: solo ADMINISTRADOR (control aplicado en app.js).
export function rutasAjustes(pool) {
  const router = Router();

  router.post('/:id/ajuste', async (req, res) => {
    const detalleId = v.id(req.params.id);
    const justificacion = v.texto(req.body?.justificacion, 'justificación', { min: 5, max: 300 });

    const resultado = await transaccion(pool, async (cliente) => {
      const { rows } = await cliente.query(
        'SELECT id, auditoria_id, producto_id, diferencia, estado FROM auditoria_detalles WHERE id = $1 FOR UPDATE',
        [detalleId],
      );
      const detalle = rows[0];
      if (!detalle) throw noEncontrado('Diferencia de auditoría');
      if (detalle.estado !== 'PENDIENTE') {
        throw new ErrorHttp(409, `Esta diferencia no está pendiente (estado: ${detalle.estado})`, 'NO_PENDIENTE');
      }

      // Se aplica la diferencia contada (conteo − sistema en el momento del conteo).
      const movimiento = await registrarMovimiento(cliente, {
        productoId: detalle.producto_id,
        tipo: detalle.diferencia > 0 ? 'AJUSTE_ENTRADA' : 'AJUSTE_SALIDA',
        cantidad: Math.abs(detalle.diferencia),
        justificacion: `Ajuste por auditoría #${detalle.auditoria_id}: ${justificacion}`,
        usuarioId: req.usuario.id,
        auditoriaDetalleId: detalle.id,
      });

      await cliente.query(
        `UPDATE auditoria_detalles
            SET estado = 'AJUSTADO', ajustado_por = $2, ajustado_en = now(), justificacion_ajuste = $3
          WHERE id = $1`,
        [detalle.id, req.usuario.id, justificacion],
      );
      return movimiento;
    });

    await registrarEvento(pool, req, 'AJUSTE_AUTORIZADO', { detalleId, movimientoId: resultado.id });
    res.status(201).json({ movimiento: resultado });
  });

  return router;
}
