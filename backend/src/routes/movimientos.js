import { Router } from 'express';
import * as v from '../lib/validar.js';
import { transaccion } from '../db.js';
import { ErrorHttp } from '../lib/errores.js';
import { registrarEvento } from '../lib/bitacora.js';
import { registrarMovimiento } from '../services/inventario.js';

export function rutasMovimientos(pool) {
  const router = Router();

  // Historial con filtros (RF-04).
  router.get('/', async (req, res) => {
    const filtros = [];
    const valores = [];
    // Cada "?" de la condición se reemplaza por el parámetro numerado ($1, $2...).
    const agregar = (condicion, valor) => {
      valores.push(valor);
      filtros.push(condicion.replaceAll('?', `$${valores.length}`));
    };

    if (req.query.producto_id) agregar('m.producto_id = ?', v.id(req.query.producto_id, 'producto'));
    if (req.query.usuario_id) agregar('m.usuario_id = ?', v.id(req.query.usuario_id, 'usuario'));
    if (req.query.tipo) {
      agregar('m.tipo = ?', v.opcion(req.query.tipo, 'tipo', ['ENTRADA', 'SALIDA', 'AJUSTE_ENTRADA', 'AJUSTE_SALIDA']));
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const q = `%${req.query.q.trim().slice(0, 60).toLowerCase()}%`;
      agregar('(lower(p.codigo) LIKE ? OR lower(p.nombre) LIKE ?)', q);
    }
    const desde = v.fecha(req.query.desde, 'desde');
    const hasta = v.fecha(req.query.hasta, 'hasta');
    if (desde) agregar("m.fecha >= ?::date", desde);
    if (hasta) agregar("m.fecha < (?::date + 1)", hasta);

    const limite = v.entero(req.query.limite ?? 100, 'límite', { min: 1, max: 500 });
    const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';

    const { rows } = await pool.query(
      `SELECT m.id, m.fecha, m.tipo, m.cantidad, m.existencia_anterior, m.existencia_resultante,
              m.justificacion, m.auditoria_detalle_id,
              p.id AS producto_id, p.codigo, p.nombre AS producto,
              u.id AS usuario_id, u.usuario, u.nombre AS usuario_nombre
         FROM movimientos m
         JOIN productos p ON p.id = m.producto_id
         JOIN usuarios u ON u.id = m.usuario_id
         ${where}
        ORDER BY m.id DESC
        LIMIT ${limite}`,
      valores,
    );
    res.json({ movimientos: rows });
  });

  // Entradas y salidas (RF-03). Administrador y operador.
  router.post('/', async (req, res) => {
    const datos = {
      productoId: v.id(req.body?.producto_id, 'producto'),
      tipo: v.opcion(req.body?.tipo, 'tipo', ['ENTRADA', 'SALIDA']),
      // min 1: no se aceptan movimientos de cero unidades ni cantidades negativas.
      cantidad: v.entero(req.body?.cantidad, 'cantidad', { min: 1, max: 1_000_000 }),
      justificacion: v.texto(req.body?.justificacion, 'justificación', { min: 5, max: 300 }),
      usuarioId: req.usuario.id,
    };

    try {
      const movimiento = await transaccion(pool, (cliente) => registrarMovimiento(cliente, datos));
      res.status(201).json({ movimiento });
    } catch (error) {
      if (error instanceof ErrorHttp) {
        // El intento rechazado también queda documentado.
        await registrarEvento(pool, req, 'MOVIMIENTO_RECHAZADO', {
          productoId: datos.productoId,
          tipo: datos.tipo,
          cantidad: datos.cantidad,
          motivo: error.message,
        });
      }
      throw error;
    }
  });

  return router;
}
