import { ErrorHttp, noEncontrado } from '../lib/errores.js';

export const TIPOS_SUMAN = ['ENTRADA', 'AJUSTE_ENTRADA'];
export const TIPOS_RESTAN = ['SALIDA', 'AJUSTE_SALIDA'];

/**
 * Registra un movimiento de inventario. DEBE llamarse dentro de una transacción.
 *
 * 1. Bloquea la fila del producto (SELECT ... FOR UPDATE) para que dos salidas
 *    simultáneas no lean la misma existencia.
 * 2. Calcula la existencia resultante y rechaza si quedaría negativa.
 * 3. Actualiza la existencia y guarda el movimiento con existencia anterior y
 *    resultante, usuario, fecha y justificación (RF-04).
 */
export async function registrarMovimiento(cliente, {
  productoId,
  tipo,
  cantidad,
  justificacion,
  usuarioId,
  auditoriaDetalleId = null,
}) {
  const { rows } = await cliente.query(
    'SELECT id, codigo, nombre, existencia, activo FROM productos WHERE id = $1 FOR UPDATE',
    [productoId],
  );
  const producto = rows[0];
  if (!producto) throw noEncontrado('Producto');

  const esAjuste = auditoriaDetalleId !== null;
  if (!producto.activo && !esAjuste) {
    throw new ErrorHttp(409, `El producto ${producto.codigo} está inactivo; actívelo antes de moverlo`, 'PRODUCTO_INACTIVO');
  }

  const suma = TIPOS_SUMAN.includes(tipo);
  const anterior = producto.existencia;
  const resultante = suma ? anterior + cantidad : anterior - cantidad;

  if (resultante < 0) {
    throw new ErrorHttp(
      409,
      `Existencias insuficientes de ${producto.codigo}: disponibles ${anterior}, solicitadas ${cantidad}`,
      'EXISTENCIAS_INSUFICIENTES',
    );
  }

  await cliente.query(
    'UPDATE productos SET existencia = $1, actualizado_en = now() WHERE id = $2',
    [resultante, producto.id],
  );

  const insercion = await cliente.query(
    `INSERT INTO movimientos
       (producto_id, tipo, cantidad, existencia_anterior, existencia_resultante,
        justificacion, usuario_id, auditoria_detalle_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, fecha`,
    [producto.id, tipo, cantidad, anterior, resultante, justificacion, usuarioId, auditoriaDetalleId],
  );

  return {
    id: insercion.rows[0].id,
    fecha: insercion.rows[0].fecha,
    producto: { id: producto.id, codigo: producto.codigo, nombre: producto.nombre },
    tipo,
    cantidad,
    existenciaAnterior: anterior,
    existenciaResultante: resultante,
    justificacion,
  };
}
