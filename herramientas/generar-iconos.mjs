// Genera los íconos PNG de la PWA (192, 512 y maskable) sin dependencias externas.
// Dibuja la misma tuerca hexagonal de frontend/icons/icono.svg con antialiasing por supermuestreo.
// Uso: node herramientas/generar-iconos.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const DESTINO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../frontend/icons');
const FONDO = [0x15, 0x1b, 0x24];
const LATON = [0xd9, 0x9a, 0x1e];
const LATON_OSCURO = [0xa8, 0x74, 0x0c];

function dentroHexagono(x, y, radio) {
  // Hexágono con vértice arriba, centrado en (0,0).
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const ancho = radio * Math.sqrt(3) / 2;
  return ax <= ancho && ay <= radio - ax / Math.sqrt(3);
}

function color(u, v, { escala, redondeo }) {
  // u, v en coordenadas 0..512 del diseño original.
  const x = (u - 256) / escala;
  const y = (v - 256) / escala;
  if (redondeo) {
    const r = 96;
    const cx = Math.min(Math.max(u, r), 512 - r);
    const cy = Math.min(Math.max(v, r), 512 - r);
    if ((u - cx) ** 2 + (v - cy) ** 2 > r * r) return null; // transparente
  }
  const d = Math.hypot(x, y);
  if (d <= 88) return FONDO;
  if (dentroHexagono(x, y, 184)) {
    if (dentroHexagono(x, y, 157) && !dentroHexagono(x, y, 147)) return LATON_OSCURO;
    return LATON;
  }
  return FONDO;
}

function crc32(buffer) {
  let c;
  let crc = 0xffffffff;
  for (let n = 0; n < buffer.length; n++) {
    c = (crc ^ buffer[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function bloque(tipo, datos) {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

function png(tamano, opciones) {
  const muestras = 4;
  const filas = [];
  for (let py = 0; py < tamano; py++) {
    const fila = Buffer.alloc(1 + tamano * 4);
    for (let px = 0; px < tamano; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < muestras; sy++) {
        for (let sx = 0; sx < muestras; sx++) {
          const u = ((px + (sx + 0.5) / muestras) / tamano) * 512;
          const v = ((py + (sy + 0.5) / muestras) / tamano) * 512;
          const c = color(u, v, opciones);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
        }
      }
      const total = muestras * muestras;
      const cobertura = a / 255;
      const i = 1 + px * 4;
      fila[i] = cobertura ? Math.round(r / cobertura) : 0;
      fila[i + 1] = cobertura ? Math.round(g / cobertura) : 0;
      fila[i + 2] = cobertura ? Math.round(b / cobertura) : 0;
      fila[i + 3] = Math.round(a / total);
    }
    filas.push(fila);
  }
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(tamano, 0);
  cabecera.writeUInt32BE(tamano, 4);
  cabecera[8] = 8; // bits
  cabecera[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque('IHDR', cabecera),
    bloque('IDAT', zlib.deflateSync(Buffer.concat(filas), { level: 9 })),
    bloque('IEND', Buffer.alloc(0)),
  ]);
}

fs.writeFileSync(path.join(DESTINO, 'icono-96.png'), png(96, { escala: 1, redondeo: true }));
fs.writeFileSync(path.join(DESTINO, 'icono-192.png'), png(192, { escala: 1, redondeo: true }));
fs.writeFileSync(path.join(DESTINO, 'icono-512.png'), png(512, { escala: 1, redondeo: true }));
// Maskable: fondo completo y la tuerca dentro de la zona segura (80 %).
fs.writeFileSync(path.join(DESTINO, 'icono-maskable-512.png'), png(512, { escala: 1.3, redondeo: false }));
console.log('Íconos generados en', DESTINO);
