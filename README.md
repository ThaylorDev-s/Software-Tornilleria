# SIGET · Sistema Integral de Gestión de Existencias y Trazabilidad

Aplicación web progresiva (PWA) para controlar el inventario de la **Tornillería El Tornillo Maestro**: tornillos, tuercas, arandelas, pernos, remaches y otros elementos de fijación.

Es el reto final de la asignatura *Sistemas Operativos* (Guía Práctica Integradora N.º 11, FESC 2026-II). La aplicación se despliega con **Nginx sobre Ubuntu Linux**, sin Docker ni contenedores.

> «En mi negocio no se puede perder ni un tornillo ni una tuerca. Necesito saber exactamente qué tengo, cuánto entra, cuánto sale, quién realizó cada movimiento y por qué cambió una cantidad.»

## Funcionalidades

| Requerimiento | Qué hace SIGET |
|---|---|
| RF-01 Autenticación y roles | Registro de usuarios (por el administrador), inicio y cierre de sesión. Roles **Administrador** y **Operador**. Contraseñas con **bcrypt** (costo 12). Límite de intentos y bitácora de seguridad. |
| RF-02 Catálogo | Código único, nombre, categoría, medida, material, unidad, precios de compra y de venta, stock mínimo y estado. Registrar, consultar, actualizar y desactivar (nunca se borra). Trae 25 referencias de ejemplo. |
| RF-03 Entradas y salidas | Transaccionales, con bloqueo de fila. No acepta cero, negativos ni salidas mayores a la existencia. |
| RF-04 Trazabilidad | Cada movimiento guarda referencia, tipo, cantidad, existencia anterior y resultante, fecha y hora, responsable y justificación. El historial es inmutable. |
| RF-05 Auditoría física | Conteos que **no** modifican el inventario. Las diferencias se documentan y se conservan, y el ajuste solo lo autoriza el administrador. |
| RF-06 Panel de control | Referencias, unidades, agotados, existencias bajas, movimientos y diferencias, calculados en PostgreSQL en cada consulta. |
| RF-07 Acceso móvil | Interfaz adaptable que se instala como PWA (manifest y service worker). |

## Arquitectura

```
 Navegador (PC / celular)
        │  HTTPS 443 (TLS 1.2/1.3, HTTP/2)
        ▼
 ┌────────────────────────── Ubuntu Server 24.04 ──────────────────────────┐
 │  Nginx ── archivos estáticos ──► /opt/siget/frontend (HTML, CSS, JS, PWA) │
 │    │                                                                      │
 │    └─ proxy inverso /api/ ──► Node.js + Express (127.0.0.1:3000)          │
 │                                   │  servicio systemd "siget" (usuario siget)
 │                                   ▼                                       │
 │                          PostgreSQL 16 (127.0.0.1:5432)                   │
 │                                   ▲                                       │
 │        cron ──► respaldo.sh (pg_dump) ──► /var/backups/siget              │
 └──────────────────────────────────────────────────────────────────────────┘
```

| Capa | Tecnología |
|---|---|
| Frontend | HTML5, CSS3 y JavaScript (módulos ES) sin framework. PWA con manifest y service worker. |
| Backend | Node.js 18+ y Express 5, con API REST en JSON. |
| Autenticación | Sesiones en cookie `HttpOnly`/`Secure`/`SameSite=Lax`, guardadas en PostgreSQL. Contraseñas con bcrypt. |
| Base de datos | PostgreSQL 16, con restricciones `CHECK`, claves foráneas y disparadores. |
| Servidor web | Nginx 1.24, que actúa como servidor estático, proxy inverso y terminación TLS. |
| Procesos | systemd (`siget.service`), con reinicio automático y límites de recursos. |
| Respaldos | Bash + `pg_dump` + cron, con verificación SHA-256 y prueba de restauración. |

## Estructura del repositorio

```
backend/              API REST (Node.js + Express)
  src/app.js          Configuración de Express, seguridad y rutas
  src/routes/         auth, usuarios, productos, movimientos, auditorías, panel
  src/services/       inventario.js: movimiento transaccional (núcleo del negocio)
  src/cli/            migrar.js, crear-usuario.js, sembrar.js
  test/               Pruebas contra PostgreSQL real (incluye la prueba de aceptación)
database/migrations/  Esquema SQL (tablas, restricciones, disparadores, vista)
frontend/             PWA: index.html, css/, js/, manifest.webmanifest, sw.js, icons/
deploy/
  nginx/              Server Blocks (siget.conf) y fragmento de proxy
  systemd/            siget.service
  cron/               Programación de respaldos
  scripts/            generar-certificados.sh, respaldo.sh, restaurar.sh, diagnostico.sh
  siget.env.example   Plantilla de variables de entorno (sin secretos reales)
docs/
  DESPLIEGUE-VM.md    Instalación paso a paso en Ubuntu (actividades 9 a 16 y ADB)
  PRUEBA-ACEPTACION.md  Los 16 pasos de la prueba empresarial
herramientas/         Generador de íconos de la PWA
```

## Modelo de datos

```
roles 1───* usuarios 1───* movimientos *───1 productos *───1 categorias
                │                ▲ (ajustes)        ▲
                │                │                  │
                └──* auditorias 1───* auditoria_detalles
usuarios 1───* bitacora           sesiones (connect-pg-simple)
```
El detalle de columnas y reglas está en [`database/migrations/001_esquema.sql`](database/migrations/001_esquema.sql).

## Instalación y despliegue en Ubuntu

La guía completa, con los comandos y las capturas que hay que tomar, está en **[docs/DESPLIEGUE-VM.md](docs/DESPLIEGUE-VM.md)**. Este es el resumen:

```bash
sudo apt update && sudo apt install -y nginx postgresql nodejs npm git openssl ufw
sudo useradd --system --home /opt/siget --shell /usr/sbin/nologin siget
sudo git clone https://github.com/ThaylorDev-s/Software-Tornilleria.git /opt/siget
cd /opt/siget/backend && sudo npm ci --omit=dev

sudo -u postgres createuser --pwprompt siget_app
sudo -u postgres createdb --owner=siget_app --template=template0 --encoding=UTF8 siget

sudo install -d -m 750 -o root -g siget /etc/siget
sudo install -m 640 -o root -g siget /opt/siget/deploy/siget.env.example /etc/siget/siget.env
sudo nano /etc/siget/siget.env   # DATABASE_URL y SESSION_SECRET (openssl rand -hex 32)

siget_cmd() { sudo -u siget bash -c "set -a; . /etc/siget/siget.env; set +a; cd /opt/siget/backend && $*"; }
siget_cmd node src/cli/migrar.js
siget_cmd node src/cli/crear-usuario.js --usuario admin --nombre \"Administrador General\"
siget_cmd node src/cli/sembrar.js --responsable admin

sudo cp /opt/siget/deploy/systemd/siget.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now siget

sudo cp /opt/siget/deploy/nginx/siget-proxy.conf /etc/nginx/snippets/
sudo cp /opt/siget/deploy/nginx/siget.conf /etc/nginx/sites-available/siget
sudo ln -s /etc/nginx/sites-available/siget /etc/nginx/sites-enabled/ && sudo rm -f /etc/nginx/sites-enabled/default
sudo bash /opt/siget/deploy/scripts/generar-certificados.sh
sudo nginx -t && sudo systemctl reload nginx

sudo install -m 644 /opt/siget/deploy/cron/siget-respaldo /etc/cron.d/siget-respaldo
sudo /opt/siget/deploy/scripts/respaldo.sh
```

## Desarrollo local

Requiere Node.js 20.6 o superior (por `--env-file`) y un PostgreSQL al que tenga acceso. En el servidor basta Node.js 18, porque las variables las entrega systemd.

```bash
cd backend
npm install
cp .env.example .env          # ajuste DATABASE_URL y SESSION_SECRET
node --env-file=.env src/cli/migrar.js
node --env-file=.env src/cli/crear-usuario.js --usuario admin --nombre "Administrador"
node --env-file=.env src/cli/sembrar.js
node --env-file=.env src/server.js   # http://127.0.0.1:3000 (sirve también el frontend)
```

### Pruebas

Las pruebas **borran** la base indicada, así que use una base de datos desechable:

```bash
TEST_DATABASE_URL=postgres://usuario:clave@127.0.0.1:5432/siget_test npm test
```
Son 25 pruebas: la prueba empresarial de aceptación completa, la validación de roles, las salidas concurrentes, la inmutabilidad del historial, la conciliación de existencias, el QR de acceso móvil, la protección CSRF y las cabeceras de seguridad.

## Seguridad

- **Secretos:** no hay credenciales en el repositorio. Viven en `/etc/siget/siget.env` (640, root:siget).
- **Red:** el backend y PostgreSQL solo escuchan en `127.0.0.1`. UFW abre únicamente 22, 80 y 443.
- **HTTPS:** TLS 1.2/1.3 con HTTP/2. HTTP redirige a HTTPS. Se envían las cabeceras HSTS, CSP, X-Frame-Options y nosniff.
- **Sesión:** cookie `HttpOnly` (JavaScript no la puede leer), `Secure` (solo viaja por HTTPS) y `SameSite=Lax`. Además, toda escritura exige `Content-Type: application/json`, lo que protege contra CSRF.
- **Contraseñas:** bcrypt con costo 12, mensaje de error genérico y límite de 10 intentos cada 15 min (aplicación) y 5 por minuto (Nginx).
- **Privilegios mínimos:** el servicio corre como el usuario `siget`, con `ProtectSystem=strict`, `NoNewPrivileges` y el código en solo lectura.
- **XSS:** la interfaz nunca usa `innerHTML` con datos, porque todo se inserta como texto.
- **SQL:** todas las consultas usan parámetros (`$1, $2…`), nunca concatenación.

## Credenciales de demostración

No hay ninguna fija. Los usuarios se crean en la instalación con `crear-usuario.js`, que pide la contraseña sin mostrarla.
