// Reglas de negocio y de seguridad (RF-01 a RF-06) contra PostgreSQL real.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CLAVE_ADMIN, CLAVE_OPERADOR, cliente, prepararEntorno } from './ayudas.js';

describe('Reglas de SIGET', () => {
  let entorno;
  let admin;
  let operador;
  let anonimo;
  let tor;

  before(async () => {
    entorno = await prepararEntorno();
    admin = cliente(entorno.base);
    operador = cliente(entorno.base);
    anonimo = cliente(entorno.base);
    await admin.login('admin', CLAVE_ADMIN);
    await operador.login('operador', CLAVE_OPERADOR);
    const { datos } = await admin.get('/api/productos?q=TOR-001');
    tor = datos.productos[0];
  });

  after(async () => entorno?.cerrar());

  test('RF-01: sin sesión no hay acceso a los datos', async () => {
    assert.equal((await anonimo.get('/api/productos')).estado, 401);
    assert.equal((await anonimo.get('/api/panel')).estado, 401);
  });

  test('RF-01: credenciales incorrectas devuelven un mensaje genérico', async () => {
    const r = await anonimo.post('/api/auth/login', { usuario: 'admin', contrasena: 'mala-clave-1' });
    assert.equal(r.estado, 401);
    const r2 = await anonimo.post('/api/auth/login', { usuario: 'no-existe', contrasena: 'mala-clave-1' });
    assert.equal(r2.datos.error, r.datos.error);
  });

  test('RF-01: las contraseñas se guardan con hash bcrypt, nunca en texto plano', async () => {
    const { rows } = await entorno.pool.query("SELECT password_hash FROM usuarios WHERE usuario = 'admin'");
    assert.match(rows[0].password_hash, /^\$2[aby]\$12\$/);
    assert.ok(!rows[0].password_hash.includes(CLAVE_ADMIN));
  });

  test('RF-01: el administrador registra usuarios; el operador no', async () => {
    const nuevo = { usuario: 'bodega2', nombre: 'Auxiliar de bodega', contrasena: 'Bodega2026', rol: 'OPERADOR' };
    assert.equal((await operador.post('/api/usuarios', nuevo)).estado, 403);
    assert.equal((await admin.post('/api/usuarios', nuevo)).estado, 201);
    assert.equal((await admin.post('/api/usuarios', nuevo)).estado, 409, 'usuario duplicado');
    assert.equal((await admin.post('/api/usuarios', { ...nuevo, usuario: 'debil', contrasena: '123' })).estado, 422);
  });

  test('RF-01: cierre de sesión invalida la cookie', async () => {
    const c = cliente(entorno.base);
    await c.login('operador', CLAVE_OPERADOR);
    assert.equal((await c.get('/api/auth/yo')).estado, 200);
    await c.post('/api/auth/logout');
    assert.equal((await c.get('/api/auth/yo')).estado, 401);
  });

  test('RF-02: catálogo con al menos 20 referencias y sin códigos duplicados', async () => {
    const { datos } = await admin.get('/api/productos?estado=todos');
    assert.ok(datos.productos.length >= 20);
    const r = await admin.post('/api/productos', {
      codigo: 'tor-001', nombre: 'Duplicado', categoria_id: tor.categoria_id, medida: 'M6', material: 'Acero',
      unidad_medida: 'UNIDAD', precio_compra: 1, precio_venta: 2, stock_minimo: 1,
    });
    assert.equal(r.estado, 409, 'el código se normaliza a mayúsculas y choca con TOR-001');
  });

  test('RF-02: el operador no crea ni edita productos; el administrador sí, y desactiva sin borrar', async () => {
    const producto = {
      codigo: 'TOR-099', nombre: 'Tornillo de prueba', categoria_id: tor.categoria_id, medida: 'M4 × 10 mm',
      material: 'Acero', unidad_medida: 'UNIDAD', precio_compra: 100, precio_venta: 200, stock_minimo: 5,
    };
    assert.equal((await operador.post('/api/productos', producto)).estado, 403);
    const creado = await admin.post('/api/productos', producto);
    assert.equal(creado.estado, 201);
    assert.equal(creado.datos.producto.existencia, 0, 'la existencia inicial siempre es 0');

    const id = creado.datos.producto.id;
    assert.equal((await admin.put(`/api/productos/${id}`, { ...producto, nombre: 'Tornillo editado' })).estado, 200);
    assert.equal((await admin.patch(`/api/productos/${id}/estado`, { activo: false })).estado, 200);
    const mov = await operador.post('/api/movimientos', { producto_id: id, tipo: 'ENTRADA', cantidad: 5, justificacion: 'Producto inactivo' });
    assert.equal(mov.estado, 409, 'no se mueve un producto inactivo');
  });

  test('RF-03: rechaza cantidades cero, negativas, decimales y sin justificación', async () => {
    const base = { producto_id: tor.id, tipo: 'ENTRADA', justificacion: 'Prueba de validación' };
    assert.equal((await operador.post('/api/movimientos', { ...base, cantidad: 0 })).estado, 422);
    assert.equal((await operador.post('/api/movimientos', { ...base, cantidad: -5 })).estado, 422);
    assert.equal((await operador.post('/api/movimientos', { ...base, cantidad: 1.5 })).estado, 422);
    assert.equal((await operador.post('/api/movimientos', { ...base, cantidad: 5, justificacion: '' })).estado, 422);
    assert.equal((await operador.post('/api/movimientos', { ...base, tipo: 'AJUSTE_ENTRADA', cantidad: 5 })).estado, 422,
      'los ajustes no se registran como movimiento libre');
  });

  test('RF-03: salidas simultáneas nunca dejan existencia negativa (transacción + bloqueo)', async () => {
    const { datos } = await admin.get('/api/productos?q=PER-002');
    const per = datos.productos[0];
    const disponible = per.existencia;
    const intentos = await Promise.all(Array.from({ length: 10 }, () =>
      operador.post('/api/movimientos', { producto_id: per.id, tipo: 'SALIDA', cantidad: 10, justificacion: 'Salida concurrente' })));
    const aceptadas = intentos.filter((r) => r.estado === 201).length;
    assert.equal(aceptadas, Math.floor(disponible / 10));
    const final = await admin.get(`/api/productos/${per.id}`);
    assert.equal(final.datos.producto.existencia, disponible - aceptadas * 10);
    assert.ok(final.datos.producto.existencia >= 0);
  });

  test('RF-04: la base de datos no permite editar ni borrar movimientos', async () => {
    await assert.rejects(entorno.pool.query('UPDATE movimientos SET cantidad = 1'), /conserva el historial/);
    await assert.rejects(entorno.pool.query('DELETE FROM movimientos'), /conserva el historial/);
  });

  test('RF-04: la base de datos no acepta cambiar una existencia sin un movimiento que la respalde', async () => {
    await assert.rejects(
      entorno.pool.query('UPDATE productos SET existencia = 9999 WHERE id = $1', [tor.id]),
      /no coincide con su historial/,
    );
    await assert.rejects(
      entorno.pool.query('UPDATE productos SET existencia = -1 WHERE id = $1', [tor.id]),
      /existencia_check/,
    );
  });

  test('RF-05: las diferencias de auditoría no se borran', async () => {
    const r = await operador.post('/api/auditorias', { conteos: [{ producto_id: tor.id, conteo_fisico: 0 }] });
    assert.equal(r.estado, 201);
    await assert.rejects(entorno.pool.query('DELETE FROM auditoria_detalles'), /se conservan/);
  });

  test('RF-06: el panel calcula los indicadores desde la base de datos', async () => {
    const { datos } = await operador.get('/api/panel');
    const { rows } = await entorno.pool.query(
      `SELECT COUNT(*)::int AS refs, SUM(existencia)::int AS unidades,
              COUNT(*) FILTER (WHERE existencia = 0)::int AS agotados
         FROM productos WHERE activo`);
    assert.equal(datos.indicadores.total_referencias, rows[0].refs);
    assert.equal(datos.indicadores.total_unidades, rows[0].unidades);
    assert.equal(datos.indicadores.agotados, rows[0].agotados);
    assert.ok(datos.indicadores.agotados >= 2, 'TOR-006 y PER-004 inician agotados');
  });

  test('acceso móvil: entrega la URL del servidor y su código QR (solo con sesión)', async () => {
    assert.equal((await anonimo.get('/api/acceso')).estado, 401);
    const r = await operador.get('/api/acceso');
    assert.equal(r.estado, 200);
    assert.ok(r.datos.direcciones.length >= 1, 'al menos una dirección');
    const [d] = r.datos.direcciones;
    assert.match(d.url, /^http:\/\/[\d.]+:\d+\/$/, 'desde 127.0.0.1 propone la IP de la red local');
    assert.match(d.qr, /^<svg/);
  });

  test('seguridad: las escrituras exigen JSON (protección CSRF)', async () => {
    const r = await fetch(`${entorno.base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'usuario=admin&contrasena=x',
    });
    assert.equal(r.status, 415);
  });

  test('seguridad: cabeceras de protección presentes', async () => {
    const r = await fetch(`${entorno.base}/api/salud`);
    assert.equal(r.status, 200);
    assert.ok(r.headers.get('content-security-policy'));
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-powered-by'), null);
  });
});
