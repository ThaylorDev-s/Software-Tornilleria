#!/usr/bin/env bash
# =====================================================================
# SIGET · ajusta el certificado TLS a la IP actual del servidor.
#
# Si la VM se lleva a otra red (otro PC, la universidad, el hotspot del
# celular) recibe otra IP y el certificado deja de coincidir. Este script,
# que systemd ejecuta en cada arranque (siget-certificado.service), compara
# la IP actual con la del certificado y, si cambió, emite uno nuevo con la
# MISMA CA de laboratorio: los equipos que ya confían en esa CA siguen
# viendo el candado sin reinstalar nada.
# =====================================================================
set -euo pipefail

# Espera hasta 60 s a que la red entregue una IP.
IP=""
for _ in $(seq 1 30); do
  IP="$(hostname -I | awk '{print $1}')"
  [[ -n "$IP" ]] && break
  sleep 2
done
[[ -n "$IP" ]] || { echo "Sin IP: no se ajusta el certificado"; exit 0; }

CERT=/etc/ssl/siget/siget.crt
if [[ -f "$CERT" ]] && openssl x509 -in "$CERT" -noout -ext subjectAltName 2>/dev/null | grep -q "IP Address:${IP}\b"; then
  echo "El certificado ya corresponde a ${IP}"
  exit 0
fi

echo "La IP cambió a ${IP}: se emite un certificado nuevo"
bash /opt/siget/deploy/scripts/generar-certificados.sh "$IP"
systemctl reload nginx || systemctl restart nginx
echo "SIGET disponible en https://${IP}/"
