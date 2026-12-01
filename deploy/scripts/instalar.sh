#!/usr/bin/env bash
# =====================================================================
# SIGET · instalador completo en Ubuntu Server 24.04 (un solo comando)
#
# Hace, en orden, las actividades 9 a 15 de la Guía 11: servicios, firewall,
# código, PostgreSQL, variables de entorno, migraciones, usuarios, catálogo,
# systemd, Nginx con HTTPS, certificado según la IP y respaldos con cron.
# Es idempotente: si algo falla (por ejemplo la red), se vuelve a ejecutar.
#
# Uso (en un Ubuntu recién instalado, con internet):
#   curl -fsSL https://raw.githubusercontent.com/ThaylorDev-s/Software-Tornilleria/main/deploy/scripts/instalar.sh -o instalar.sh
#   sudo bash instalar.sh
# Pide las contraseñas de los usuarios admin y operador de SIGET sin mostrarlas.
# =====================================================================
set -euo pipefail
if [[ $EUID -ne 0 ]]; then echo "Ejecute con sudo." >&2; exit 1; fi
export DEBIAN_FRONTEND=noninteractive
paso() { printf '\n\033[1;33m==== %s ====\033[0m\n' "$*"; }

paso "Actividad 9: preparación del sistema"
timedatectl set-timezone America/Bogota
apt-get update -q
apt-get -y -q upgrade
cat /etc/os-release | head -n 2; uname -r; hostname -I; free -h; df -h /

paso "Actividad 10: instalación de servicios"
apt-get install -y -q nginx postgresql nodejs npm git curl openssl ufw htop net-tools
nginx -v; psql --version; node -v; npm -v

paso "Firewall UFW"
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
ufw status verbose

paso "Actividad 11: Nginx"
systemctl enable --now nginx
curl -sI http://127.0.0.1 | head -n 1

paso "Actividad 12.1: código y usuario del servicio"
id siget >/dev/null 2>&1 || useradd --system --home /opt/siget --shell /usr/sbin/nologin siget
if [ -d /opt/siget/.git ]; then git -C /opt/siget pull --ff-only; else git clone https://github.com/ThaylorDev-s/Software-Tornilleria.git /opt/siget; fi
( cd /opt/siget/backend && npm ci --omit=dev --no-audit --no-fund --fetch-timeout=600000 --fetch-retries=6 --fetch-retry-mintimeout=20000 )
chown -R root:root /opt/siget
chmod -R a+rX,go-w /opt/siget

paso "Actividad 12.2: PostgreSQL"
systemctl enable --now postgresql
NUEVA_BD=0
if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname = 'siget_app'" | grep -q 1; then
  CLAVE_BD="$(openssl rand -hex 24)"
  # La clave viaja por la entrada estándar, no como argumento (no aparece en ps).
  runuser -u postgres -- psql -q <<SQL
CREATE ROLE siget_app LOGIN PASSWORD '${CLAVE_BD}';
SQL
  NUEVA_BD=1
fi
if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'siget'" | grep -q 1; then
  runuser -u postgres -- createdb --owner=siget_app --encoding=UTF8 --template=template0 siget
fi
ss -tlnp | grep 5432

paso "Actividad 12.3: variables de entorno"
install -d -m 750 -o root -g siget /etc/siget
if [ ! -f /etc/siget/siget.env ]; then
  [ "$NUEVA_BD" = 1 ] || { echo "Falta /etc/siget/siget.env y el rol ya existía: revise la clave a mano." >&2; exit 1; }
  install -m 640 -o root -g siget /opt/siget/deploy/siget.env.example /etc/siget/siget.env
  sed -i "s|CAMBIAR_CLAVE_BD|${CLAVE_BD}|; s|CAMBIAR_POR_64_CARACTERES_ALEATORIOS|$(openssl rand -hex 32)|" /etc/siget/siget.env
fi
ls -l /etc/siget/siget.env

paso "Actividad 12.4: migraciones, usuarios y catálogo"
siget_cmd() { runuser -u siget -- bash -c "set -a; . /etc/siget/siget.env; set +a; cd /opt/siget/backend && $*"; }
siget_cmd node src/cli/migrar.js
if ! runuser -u postgres -- psql -d siget -tAc "SELECT 1 FROM usuarios WHERE usuario = 'admin'" | grep -q 1; then
  echo "Contraseña para el usuario admin de SIGET (ADMINISTRADOR):"
  siget_cmd node src/cli/crear-usuario.js --usuario admin --nombre \"Administrador General\" --rol ADMINISTRADOR < /dev/tty
  echo "Contraseña para el usuario operador de SIGET (OPERADOR):"
  siget_cmd node src/cli/crear-usuario.js --usuario operador --nombre \"Operador de Bodega\" --rol OPERADOR < /dev/tty
fi
siget_cmd node src/cli/sembrar.js --responsable admin
runuser -u postgres -- psql -d siget -c '\dt'

paso "Actividad 12.5: servicio systemd"
cp /opt/siget/deploy/systemd/siget.service /etc/systemd/system/siget.service
systemctl daemon-reload
systemctl enable siget
systemctl restart siget
sleep 2
systemctl --no-pager --lines=5 status siget
curl -s http://127.0.0.1:3000/api/salud; echo

paso "Actividades 13 y 14: Nginx + HTTPS"
cp /opt/siget/deploy/nginx/siget-proxy.conf /etc/nginx/snippets/siget-proxy.conf
cp /opt/siget/deploy/nginx/siget.conf /etc/nginx/sites-available/siget
ln -sf /etc/nginx/sites-available/siget /etc/nginx/sites-enabled/siget
rm -f /etc/nginx/sites-enabled/default
IP="$(hostname -I | awk '{print $1}')"
bash /opt/siget/deploy/scripts/ajustar-certificado-ip.sh
cp /opt/siget/deploy/systemd/siget-certificado.service /etc/systemd/system/siget-certificado.service
systemctl daemon-reload
systemctl enable siget-certificado
nginx -t
systemctl reload nginx
curl -sI http://127.0.0.1/ | head -n 2
curl -skI https://127.0.0.1/ | head -n 1
curl -sk https://127.0.0.1/api/salud; echo

paso "Actividad 15: respaldos"
install -m 644 -o root -g root /opt/siget/deploy/cron/siget-respaldo /etc/cron.d/siget-respaldo
/opt/siget/deploy/scripts/respaldo.sh
ULTIMO="$(ls -1t /var/backups/siget/*.dump | head -n 1)"
/opt/siget/deploy/scripts/restaurar.sh "$ULTIMO"

paso "Listo"
echo "SIGET disponible en: https://${IP}/"
