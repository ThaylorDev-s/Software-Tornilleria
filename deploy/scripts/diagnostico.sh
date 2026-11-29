#!/usr/bin/env bash
# =====================================================================
# SIGET · diagnóstico del servidor (Actividades 9 y 16 de la guía)
# Reúne en un solo archivo el estado del sistema operativo, los servicios,
# puertos, procesos, recursos y registros. Sirve como evidencia para el informe.
#
# Uso: sudo ./diagnostico.sh            -> muestra en pantalla y guarda en /var/log/siget/
# =====================================================================
set -uo pipefail

if [[ $EUID -ne 0 ]]; then echo "Ejecute con sudo." >&2; exit 1; fi
install -d -m 750 -o root -g adm /var/log/siget
SALIDA="/var/log/siget/diagnostico_$(date +%Y-%m-%d_%H-%M-%S).txt"

seccion() { printf '\n==================== %s ====================\n$ %s\n' "$1" "$2"; bash -c "$2" 2>&1; }

{
  echo "SIGET · diagnóstico generado el $(date '+%F %T %Z') en $(hostname)"

  seccion "Sistema operativo" "cat /etc/os-release"
  seccion "Kernel" "uname -r"
  seccion "Direcciones IP" "hostname -I"
  seccion "Memoria" "free -h"
  seccion "Disco" "df -h -x tmpfs -x devtmpfs"
  seccion "Carga y tiempo encendido" "uptime"
  seccion "CPU" "nproc; lscpu | grep -E 'Model name|^CPU\\(s\\)'"

  seccion "Versiones" "nginx -v; node -v; psql --version; openssl version"

  seccion "Servicio Nginx" "systemctl status nginx --no-pager --lines=5"
  seccion "Servicio SIGET (backend)" "systemctl status siget --no-pager --lines=5"
  seccion "Servicio PostgreSQL" "systemctl status 'postgresql@*' --no-pager --lines=3"
  seccion "Servicios habilitados al arranque" "systemctl is-enabled nginx siget postgresql"

  seccion "Puertos en escucha" "ss -tulpn"
  seccion "Procesos de la aplicación (CPU, memoria)" "ps -o pid,ppid,user,%cpu,%mem,rss,etime,cmd -C nginx,node,postgres --sort=-rss"
  seccion "Límites del servicio siget (cgroup)" "systemctl show siget -p MainPID -p MemoryCurrent -p MemoryMax -p TasksCurrent -p TasksMax -p NRestarts"

  seccion "Configuración de Nginx" "nginx -t"
  seccion "Salud del backend vía Nginx (HTTPS)" "curl -sk https://127.0.0.1/api/salud; echo"
  seccion "Cabeceras HTTPS" "curl -skI https://127.0.0.1/ | head -n 15"
  seccion "Redirección HTTP -> HTTPS" "curl -sI http://127.0.0.1/ | head -n 3"
  seccion "Certificado TLS" "openssl x509 -in /etc/ssl/siget/siget.crt -noout -subject -issuer -dates -ext subjectAltName"

  seccion "Base de datos: tamaño" "runuser -u postgres -- psql -X -At -c \"SELECT pg_size_pretty(pg_database_size('siget'))\""
  seccion "Base de datos: conexiones" "runuser -u postgres -- psql -X -c \"SELECT datname, usename, application_name, state FROM pg_stat_activity WHERE datname = 'siget'\""
  seccion "Base de datos: existencias" "runuser -u postgres -- psql -X -d siget -c 'SELECT * FROM v_existencias LIMIT 10'"

  seccion "Respaldos" "ls -lh /var/backups/siget/ | tail -n 8"
  seccion "Programación de respaldos" "cat /etc/cron.d/siget-respaldo | grep -v '^#'"
  seccion "Registro de respaldos" "tail -n 10 /var/log/siget/respaldo.log"

  seccion "Firewall" "ufw status verbose"

  seccion "Journal de Nginx" "journalctl -u nginx -n 30 --no-pager"
  seccion "Journal del backend" "journalctl -u siget -n 30 --no-pager"
  seccion "Errores de Nginx" "tail -n 15 /var/log/nginx/siget.error.log"
  seccion "Accesos de Nginx" "tail -n 15 /var/log/nginx/siget.access.log"
  seccion "Registro de PostgreSQL" "tail -n 15 /var/log/postgresql/postgresql-*-main.log"
} | tee "$SALIDA"

echo
echo "Diagnóstico guardado en $SALIDA"
