#!/usr/bin/env bash
# =====================================================================
# SIGET · reiniciar los datos al inventario inicial de la guía
# (para empezar limpia la prueba de aceptación en la sustentación).
#
#   1. Hace un respaldo del estado actual (se puede restaurar con restaurar.sh).
#   2. Borra y recrea la base de datos "siget".
#   3. Aplica las migraciones, crea los usuarios admin y operador
#      (pide sus contraseñas sin mostrarlas) y carga el catálogo inicial.
#
# Uso: sudo /opt/siget/deploy/scripts/reiniciar-datos.sh
# =====================================================================
set -euo pipefail
if [[ $EUID -ne 0 ]]; then echo "Ejecute con sudo." >&2; exit 1; fi

read -r -p "Se borrarán todos los movimientos y auditorías. Escriba REINICIAR para continuar: " ok
[[ "$ok" == "REINICIAR" ]] || { echo "Cancelado."; exit 1; }

/opt/siget/deploy/scripts/respaldo.sh
systemctl stop siget
runuser -u postgres -- dropdb siget
runuser -u postgres -- createdb --owner=siget_app --encoding=UTF8 --template=template0 siget

siget_cmd() { runuser -u siget -- bash -c "set -a; . /etc/siget/siget.env; set +a; cd /opt/siget/backend && $*"; }
siget_cmd node src/cli/migrar.js
echo "Contraseña del usuario admin (ADMINISTRADOR):"
siget_cmd node src/cli/crear-usuario.js --usuario admin --nombre \"Administrador General\" --rol ADMINISTRADOR
echo "Contraseña del usuario operador (OPERADOR):"
siget_cmd node src/cli/crear-usuario.js --usuario operador --nombre \"Operador de Bodega\" --rol OPERADOR
siget_cmd node src/cli/sembrar.js --responsable admin

systemctl start siget
sleep 2
systemctl --no-pager --lines=0 status siget
runuser -u postgres -- psql -d siget -c "SELECT codigo, existencia FROM productos WHERE codigo IN ('TOR-001','TUE-001','ARA-001','PER-001','REM-001') ORDER BY codigo"
echo "Datos reiniciados al inventario inicial."
