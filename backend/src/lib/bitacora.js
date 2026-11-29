// Registro de eventos de seguridad y de intentos rechazados.
// Se escribe fuera de la transacción de negocio, para que un rechazo
// (que hace ROLLBACK) igual quede documentado.
export async function registrarEvento(db, req, tipo, detalle = {}, { usuarioId, usuarioIntentado } = {}) {
  try {
    await db.query(
      `INSERT INTO bitacora (usuario_id, usuario_intentado, tipo, detalle, ip)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        usuarioId ?? req?.usuario?.id ?? null,
        usuarioIntentado ?? null,
        tipo,
        JSON.stringify(detalle),
        req?.ip ?? null,
      ],
    );
  } catch (error) {
    // La bitácora nunca debe tumbar la operación principal.
    console.error('[bitacora] no se pudo registrar el evento', tipo, error.message);
  }
}
