// Aplica en orden los archivos database/migrations/*.sql que aún no se hayan aplicado.
// Uso: DATABASE_URL=... node src/cli/migrar.js
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearPool } from '../db.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../database/migrations');

export async function migrar(pool, { silencioso = false } = {}) {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migraciones (
    archivo     VARCHAR(200) PRIMARY KEY,
    aplicada_en TIMESTAMPTZ  NOT NULL DEFAULT now()
  )`);
  const aplicadas = new Set((await pool.query('SELECT archivo FROM schema_migraciones')).rows.map((r) => r.archivo));
  const archivos = (await fs.readdir(DIR)).filter((a) => a.endsWith('.sql')).sort();

  for (const archivo of archivos) {
    if (aplicadas.has(archivo)) continue;
    const sql = await fs.readFile(path.join(DIR, archivo), 'utf8');
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query(sql);
      await cliente.query('INSERT INTO schema_migraciones (archivo) VALUES ($1)', [archivo]);
      await cliente.query('COMMIT');
      if (!silencioso) console.log(`  aplicada ${archivo}`);
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw new Error(`Falló la migración ${archivo}: ${error.message}`);
    } finally {
      cliente.release();
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (!process.env.DATABASE_URL) {
    console.error('Defina DATABASE_URL');
    process.exit(1);
  }
  const pool = crearPool(process.env.DATABASE_URL);
  try {
    console.log('Aplicando migraciones...');
    await migrar(pool);
    console.log('Base de datos al día.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
