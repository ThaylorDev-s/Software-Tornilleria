// Configuración leída exclusivamente de variables de entorno.
// En producción las variables vienen de /etc/siget/siget.env (EnvironmentFile de systemd);
// nunca se guardan credenciales en el repositorio.

function leer(nombre, porDefecto) {
  const valor = process.env[nombre];
  return valor === undefined || valor === '' ? porDefecto : valor;
}

function booleano(nombre, porDefecto) {
  const valor = leer(nombre, undefined);
  if (valor === undefined) return porDefecto;
  return ['1', 'true', 'si', 'yes'].includes(valor.toLowerCase());
}

export function cargarConfig() {
  const entorno = leer('NODE_ENV', 'development');
  const produccion = entorno === 'production';

  const config = {
    entorno,
    produccion,
    host: leer('HOST', '127.0.0.1'),
    puerto: Number(leer('PORT', '3000')),
    databaseUrl: leer('DATABASE_URL', undefined),
    sessionSecret: leer('SESSION_SECRET', undefined),
    // Detrás de Nginx con HTTPS la cookie solo viaja cifrada.
    cookieSegura: booleano('COOKIE_SECURE', produccion),
    // Nginx es el único proxy delante del backend (1 salto).
    confiarProxy: booleano('TRUST_PROXY', produccion),
    // En desarrollo Express sirve también el frontend; en producción lo sirve Nginx.
    servirFrontend: booleano('SERVE_FRONTEND', !produccion),
    horasSesion: Number(leer('SESSION_HOURS', '8')),
  };

  const faltantes = [];
  if (!config.databaseUrl) faltantes.push('DATABASE_URL');
  if (!config.sessionSecret) faltantes.push('SESSION_SECRET');
  if (faltantes.length) {
    throw new Error(`Faltan variables de entorno obligatorias: ${faltantes.join(', ')}`);
  }
  if (config.sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET debe tener al menos 32 caracteres');
  }
  if (!Number.isInteger(config.puerto) || config.puerto <= 0) {
    throw new Error('PORT no es válido');
  }
  return config;
}
