#!/usr/bin/env bash
# =====================================================================
# SIGET · restauración de un respaldo
#
# Modo PRUEBA (por defecto, no toca producción):
#   sudo ./restaurar.sh /var/backups/siget/siget_2026-11-30_02-00-00.dump
#   -> verifica la suma SHA-256, restaura en la base "siget_restauracion_prueba",
#      compara conteos con la base en producción y comprueba que cada existencia
#      coincide con su historial de movimientos.
#
# Modo PRODUCCIÓN (recuperación ante desastre):
#   sudo ./restaurar.sh ARCHIVO --produccion
#   -> detiene el backend, reemplaza la base "siget" por el respaldo y lo vuelve a iniciar.
# =====================================================================
set -euo pipefail

ARCHIVO="${1:-}"
MODO="${2:---prueba}"
BD="${SIGET_BD:-siget}"
BD_PRUEBA="siget_restauracion_prueba"
DUENO="${SIGET_BD_USUARIO:-siget_app}"
LOG="${SIGET_LOG_RESPALDO:-/var/log/siget/respaldo.log}"

registrar() { echo "$(date '+%F %T') [restaurar] $*" | tee -a "$LOG"; }
psql_pg() { runuser -u postgres -- psql -v ON_ERROR_STOP=1 -X -q "$@"; }

if [[ $EUID -ne 0 ]]; then echo "Ejecute con sudo." >&2; exit 1; fi
if [[ -z "$ARCHIVO" || ! -f "$ARCHIVO" ]]; then
  echo "Uso: sudo $0 ARCHIVO.dump [--prueba|--produccion]" >&2
  echo "Respaldos disponibles:" >&2
  ls -1t /var/backups/siget/*.dump 2>/dev/null | head -n 10 >&2 || true
  exit 1
fi

# 1. Integridad del archivo.
if [[ -f "${ARCHIVO}.sha256" ]]; then
  ( cd "$(dirname "$ARCHIVO")" && sha256sum --check --quiet "$(basename "$ARCHIVO").sha256" )
  registrar "Suma SHA-256 verificada: $(basename "$ARCHIVO")"
else
  registrar "ADVERTENCIA: no hay archivo .sha256 para $(basename "$ARCHIVO")"
fi

# pg_restore corre como postgres: necesita leer el archivo.
TEMPORAL="$(mktemp /tmp/siget_restaurar_XXXX.dump)"
trap 'rm -f "$TEMPORAL"' EXIT
cp "$ARCHIVO" "$TEMPORAL"
chown postgres "$TEMPORAL"

consultar() {
  runuser -u postgres -- psql -X -At -d "$1" -c "$2"
}

if [[ "$MODO" == "--prueba" ]]; then
  registrar "Restauración de PRUEBA en '${BD_PRUEBA}'"
  psql_pg -c "DROP DATABASE IF EXISTS ${BD_PRUEBA};"
  psql_pg -c "CREATE DATABASE ${BD_PRUEBA} OWNER ${DUENO} TEMPLATE template0 ENCODING 'UTF8';"
  runuser -u postgres -- pg_restore --exit-on-error --no-owner --role="$DUENO" -d "$BD_PRUEBA" "$TEMPORAL"

  echo
  printf '%-22s %12s %12s\n' "Tabla" "Respaldo" "Producción"
  for tabla in usuarios productos movimientos auditorias auditoria_detalles bitacora; do
    r=$(consultar "$BD_PRUEBA" "SELECT COUNT(*) FROM ${tabla}")
    p=$(consultar "$BD" "SELECT COUNT(*) FROM ${tabla}" 2>/dev/null || echo "-")
    printf '%-22s %12s %12s\n' "$tabla" "$r" "$p"
  done

  DESCUADRES=$(consultar "$BD_PRUEBA" "
    SELECT COUNT(*) FROM productos p
     WHERE p.existencia <> COALESCE((SELECT SUM(CASE WHEN m.tipo IN ('ENTRADA','AJUSTE_ENTRADA')
                                                     THEN m.cantidad ELSE -m.cantidad END)
                                       FROM movimientos m WHERE m.producto_id = p.id), 0)")
  echo
  echo "Existencias de las 5 referencias de la prueba de aceptación en el respaldo:"
  consultar "$BD_PRUEBA" "SELECT codigo || ': ' || existencia FROM productos
                          WHERE codigo IN ('TOR-001','TUE-001','ARA-001','PER-001','REM-001') ORDER BY codigo"
  echo
  if [[ "$DESCUADRES" == "0" ]]; then
    registrar "Restauración de prueba OK: todas las existencias coinciden con su historial"
  else
    registrar "ERROR: ${DESCUADRES} producto(s) con existencia distinta a su historial"
    exit 1
  fi
  echo "Puede borrar la base de prueba con: sudo -u postgres dropdb ${BD_PRUEBA}"

elif [[ "$MODO" == "--produccion" ]]; then
  echo "ATENCIÓN: se reemplazará la base '${BD}' por el contenido de $(basename "$ARCHIVO")."
  read -r -p "Escriba RESTAURAR para continuar: " confirmacion
  [[ "$confirmacion" == "RESTAURAR" ]] || { echo "Cancelado."; exit 1; }

  registrar "Restauración de PRODUCCIÓN desde $(basename "$ARCHIVO")"
  # Respaldo de seguridad del estado actual antes de reemplazarlo.
  "$(dirname "$0")/respaldo.sh" || registrar "ADVERTENCIA: no se pudo respaldar el estado actual"

  systemctl stop siget
  psql_pg -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${BD}' AND pid <> pg_backend_pid();" >/dev/null
  psql_pg -c "DROP DATABASE ${BD};"
  psql_pg -c "CREATE DATABASE ${BD} OWNER ${DUENO} TEMPLATE template0 ENCODING 'UTF8';"
  runuser -u postgres -- pg_restore --exit-on-error --no-owner --role="$DUENO" -d "$BD" "$TEMPORAL"
  systemctl start siget
  sleep 2
  systemctl --no-pager --lines=0 status siget || true
  registrar "Restauración de producción completada"
else
  echo "Modo desconocido: $MODO (use --prueba o --produccion)" >&2
  exit 1
fi
