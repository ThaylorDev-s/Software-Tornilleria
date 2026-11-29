// Carga el catálogo inicial de la Tornillería El Tornillo Maestro:
// categorías, 25 referencias y el inventario inicial entregado por el propietario.
// El inventario inicial entra como movimientos de ENTRADA (queda trazado, RF-04).
//
// Uso: DATABASE_URL=... node src/cli/sembrar.js --responsable admin
// Es idempotente: si una referencia ya existe no la vuelve a crear ni a cargar.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { crearPool, transaccion } from '../db.js';
import { registrarMovimiento } from '../services/inventario.js';

export const CATEGORIAS = [
  ['Tornillo', 'Tornillos de cabeza hexagonal, Allen, para madera y autorroscantes'],
  ['Tuerca', 'Tuercas hexagonales, de seguridad y mariposa'],
  ['Arandela', 'Arandelas planas y de presión'],
  ['Perno', 'Pernos de anclaje, carruaje y hexagonales'],
  ['Remache', 'Remaches pop y sólidos'],
  ['Varilla roscada', 'Varillas roscadas por metro'],
  ['Chazo', 'Chazos y anclajes plásticos o metálicos'],
];

// [código, nombre, categoría, medida, material, unidad, compra, venta, mínimo, inventario inicial]
// Las 5 primeras son las de la prueba empresarial de aceptación (guía, sección 8).
export const PRODUCTOS = [
  ['TOR-001', 'Tornillo hexagonal M6 × 20', 'Tornillo', 'M6 × 20 mm', 'Acero galvanizado', 'UNIDAD', 150, 300, 30, 100],
  ['TUE-001', 'Tuerca hexagonal M6', 'Tuerca', 'M6', 'Acero galvanizado', 'UNIDAD', 60, 120, 50, 200],
  ['ARA-001', 'Arandela plana M6', 'Arandela', 'M6', 'Acero galvanizado', 'UNIDAD', 30, 60, 40, 150],
  ['PER-001', 'Perno M8 × 40', 'Perno', 'M8 × 40 mm', 'Acero', 'UNIDAD', 450, 900, 20, 80],
  ['REM-001', 'Remache de aluminio', 'Remache', '4 × 12 mm', 'Aluminio', 'UNIDAD', 40, 90, 60, 250],
  ['TOR-002', 'Tornillo hexagonal M8 × 30', 'Tornillo', 'M8 × 30 mm', 'Acero galvanizado', 'UNIDAD', 250, 500, 25, 90],
  ['TOR-003', 'Tornillo Allen M5 × 16', 'Tornillo', 'M5 × 16 mm', 'Acero inoxidable', 'UNIDAD', 320, 650, 20, 60],
  ['TOR-004', 'Tornillo para madera 8 × 1 1/2"', 'Tornillo', '8 × 1 1/2"', 'Acero zincado', 'CAJA', 9000, 15000, 5, 12],
  ['TOR-005', 'Tornillo autorroscante 10 × 3/4"', 'Tornillo', '10 × 3/4"', 'Acero zincado', 'PAQUETE', 6500, 11000, 8, 6],
  ['TOR-006', 'Tornillo drywall 6 × 1"', 'Tornillo', '6 × 1"', 'Acero fosfatado', 'CAJA', 12000, 19500, 4, 0],
  ['TUE-002', 'Tuerca hexagonal M8', 'Tuerca', 'M8', 'Acero galvanizado', 'UNIDAD', 90, 180, 40, 160],
  ['TUE-003', 'Tuerca de seguridad M10', 'Tuerca', 'M10', 'Acero con nylon', 'UNIDAD', 260, 520, 25, 45],
  ['TUE-004', 'Tuerca mariposa M6', 'Tuerca', 'M6', 'Acero inoxidable', 'UNIDAD', 380, 750, 15, 10],
  ['ARA-002', 'Arandela plana M8', 'Arandela', 'M8', 'Acero galvanizado', 'UNIDAD', 45, 90, 40, 120],
  ['ARA-003', 'Arandela de presión M6', 'Arandela', 'M6', 'Acero templado', 'UNIDAD', 40, 80, 40, 95],
  ['ARA-004', 'Arandela plana 1/2"', 'Arandela', '1/2"', 'Acero inoxidable', 'PAQUETE', 7000, 12000, 5, 9],
  ['PER-002', 'Perno de carruaje 3/8 × 2"', 'Perno', '3/8 × 2"', 'Acero galvanizado', 'UNIDAD', 700, 1400, 15, 35],
  ['PER-003', 'Perno de anclaje 1/2 × 4"', 'Perno', '1/2 × 4"', 'Acero', 'UNIDAD', 2200, 4200, 10, 18],
  ['PER-004', 'Perno hexagonal M10 × 60', 'Perno', 'M10 × 60 mm', 'Acero inoxidable', 'UNIDAD', 1800, 3500, 10, 0],
  ['REM-002', 'Remache pop 3/16 × 1/2"', 'Remache', '3/16 × 1/2"', 'Aluminio', 'CAJA', 14000, 23000, 3, 7],
  ['REM-003', 'Remache sólido 1/8"', 'Remache', '1/8"', 'Acero', 'PAQUETE', 5500, 9500, 5, 4],
  ['VAR-001', 'Varilla roscada 3/8" × 1 m', 'Varilla roscada', '3/8" × 1 m', 'Acero galvanizado', 'UNIDAD', 6800, 11500, 6, 22],
  ['VAR-002', 'Varilla roscada 1/2" × 1 m', 'Varilla roscada', '1/2" × 1 m', 'Acero galvanizado', 'UNIDAD', 9800, 16500, 4, 3],
  ['CHA-001', 'Chazo plástico 1/4"', 'Chazo', '1/4"', 'Nylon', 'PAQUETE', 2500, 4500, 10, 40],
  ['CHA-002', 'Chazo expansivo 3/8"', 'Chazo', '3/8"', 'Acero zincado', 'UNIDAD', 900, 1800, 20, 55],
];

export async function sembrar(pool, responsableUsuario, { silencioso = false } = {}) {
  const log = (...a) => { if (!silencioso) console.log(...a); };
  const resp = await pool.query("SELECT id FROM usuarios WHERE usuario = $1 AND activo", [responsableUsuario]);
  if (!resp.rows[0]) throw new Error(`No existe el usuario activo "${responsableUsuario}" (créelo primero)`);
  const usuarioId = resp.rows[0].id;

  for (const [nombre, descripcion] of CATEGORIAS) {
    await pool.query(
      'INSERT INTO categorias (nombre, descripcion) VALUES ($1, $2) ON CONFLICT (nombre) DO NOTHING',
      [nombre, descripcion],
    );
  }

  let creados = 0;
  for (const [codigo, nombre, categoria, medida, material, unidad, compra, venta, minimo, inicial] of PRODUCTOS) {
    await transaccion(pool, async (cliente) => {
      const { rows } = await cliente.query(
        `INSERT INTO productos (codigo, nombre, categoria_id, medida, material, unidad_medida,
                               precio_compra, precio_venta, stock_minimo)
         VALUES ($1, $2, (SELECT id FROM categorias WHERE nombre = $3), $4, $5, $6, $7, $8, $9)
         ON CONFLICT (codigo) DO NOTHING
         RETURNING id`,
        [codigo, nombre, categoria, medida, material, unidad, compra, venta, minimo],
      );
      if (!rows[0]) return;
      creados += 1;
      if (inicial > 0) {
        await registrarMovimiento(cliente, {
          productoId: rows[0].id,
          tipo: 'ENTRADA',
          cantidad: inicial,
          justificacion: 'Inventario inicial entregado por el propietario',
          usuarioId,
        });
      }
    });
  }
  log(`Catálogo listo: ${creados} referencias nuevas (${PRODUCTOS.length} en total en el catálogo base).`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { values } = parseArgs({ options: { responsable: { type: 'string', default: 'admin' } } });
  if (!process.env.DATABASE_URL) {
    console.error('Defina DATABASE_URL');
    process.exit(1);
  }
  const pool = crearPool(process.env.DATABASE_URL);
  try {
    await sembrar(pool, values.responsable);
  } catch (error) {
    console.error(`No se pudo sembrar: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
