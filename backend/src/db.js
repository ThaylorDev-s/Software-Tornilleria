import pg from 'pg';

// BIGINT (ids de movimientos, COUNT) llega como texto; para este volumen cabe en Number.
pg.types.setTypeParser(20, (valor) => Number(valor));
// NUMERIC (precios) se entrega como número con 2 decimales.
pg.types.setTypeParser(1700, (valor) => Number(valor));

export function crearPool(databaseUrl) {
  return new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    application_name: 'siget',
  });
}

// Ejecuta `trabajo` dentro de una transacción: COMMIT si todo sale bien,
// ROLLBACK ante cualquier error. Es la base de los movimientos de inventario.
export async function transaccion(pool, trabajo) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    cliente.release();
  }
}
