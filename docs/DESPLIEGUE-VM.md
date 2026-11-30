# Despliegue de SIGET en una máquina virtual Ubuntu

Esta guía sigue el orden de las actividades 9 a 16 de la Guía 11. Cada bloque indica qué captura tomar como evidencia (📸).
Todo se instala directamente en Ubuntu, sin Docker ni contenedores.

**Entorno de referencia:** VirtualBox en Windows, Ubuntu Server 24.04 LTS, 2 CPU, 2 GB de RAM y 20 GB de disco.

---

## 0. Crear la máquina virtual

1. Descargue la ISO de **Ubuntu Server 24.04 LTS** desde <https://ubuntu.com/download/server>.
2. En VirtualBox, cree una máquina nueva: tipo *Linux*, versión *Ubuntu (64-bit)*, 2 CPU, 2048 MB de RAM y un disco de 20 GB.
3. **Red → Adaptador 1 → Conectado a: _Adaptador puente_** (bridged), sobre la tarjeta Wi-Fi o Ethernet del PC.
   Así la VM recibe una IP de la misma red del celular (por ejemplo `192.168.1.50`), y el celular puede abrir SIGET.
4. Instale Ubuntu. Durante la instalación:
   - Active **Install OpenSSH server** para poder administrar la VM desde la terminal de Windows.
   - Cree su usuario administrador (por ejemplo `admin-siget`).
5. Al terminar, inicie sesión y averigüe la IP con `hostname -I`. Desde Windows puede conectarse con `ssh admin-siget@IP`.

> Si la red de la universidad bloquea el modo puente, use *NAT* con reenvío de puertos (anfitrión 8443 → invitado 443). En ese caso, el celular entra con la IP del PC y el puerto 8443.

---

## Actividad 9 · Preparación del sistema operativo

```bash
sudo apt update && sudo apt -y upgrade
sudo timedatectl set-timezone America/Bogota
cat /etc/os-release
uname -r
hostname -I
free -h
df -h
```
📸 Captura con la salida de los cinco comandos. Son las características del servidor que se documentan en el informe.

---

## Actividad 10 · Instalación de servicios

```bash
# Servidor web, base de datos, entorno de ejecución y herramientas
sudo apt install -y nginx postgresql nodejs npm git curl openssl ufw htop net-tools

# Versiones instaladas (evidencia)
nginx -v
psql --version
node -v
npm -v
```
📸 Versiones instaladas. Ubuntu 24.04 trae Nginx 1.24, PostgreSQL 16 y Node.js 18, y SIGET funciona con todas ellas.

### Firewall (UFW)

Solo quedan abiertos SSH (22), HTTP (80) y HTTPS (443). El backend (3000) y PostgreSQL (5432) escuchan únicamente en `127.0.0.1`.

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status verbose
```

---

## Actividad 11 · Instalación de Nginx

```bash
sudo systemctl enable --now nginx
sudo systemctl status nginx --no-pager
curl -I http://127.0.0.1
```
📸 `active (running)` y la respuesta `HTTP/1.1 200 OK` de la página por defecto de Nginx.

---

## Actividad 12 · Configuración del backend

### 12.1 Código fuente y usuario del servicio

```bash
# Usuario de sistema sin shell ni contraseña: el backend corre con privilegios mínimos.
sudo useradd --system --home /opt/siget --shell /usr/sbin/nologin siget

# Código: propiedad de root y solo lectura para el servicio.
sudo git clone https://github.com/ThaylorDev-s/Software-Tornilleria.git /opt/siget
cd /opt/siget/backend
sudo npm ci --omit=dev
sudo chown -R root:root /opt/siget
sudo chmod -R a+rX,go-w /opt/siget
ls -la /opt/siget
```

### 12.2 Base de datos PostgreSQL

```bash
sudo systemctl enable --now postgresql
sudo systemctl status postgresql --no-pager

# Usuario de la aplicación (pedirá la contraseña sin mostrarla) y base de datos propia.
sudo -u postgres createuser --pwprompt siget_app
sudo -u postgres createdb --owner=siget_app --encoding=UTF8 --template=template0 siget

# PostgreSQL solo escucha en localhost (valor por defecto en Ubuntu):
sudo ss -tlnp | grep 5432
```

### 12.3 Variables de entorno

```bash
sudo install -d -m 750 -o root -g siget /etc/siget
sudo install -m 640 -o root -g siget /opt/siget/deploy/siget.env.example /etc/siget/siget.env

# Genere el secreto de sesión y péguelo en SESSION_SECRET:
openssl rand -hex 32
sudo nano /etc/siget/siget.env      # reemplazar CAMBIAR_CLAVE_BD y SESSION_SECRET
ls -l /etc/siget/siget.env          # -rw-r----- root siget
```
El archivo con los secretos **no está en el repositorio**: solo lo leen root y el grupo `siget`.

### 12.4 Migraciones, usuarios y catálogo inicial

```bash
# Ejecuta un comando como el usuario siget, con las variables de /etc/siget/siget.env
siget_cmd() { sudo -u siget bash -c "set -a; . /etc/siget/siget.env; set +a; cd /opt/siget/backend && $*"; }

siget_cmd node src/cli/migrar.js
siget_cmd node src/cli/crear-usuario.js --usuario admin --nombre \"Administrador General\" --rol ADMINISTRADOR
siget_cmd node src/cli/crear-usuario.js --usuario operador --nombre \"Operador de Bodega\" --rol OPERADOR
siget_cmd node src/cli/sembrar.js --responsable admin
```
El último comando registra 25 referencias. Las cinco de la prueba de aceptación (TOR-001, TUE-001, ARA-001, PER-001 y REM-001) quedan con el inventario inicial que entregó el propietario, y cada una lo recibe como un movimiento de ENTRADA trazado.

Para verificar en la base de datos:
```bash
sudo -u postgres psql -d siget -c '\dt'
sudo -u postgres psql -d siget -c 'SELECT * FROM v_existencias;'
```
📸 Tablas creadas y existencias iniciales.

### 12.5 Servicio systemd (inicio automático)

```bash
sudo cp /opt/siget/deploy/systemd/siget.service /etc/systemd/system/siget.service
sudo systemctl daemon-reload
sudo systemctl enable --now siget
sudo systemctl status siget --no-pager
journalctl -u siget -n 20 --no-pager
curl -s http://127.0.0.1:3000/api/salud
```
📸 `active (running)`, el registro `backend escuchando en http://127.0.0.1:3000` y la respuesta de `/api/salud`.

El servicio corre como `siget`, se reinicia solo si falla (`Restart=on-failure`), tiene un límite de 300 MB de RAM (`MemoryMax`) y un sistema de archivos de solo lectura (`ProtectSystem=strict`).

---

## Actividad 13 · Configuración de Nginx (Server Block)

```bash
sudo cp /opt/siget/deploy/nginx/siget-proxy.conf /etc/nginx/snippets/siget-proxy.conf
sudo cp /opt/siget/deploy/nginx/siget.conf /etc/nginx/sites-available/siget
sudo ln -s /etc/nginx/sites-available/siget /etc/nginx/sites-enabled/siget
sudo rm -f /etc/nginx/sites-enabled/default
```
Nginx todavía no recarga porque falta el certificado (actividad 14).

---

## Actividad 14 · HTTPS/TLS

```bash
sudo bash /opt/siget/deploy/scripts/generar-certificados.sh "$(hostname -I | awk '{print $1}')"
sudo nginx -t
sudo systemctl reload nginx

curl -I  http://127.0.0.1/                # 301 -> https
curl -kI https://127.0.0.1/               # 200, HTTP/2 y cabeceras de seguridad
curl -k  https://127.0.0.1/api/salud
openssl s_client -connect 127.0.0.1:443 -servername localhost </dev/null 2>/dev/null | grep -E 'Protocol|Cipher'
```
📸 `nginx -t` correcto, la redirección 301, la respuesta `HTTP/2 200` y la versión de TLS negociada.

### Confiar en el certificado (PC y celular)

El script crea una **CA de laboratorio** (`/etc/ssl/siget/ca.crt`) que firma el certificado del servidor. Si instala esa CA, el navegador muestra el candado sin advertencias y la PWA se puede instalar:

- **Windows:** descargue `http://IP/siget-ca.crt`, ábralo, elija *Instalar certificado → Equipo local → Entidades de certificación raíz de confianza* y reinicie el navegador.
- **Android:** abra `http://IP/siget-ca.crt` en Chrome. Luego vaya a *Ajustes → Seguridad → Más ajustes → Cifrado y credenciales → Instalar un certificado → Certificado de CA* y elija el archivo descargado.
- **iPhone:** descargue el archivo, instálelo en *Ajustes → Perfil descargado* y actívelo en *Ajustes → General → Información → Ajustes de confianza de certificados*.

**Atajo con QR:** inicie sesión en SIGET desde el PC y pulse **▣ Celular** en la barra superior. Aparecen dos códigos QR: uno para descargar el certificado de la CA (solo la primera vez) y otro para abrir SIGET. Es el mismo mecanismo del QR del mesero en un POS.

### Si la VM se congela (Windows con Hyper-V)

Si la consola muestra «soft lockup – CPU stuck» y `VBox.log` dice «fall back to NEM», Windows tiene activo su hipervisor (WSL2, Docker o Integridad de memoria) y VirtualBox no puede usar AMD-V/VT-x. Desactive la Integridad de memoria (Seguridad de Windows → Seguridad del dispositivo → Aislamiento del núcleo), ejecute en una terminal de administrador `bcdedit /set hypervisorlaunchtype off` y reinicie. Para revertirlo: `bcdedit /set hypervisorlaunchtype auto`.

Sin instalar la CA, la aplicación igual funciona aceptando la advertencia del navegador, pero no se podrá instalar como PWA.

---

## Actividad 15 · Automatización de respaldos

```bash
# Respaldo manual (prueba del script)
sudo /opt/siget/deploy/scripts/respaldo.sh
sudo ls -lh /var/backups/siget/
sudo cat /var/log/siget/respaldo.log

# Programación con cron (02:00 todos los días y 18:30 de lunes a sábado)
sudo install -m 644 -o root -g root /opt/siget/deploy/cron/siget-respaldo /etc/cron.d/siget-respaldo
cat /etc/cron.d/siget-respaldo
systemctl status cron --no-pager
```

### Prueba de restauración (obligatoria)

```bash
ULTIMO=$(sudo ls -1t /var/backups/siget/*.dump | head -n 1)
sudo /opt/siget/deploy/scripts/restaurar.sh "$ULTIMO"
```
El script verifica la suma SHA-256 y restaura el respaldo en otra base (`siget_restauracion_prueba`). Después compara los registros de cada tabla con producción y comprueba que cada existencia cuadre con su historial de movimientos.
📸 La tabla comparativa y el mensaje `Restauración de prueba OK`.

Para demostrar que la programación funciona, descomente temporalmente la línea `*/5` en `/etc/cron.d/siget-respaldo`, espere 5 minutos y revise `respaldo.log`.

---

## Actividad 16 · Administración y diagnóstico

```bash
sudo systemctl status nginx --no-pager
sudo systemctl status siget --no-pager
sudo ss -tuln
sudo ss -tlnp                         # qué proceso usa cada puerto
sudo journalctl -u nginx -n 30 --no-pager
sudo journalctl -u siget -n 30 --no-pager
sudo tail -n 20 /var/log/postgresql/postgresql-16-main.log
free -h
df -h
htop                                  # q para salir

# Todo junto en un archivo de evidencia:
sudo bash /opt/siget/deploy/scripts/diagnostico.sh
```

| Componente | Proceso | Puerto | Interfaz | Usuario del SO |
|---|---|---|---|---|
| Nginx | `nginx` (maestro y trabajadores) | 80, 443 | todas | root / www-data |
| Backend SIGET | `node src/server.js` | 3000 | 127.0.0.1 | siget |
| PostgreSQL | `postgres` | 5432 | 127.0.0.1 | postgres |
| SSH | `sshd` | 22 | todas | root |

### Prueba de reinicio y persistencia (pasos 12 y 13 de la prueba de aceptación)

```bash
sudo systemctl restart siget nginx postgresql
sudo systemctl status siget nginx postgresql --no-pager | grep -E 'Active|●'
# o reiniciar la VM completa:
sudo reboot
```
Después del reinicio, los servicios arrancan solos (`enabled`) y los datos siguen ahí. Incluso la sesión del navegador continúa, porque las sesiones también se guardan en PostgreSQL.

---

## Actualizar el código en la VM

```bash
cd /opt/siget && sudo git pull
cd backend && sudo npm ci --omit=dev
siget_cmd node src/cli/migrar.js
sudo systemctl restart siget
```

## Reiniciar los datos antes de la sustentación

Antes de la demostración conviene partir del inventario inicial limpio. El script hace un respaldo, recrea la base, pide las contraseñas de `admin` y `operador` y carga el catálogo:

```bash
sudo /opt/siget/deploy/scripts/reiniciar-datos.sh
```

---

## Actividad 20 · Diagnóstico Android con ADB

En Windows, descargue las *SDK Platform-Tools* desde <https://developer.android.com/tools/releases/platform-tools>. En el celular, active *Opciones de desarrollador → Depuración USB* y conéctelo por cable.

```powershell
adb devices
adb shell getprop ro.build.version.release
adb shell ps -A | findstr chrome
adb shell dumpsys meminfo com.android.chrome
adb shell dumpsys battery
adb logcat -d -t 100
```
Para relacionar los resultados con SIGET, abra la app en Chrome del celular mientras ejecuta `ps` y `meminfo`: el proceso `com.android.chrome` (y su renderer `sandboxed_process`) es el que ejecuta la PWA.
