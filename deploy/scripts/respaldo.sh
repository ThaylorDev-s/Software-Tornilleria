#!/usr/bin/env bash
# =====================================================================
# SIGET · respaldo de la base de datos PostgreSQL
#
# - Genera siget_AAAA-MM-DD_HH-MM-SS.dump (formato custom de pg_dump, comprimido).
# - Calcula su suma SHA-256 para detectar corrupción.
# - Verifica que el archivo sea legible por pg_restore.
# - Borra los respaldos con más de RETENCION_DIAS días.
# - Deja todo registrado en /var/log/siget/respaldo.log
#
# Se ejecuta como root (cron) y usa el usuario del sistema "postgres" por
# autenticación peer: no hay contraseñas escritas en el script.
#
# Uso manual: sudo /opt/siget/deploy/scripts/respaldo.sh
# =====================================================================
set -euo pipefail

BD="${SIGET_BD:-siget}"
DESTINO="${SIGET_RESPALDOS:-/var/backups/siget}"
RETENCION_DIAS="${SIGET_RETENCION_DIAS:-14}"
LOG="${SIGET_LOG_RESPALDO:-/var/log/siget/respaldo.log}"

FECHA="$(date +%Y-%m-%d_%H-%M-%S)"
ARCHIVO="${DESTINO}/siget_${FECHA}.dump"

umask 077
install -d -m 700 -o root -g root "$DESTINO"
install -d -m 750 -o root -g adm "$(dirname "$LOG")"

registrar() { echo "$(date '+%F %T') [respaldo] $*" | tee -a "$LOG"; }
fallo() { registrar "ERROR: $*"; rm -f "${ARCHIVO}.tmp"; exit 1; }
trap 'fallo "el respaldo se interrumpió (línea $LINENO)"' ERR

if [[ $EUID -ne 0 ]]; then
  echo "Ejecute con sudo." >&2
  exit 1
fi

registrar "Inicio del respaldo de la base '${BD}'"
INICIO=$(date +%s)

# pg_dump corre como "postgres"; la salida la escribe root en el directorio protegido.
runuser -u postgres -- pg_dump --format=custom --compress=9 --dbname="$BD" > "${ARCHIVO}.tmp"
mv "${ARCHIVO}.tmp" "$ARCHIVO"

# Verificación: el archivo debe poder listarse por pg_restore.
OBJETOS=$(pg_restore --list "$ARCHIVO" | grep -c ' TABLE DATA ' || true)
[[ "$OBJETOS" -gt 0 ]] || fallo "el respaldo no contiene datos de tablas"

( cd "$DESTINO" && sha256sum "$(basename "$ARCHIVO")" > "$(basename "$ARCHIVO").sha256" )

TAMANO=$(du -h "$ARCHIVO" | cut -f1)
DURACION=$(( $(date +%s) - INICIO ))
registrar "OK ${ARCHIVO} (${TAMANO}, ${OBJETOS} tablas con datos, ${DURACION}s)"

# Retención: elimina respaldos antiguos.
BORRADOS=$(find "$DESTINO" -maxdepth 1 -name 'siget_*.dump*' -mtime "+${RETENCION_DIAS}" -print -delete | wc -l)
[[ "$BORRADOS" -eq 0 ]] || registrar "Retención: ${BORRADOS} archivo(s) con más de ${RETENCION_DIAS} días eliminados"

registrar "Respaldos disponibles: $(find "$DESTINO" -maxdepth 1 -name 'siget_*.dump' | wc -l)"
