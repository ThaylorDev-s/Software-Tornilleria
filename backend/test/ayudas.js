// Utilidades de prueba: base de datos real de PostgreSQL desechable + servidor HTTP real.
import { crearPool } from '../src/db.js';
import { crearApp } from '../src/app.js';
import { migrar } from '../src/cli/migrar.js';
import { sembrar } from '../src/cli/sembrar.js';
import { hashContrasena } from '../src/lib/auth.js';

export const CLAVE_ADMIN = 'Admin12345';
export const CLAVE_OPERADOR = 'Operador123';

export async function prepararEntorno() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('Defina TEST_DATABASE_URL apuntando a una base de datos DESECHABLE');

  const pool = crearPool(url);
  // Borra todo: por eso la base de pruebas debe ser desechable.
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrar(pool, { silencioso: true });

  await pool.query(
    `INSERT INTO usuarios (usuario, nombre, password_hash, rol_id) VALUES
       ('admin', 'Administrador de prueba', $1, 1),
       ('operador', 'Operador de prueba', $2, 2)`,
    [await hashContrasena(CLAVE_ADMIN), await hashContrasena(CLAVE_OPERADOR)],
  );
  await sembrar(pool, 'admin', { silencioso: true });

  const config = {
    produccion: false,
    sessionSecret: 'secreto-de-pruebas-con-mas-de-32-caracteres',
    cookieSegura: false,
    confiarProxy: false,
    servirFrontend: false,
    horasSesion: 8,
  };
  const app = crearApp({ pool, config });
  const servidor = await new Promise((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  const base = `http://127.0.0.1:${servidor.address().port}`;

  return {
    pool,
    base,
    async cerrar() {
      await new Promise((resolver) => servidor.close(resolver));
      await pool.end();
    },
  };
}

// Cliente HTTP con cookie de sesión, como un navegador.
export function cliente(base) {
  let cookie = '';
  async function pedir(metodo, ruta, cuerpo) {
    const respuesta = await fetch(base + ruta, {
      method: metodo,
      headers: {
        ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
    const nueva = respuesta.headers.get('set-cookie');
    if (nueva) cookie = nueva.split(';')[0];
    const texto = await respuesta.text();
    return { estado: respuesta.status, datos: texto ? JSON.parse(texto) : null };
  }
  return {
    get: (ruta) => pedir('GET', ruta),
    post: (ruta, cuerpo = {}) => pedir('POST', ruta, cuerpo),
    put: (ruta, cuerpo = {}) => pedir('PUT', ruta, cuerpo),
    patch: (ruta, cuerpo = {}) => pedir('PATCH', ruta, cuerpo),
    async login(usuario, contrasena) {
      const r = await pedir('POST', '/api/auth/login', { usuario, contrasena });
      if (r.estado !== 200) throw new Error(`login ${usuario} falló: ${r.estado} ${JSON.stringify(r.datos)}`);
      return r;
    },
  };
}
