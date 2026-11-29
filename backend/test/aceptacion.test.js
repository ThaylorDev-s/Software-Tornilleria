// Prueba empresarial de aceptación (Guía 11, sección 8), contra PostgreSQL real.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CLAVE_ADMIN, CLAVE_OPERADOR, cliente, prepararEntorno } from './ayudas.js';

describe('Prueba empresarial de aceptación - Tornillería El Tornillo Maestro', () => {
  let entorno;
  let admin;
  let operador;
  const ids = {};

  const existencia = async (codigo) => {
    const r = await admin.get(`/api/productos/${ids[codigo]}`);
    return r.datos.producto.existencia;
  };
  const mover = (quien, codigo, tipo, cantidad, justificacion = 'Prueba de aceptación') =>
    quien.post('/api/movimientos', { producto_id: ids[codigo], tipo, cantidad, justificacion });

  before(async () => {
    entorno = await prepararEntorno();
    admin = cliente(entorno.base);
    operador = cliente(entorno.base);
    await admin.login('admin', CLAVE_ADMIN);
    await operador.login('operador', CLAVE_OPERADOR);
    const { datos } = await admin.get('/api/productos?estado=todos');
    for (const p of datos.productos) ids[p.codigo] = p.id;
  });

  after(async () => entorno?.cerrar());

  test('inventario inicial entregado por el propietario', async () => {
    assert.equal(await existencia('TOR-001'), 100);
    assert.equal(await existencia('TUE-001'), 200);
    assert.equal(await existencia('ARA-001'), 150);
    assert.equal(await existencia('PER-001'), 80);
    assert.equal(await existencia('REM-001'), 250);
  });

  test('pasos 1 a 5: entradas y salidas válidas (las registra el operador)', async () => {
    assert.equal((await mover(operador, 'TOR-001', 'ENTRADA', 50, 'Compra a proveedor')).estado, 201);
    assert.equal((await mover(operador, 'TOR-001', 'SALIDA', 30, 'Venta mostrador')).estado, 201);
    assert.equal((await mover(operador, 'TUE-001', 'SALIDA', 25, 'Venta mostrador')).estado, 201);
    assert.equal((await mover(operador, 'PER-001', 'ENTRADA', 40, 'Compra a proveedor')).estado, 201);
    assert.equal((await mover(operador, 'REM-001', 'SALIDA', 100, 'Pedido de taller')).estado, 201);
  });

  test('paso 6: rechaza la salida de 500 arandelas sin tocar la existencia', async () => {
    const r = await mover(operador, 'ARA-001', 'SALIDA', 500, 'Intento de salida mayor al stock');
    assert.equal(r.estado, 409);
    assert.equal(r.datos.codigo, 'EXISTENCIAS_INSUFICIENTES');
    assert.match(r.datos.error, /disponibles 150, solicitadas 500/);
    assert.equal(await existencia('ARA-001'), 150);

    const bitacora = await admin.get('/api/bitacora');
    assert.ok(bitacora.datos.eventos.some((e) => e.tipo === 'MOVIMIENTO_RECHAZADO'));
  });

  test('resultados esperados antes del ajuste', async () => {
    assert.equal(await existencia('TOR-001'), 120);
    assert.equal(await existencia('TUE-001'), 175);
    assert.equal(await existencia('ARA-001'), 150);
    assert.equal(await existencia('PER-001'), 120);
    assert.equal(await existencia('REM-001'), 150);
  });

  test('paso 7: el historial conserva existencia anterior, resultante, usuario y justificación', async () => {
    const r = await operador.get(`/api/movimientos?producto_id=${ids['TOR-001']}`);
    assert.equal(r.estado, 200);
    const [salida, entrada, inicial] = r.datos.movimientos;
    assert.deepEqual(
      [inicial.tipo, inicial.existencia_anterior, inicial.existencia_resultante],
      ['ENTRADA', 0, 100],
    );
    assert.deepEqual(
      [entrada.tipo, entrada.cantidad, entrada.existencia_anterior, entrada.existencia_resultante, entrada.usuario],
      ['ENTRADA', 50, 100, 150, 'operador'],
    );
    assert.deepEqual(
      [salida.tipo, salida.cantidad, salida.existencia_anterior, salida.existencia_resultante, salida.justificacion],
      ['SALIDA', 30, 150, 120, 'Venta mostrador'],
    );
    assert.ok(salida.fecha);
  });

  let detalleId;
  test('pasos 8 y 9: conteo físico de 118 tornillos registra diferencia de -2 sin modificar el stock', async () => {
    const r = await operador.post('/api/auditorias', {
      observacion: 'Conteo de estantería A',
      conteos: [{ producto_id: ids['TOR-001'], conteo_fisico: 118, observacion: 'Faltan 2 en la caja' }],
    });
    assert.equal(r.estado, 201);
    const [detalle] = r.datos.auditoria.detalles;
    assert.equal(detalle.existencia_sistema, 120);
    assert.equal(detalle.conteo_fisico, 118);
    assert.equal(detalle.diferencia, -2);
    assert.equal(detalle.estado, 'PENDIENTE');
    detalleId = detalle.id;
    assert.equal(await existencia('TOR-001'), 120, 'el conteo no modifica el inventario');

    const panel = await admin.get('/api/panel');
    assert.equal(panel.datos.indicadores.diferencias_auditoria, 1);
    assert.equal(panel.datos.indicadores.diferencias_pendientes, 1);
  });

  test('paso 10: el operador NO puede autorizar el ajuste', async () => {
    const r = await operador.post(`/api/auditorias/detalles/${detalleId}/ajuste`, { justificacion: 'Intento operador' });
    assert.equal(r.estado, 403);
    assert.equal(await existencia('TOR-001'), 120);
    const bitacora = await admin.get('/api/bitacora');
    assert.ok(bitacora.datos.eventos.some((e) => e.tipo === 'ACCESO_DENEGADO' && e.usuario === 'operador'));
  });

  test('paso 11: el administrador autoriza el ajuste y queda trazado', async () => {
    const r = await admin.post(`/api/auditorias/detalles/${detalleId}/ajuste`, { justificacion: 'Pérdida confirmada en bodega' });
    assert.equal(r.estado, 201);
    assert.equal(r.datos.movimiento.tipo, 'AJUSTE_SALIDA');
    assert.equal(r.datos.movimiento.cantidad, 2);
    assert.equal(r.datos.movimiento.existenciaAnterior, 120);
    assert.equal(r.datos.movimiento.existenciaResultante, 118);
    assert.equal(await existencia('TOR-001'), 118);

    // No se puede ajustar dos veces la misma diferencia.
    const otra = await admin.post(`/api/auditorias/detalles/${detalleId}/ajuste`, { justificacion: 'Repetido' });
    assert.equal(otra.estado, 409);

    // La diferencia se conserva como AJUSTADA.
    const dif = await admin.get('/api/auditorias/diferencias?estado=TODAS');
    const conservada = dif.datos.diferencias.find((d) => d.id === detalleId);
    assert.equal(conservada.estado, 'AJUSTADO');
    assert.equal(conservada.diferencia, -2);
  });

  test('paso 13: persistencia - un backend nuevo (reinicio) ve los mismos datos y la misma sesión', async () => {
    // Se cierra el servidor y se levanta otro contra la misma base de datos.
    const { crearApp } = await import('../src/app.js');
    const { crearPool } = await import('../src/db.js');
    const pool2 = crearPool(process.env.TEST_DATABASE_URL);
    const app2 = crearApp({
      pool: pool2,
      config: { sessionSecret: 'secreto-de-pruebas-con-mas-de-32-caracteres', horasSesion: 8 },
    });
    const servidor2 = await new Promise((r) => { const s = app2.listen(0, '127.0.0.1', () => r(s)); });
    try {
      const nuevo = cliente(`http://127.0.0.1:${servidor2.address().port}`);
      await nuevo.login('admin', CLAVE_ADMIN);
      const r = await nuevo.get(`/api/productos/${ids['TOR-001']}`);
      assert.equal(r.datos.producto.existencia, 118);
    } finally {
      await new Promise((r) => servidor2.close(r));
      await pool2.end();
    }
  });
});
