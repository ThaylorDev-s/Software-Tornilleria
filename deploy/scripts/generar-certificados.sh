#!/usr/bin/env bash
# =====================================================================
# SIGET · certificados TLS de laboratorio
#
# Crea una Autoridad Certificadora (CA) propia y con ella firma el certificado
# del servidor para la IP de la máquina virtual. Instalando ca.crt en el
# computador y en el celular, el navegador confía en https://IP sin advertencias,
# y eso permite instalar la PWA (el service worker exige un contexto seguro).
#
# En un VPS con dominio público se usaría Let's Encrypt:
#   sudo apt install -y certbot python3-certbot-nginx
#   sudo certbot --nginx -d inventario.ejemplo.com
#
# Uso: sudo ./generar-certificados.sh 192.168.1.50
# =====================================================================
set -euo pipefail

IP="${1:-}"
if [[ -z "$IP" ]]; then
  IP="$(hostname -I | awk '{print $1}')"
  echo "No se indicó IP; se usará la primera IP del servidor: $IP"
fi
if [[ $EUID -ne 0 ]]; then
  echo "Ejecute con sudo." >&2
  exit 1
fi

DIR=/etc/ssl/siget
install -d -m 755 -o root -g root "$DIR"
cd "$DIR"
umask 077

# 1. CA de laboratorio (válida ~2 años). Su llave privada nunca sale del servidor.
if [[ ! -f ca.key ]]; then
  openssl genrsa -out ca.key 4096
  openssl req -x509 -new -key ca.key -sha256 -days 825 \
    -subj "/C=CO/O=Tornilleria El Tornillo Maestro (laboratorio)/CN=SIGET CA de laboratorio" \
    -addext "basicConstraints=critical,CA:TRUE" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -out ca.crt
  echo "CA de laboratorio creada."
else
  echo "Se reutiliza la CA existente."
fi

# 2. Certificado del servidor para la IP (máx. 397 días: límite que aceptan los navegadores).
cat > siget.ext <<EOF
basicConstraints=CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=IP:${IP},IP:127.0.0.1,DNS:localhost,DNS:siget.local
EOF

openssl genrsa -out siget.key 2048
openssl req -new -key siget.key -subj "/C=CO/O=Tornilleria El Tornillo Maestro/CN=${IP}" -out siget.csr
openssl x509 -req -in siget.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -days 397 -sha256 -extfile siget.ext -out siget.crt
rm -f siget.csr siget.ext

# Llaves privadas: solo root. Certificados (públicos): lectura para todos.
chmod 600 ca.key siget.key
chmod 644 ca.crt siget.crt

echo
echo "Certificado emitido para: $IP"
openssl x509 -in siget.crt -noout -subject -issuer -dates -ext subjectAltName
echo
echo "Siguiente paso: sudo nginx -t && sudo systemctl reload nginx"
echo "Instale la CA en el celular descargándola de: http://${IP}/siget-ca.crt"
