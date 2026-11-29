// Crea un usuario desde la terminal (se usa para el primer ADMINISTRADOR).
// La contraseña se pide sin mostrarla en pantalla y nunca se pasa como argumento
// (los argumentos quedan visibles en "ps" y en el historial del shell).
//
// Uso: node src/cli/crear-usuario.js --usuario admin --nombre "Administrador" --rol ADMINISTRADOR
import readline from 'node:readline';
import { parseArgs } from 'node:util';
import { crearPool } from '../db.js';
import { ROLES, hashContrasena } from '../lib/auth.js';
import * as v from '../lib/validar.js';

function pedirOculto(pregunta) {
  return new Promise((resolver) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const escribirOriginal = rl._writeToOutput.bind(rl);
    let preguntando = true;
    rl._writeToOutput = (texto) => {
      if (preguntando) escribirOriginal(texto);
      else if (texto.includes('\n')) escribirOriginal('\n');
      else escribirOriginal('*');
    };
    rl.question(pregunta, (respuesta) => {
      rl.close();
      resolver(respuesta);
    });
    preguntando = false;
  });
}

const { values } = parseArgs({
  options: {
    usuario: { type: 'string' },
    nombre: { type: 'string' },
    rol: { type: 'string', default: ROLES.ADMINISTRADOR },
  },
});

if (!process.env.DATABASE_URL) {
  console.error('Defina DATABASE_URL');
  process.exit(1);
}

try {
  const usuario = v.nombreUsuario(values.usuario);
  const nombre = v.texto(values.nombre, 'nombre', { min: 3, max: 100 });
  const rol = v.opcion(values.rol, 'rol', Object.values(ROLES));

  // SIGET_PASSWORD solo para automatizar pruebas; en uso normal se pregunta.
  const contrasena = process.env.SIGET_PASSWORD ?? await pedirOculto('Contraseña: ');
  if (!process.env.SIGET_PASSWORD) {
    const confirmacion = await pedirOculto('Repita la contraseña: ');
    if (confirmacion !== contrasena) throw new Error('Las contraseñas no coinciden');
  }
  v.contrasena(contrasena);

  const pool = crearPool(process.env.DATABASE_URL);
  try {
    const { rows } = await pool.query(
      `INSERT INTO usuarios (usuario, nombre, password_hash, rol_id)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE nombre = $4))
       RETURNING id`,
      [usuario, nombre, await hashContrasena(contrasena), rol],
    );
    console.log(`Usuario "${usuario}" creado con id ${rows[0].id} y rol ${rol}.`);
  } finally {
    await pool.end();
  }
} catch (error) {
  console.error(`No se pudo crear el usuario: ${error.message}`);
  process.exitCode = 1;
}
