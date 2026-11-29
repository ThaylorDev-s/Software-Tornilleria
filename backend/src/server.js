import { cargarConfig } from './config.js';
import { crearPool } from './db.js';
import { crearApp } from './app.js';

const config = cargarConfig();
const pool = crearPool(config.databaseUrl);
const app = crearApp({ pool, config });

// Comprobar la base de datos antes de aceptar tráfico.
await pool.query('SELECT 1');

const servidor = app.listen(config.puerto, config.host, () => {
  console.log(`[siget] backend escuchando en http://${config.host}:${config.puerto} (pid ${process.pid}, ${config.entorno})`);
});

// Apagado ordenado: systemd envía SIGTERM en "systemctl stop/restart".
function apagar(senal) {
  console.log(`[siget] ${senal} recibido, cerrando conexiones...`);
  servidor.close(async () => {
    await pool.end();
    console.log('[siget] detenido correctamente');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));
