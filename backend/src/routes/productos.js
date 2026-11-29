import { Router } from 'express';
import * as v from '../lib/validar.js';
import { noEncontrado } from '../lib/errores.js';
import { registrarEvento } from '../lib/bitacora.js';

const UNIDADES = ['UNIDAD', 'CAJA', 'PAQUETE'];

const SELECT_PRODUCTO = `
  SELECT p.id, p.codigo, p.nombre, p.categoria_id, c.nombre AS categoria,
         p.medida, p.material, p.unidad_medida, p.precio_compra, p.precio_venta,
         p.stock_minimo, p.existencia, p.activo, p.creado_en, p.actualizado_en,
         CASE WHEN p.existencia = 0 THEN 'AGOTADO'
              WHEN p.existencia <= p.stock_minimo THEN 'BAJO'
              ELSE 'OK' END AS alerta
    FROM productos p
    JOIN categorias c ON c.id = p.categoria_id`;

function leerProducto(cuerpo) {
  return {
    nombre: v.texto(cuerpo?.nombre, 'nombre', { min: 3, max: 120 }),
    categoriaId: v.id(cuerpo?.categoria_id, 'categoría'),
    medida: v.texto(cuerpo?.medida, 'medida', { min: 1, max: 40 }),
    material: v.texto(cuerpo?.material, 'material', { min: 2, max: 40 }),
    unidadMedida: v.opcion(cuerpo?.unidad_medida, 'unidad de medida', UNIDADES),
    precioCompra: v.dinero(cuerpo?.precio_compra, 'precio de compra'),
    precioVenta: v.dinero(cuerpo?.precio_venta, 'precio de venta'),
    stockMinimo: v.entero(cuerpo?.stock_minimo, 'stock mínimo', { min: 0 }),
  };
}

// Rutas de lectura: cualquier usuario con sesión.
export function rutasProductosLectura(pool) {
  const router = Router();

  router.get('/', async (req, res) => {
    const filtros = [];
    const valores = [];
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
    if (q) {
      valores.push(`%${q.toLowerCase()}%`);
      filtros.push(`(lower(p.codigo) LIKE $${valores.length} OR lower(p.nombre) LIKE $${valores.length}
                     OR lower(p.medida) LIKE $${valores.length} OR lower(p.material) LIKE $${valores.length})`);
    }
    if (req.query.categoria_id) {
      valores.push(v.id(req.query.categoria_id, 'categoría'));
      filtros.push(`p.categoria_id = $${valores.length}`);
    }
    const estado = req.query.estado ?? 'activos';
    if (estado === 'activos') filtros.push('p.activo');
    else if (estado === 'inactivos') filtros.push('NOT p.activo');
    if (req.query.alerta === 'agotados') filtros.push('p.existencia = 0');
    if (req.query.alerta === 'bajos') filtros.push('p.existencia > 0 AND p.existencia <= p.stock_minimo');

    const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
    const { rows } = await pool.query(`${SELECT_PRODUCTO} ${where} ORDER BY p.codigo LIMIT 500`, valores);
    res.json({ productos: rows });
  });

  router.get('/:id', async (req, res) => {
    const id = v.id(req.params.id);
    const { rows } = await pool.query(`${SELECT_PRODUCTO} WHERE p.id = $1`, [id]);
    if (!rows[0]) throw noEncontrado('Producto');
    res.json({ producto: rows[0] });
  });

  return router;
}

// Rutas de escritura: solo ADMINISTRADOR (control aplicado en app.js).
export function rutasProductosAdmin(pool) {
  const router = Router();

  router.post('/', async (req, res) => {
    const codigo = v.codigoProducto(req.body?.codigo);
    const p = leerProducto(req.body);
    // La existencia inicial siempre es 0: el stock entra con movimientos de ENTRADA.
    const { rows } = await pool.query(
      `INSERT INTO productos (codigo, nombre, categoria_id, medida, material, unidad_medida,
                             precio_compra, precio_venta, stock_minimo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [codigo, p.nombre, p.categoriaId, p.medida, p.material, p.unidadMedida,
        p.precioCompra, p.precioVenta, p.stockMinimo],
    );
    await registrarEvento(pool, req, 'PRODUCTO_CREADO', { id: rows[0].id, codigo });
    const creado = await pool.query(`${SELECT_PRODUCTO} WHERE p.id = $1`, [rows[0].id]);
    res.status(201).json({ producto: creado.rows[0] });
  });

  // Actualiza datos descriptivos. El código y la existencia NO se editan aquí:
  // el código identifica la referencia y la existencia solo cambia con movimientos.
  router.put('/:id', async (req, res) => {
    const id = v.id(req.params.id);
    const p = leerProducto(req.body);
    const { rowCount } = await pool.query(
      `UPDATE productos SET nombre = $2, categoria_id = $3, medida = $4, material = $5,
              unidad_medida = $6, precio_compra = $7, precio_venta = $8, stock_minimo = $9,
              actualizado_en = now()
        WHERE id = $1`,
      [id, p.nombre, p.categoriaId, p.medida, p.material, p.unidadMedida,
        p.precioCompra, p.precioVenta, p.stockMinimo],
    );
    if (!rowCount) throw noEncontrado('Producto');
    await registrarEvento(pool, req, 'PRODUCTO_ACTUALIZADO', { id });
    const actualizado = await pool.query(`${SELECT_PRODUCTO} WHERE p.id = $1`, [id]);
    res.json({ producto: actualizado.rows[0] });
  });

  // Activar / desactivar (los productos nunca se borran).
  router.patch('/:id/estado', async (req, res) => {
    const id = v.id(req.params.id);
    const activo = v.booleano(req.body?.activo, 'activo');
    const { rowCount } = await pool.query(
      'UPDATE productos SET activo = $2, actualizado_en = now() WHERE id = $1',
      [id, activo],
    );
    if (!rowCount) throw noEncontrado('Producto');
    await registrarEvento(pool, req, activo ? 'PRODUCTO_ACTIVADO' : 'PRODUCTO_DESACTIVADO', { id });
    res.json({ ok: true });
  });

  return router;
}
