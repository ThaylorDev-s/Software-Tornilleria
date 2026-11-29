import os from 'node:os';
import { Router } from 'express';
import QRCode from 'qrcode';

// Adaptadores que un celular no puede alcanzar (se listan al final).
const VIRTUAL = /virtual|vethernet|vmware|hyper-v|wsl|docker|vbox|veth|br-/i;
const LOCALES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
// Solo nombres de host o IPv4 simples: no se confía a ciegas en la cabecera Host.
const HOST_VALIDO = /^[a-z0-9.-]{1,253}$/i;

// IPv4 de la red local del servidor (Wi-Fi / Ethernet primero).
function ipsLan() {
  const lista = [];
  for (const [nombre, interfaces] of Object.entries(os.networkInterfaces())) {
    for (const i of interfaces ?? []) {
      if (i.family === 'IPv4' && !i.internal) lista.push({ ip: i.address, virtual: VIRTUAL.test(nombre) });
    }
  }
  return lista.sort((a, b) => Number(a.virtual) - Number(b.virtual)).map((e) => e.ip);
}

const svgQr = (texto) => QRCode.toString(texto, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });

// Dirección (y código QR) para abrir SIGET desde un celular de la misma red.
// Es la misma idea del QR del mesero en un POS: el QR solo contiene la URL del servidor.
export function rutasAcceso() {
  const router = Router();

  router.get('/', async (req, res) => {
    const protocolo = req.protocol; // "https" detrás de Nginx (trust proxy + X-Forwarded-Proto)
    let hostname = '';
    let puerto = '';
    try {
      const url = new URL(`${protocolo}://${req.get('host') ?? ''}`);
      hostname = url.hostname;
      puerto = url.port;
    } catch {
      hostname = '';
    }

    const desdeLocal = !hostname || LOCALES.has(hostname) || !HOST_VALIDO.test(hostname);
    const hosts = desdeLocal ? ipsLan() : [hostname];
    const sufijoPuerto = puerto ? `:${puerto}` : '';

    const direcciones = await Promise.all(hosts.slice(0, 3).map(async (host) => {
      const url = `${protocolo}://${host}${sufijoPuerto}/`;
      const certificado = protocolo === 'https' ? `http://${host}/siget-ca.crt` : null;
      return {
        url,
        qr: await svgQr(url),
        certificado,
        qrCertificado: certificado ? await svgQr(certificado) : null,
      };
    }));

    res.json({ direcciones, desdeLocal });
  });

  return router;
}
