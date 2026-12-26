'use strict';
// Estrattore zip puro: directory centrale e zlib, nessuna dipendenza.
const zlib = require('node:zlib');

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

// Cerca la firma EOCD dalla coda (commento fino a 65535 byte).
function findEocd(buf) {
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) if (buf.readUInt32LE(i) === EOCD) return i;
  throw new Error('zip non valido: EOCD assente');
}

function readCentral(buf, pos) {
  if (buf.readUInt32LE(pos) !== CENTRAL) throw new Error('zip non valido: directory centrale');
  const nameLen = buf.readUInt16LE(pos + 28);
  const extraLen = buf.readUInt16LE(pos + 30);
  const commentLen = buf.readUInt16LE(pos + 32);
  const entry = {
    name: buf.toString('utf8', pos + 46, pos + 46 + nameLen),
    method: buf.readUInt16LE(pos + 10),
    crc32: buf.readUInt32LE(pos + 16),
    compressedSize: buf.readUInt32LE(pos + 20),
    size: buf.readUInt32LE(pos + 24),
    offset: buf.readUInt32LE(pos + 42),
  };
  return { entry, next: pos + 46 + nameLen + extraLen + commentLen };
}

function readEntries(buf) {
  const eocd = findEocd(buf);
  const count = buf.readUInt16LE(eocd + 10);
  const dirOffset = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || dirOffset === 0xffffffff) throw new Error('zip64 non supportato');
  const entries = [];
  let pos = dirOffset;
  for (let i = 0; i < count; i++) {
    const { entry, next } = readCentral(buf, pos);
    entries.push(entry);
    pos = next;
  }
  return entries;
}

// Dati compressi dell'entry: salta l'header locale.
function rawData(buf, entry) {
  if (buf.readUInt32LE(entry.offset) !== LOCAL) throw new Error('zip non valido: header locale');
  const start = entry.offset + 30 + buf.readUInt16LE(entry.offset + 26) + buf.readUInt16LE(entry.offset + 28);
  return buf.subarray(start, start + entry.compressedSize);
}

function extract(buf, entry) {
  if (entry.method !== 0 && entry.method !== 8) throw new Error(`metodo zip non supportato: ${entry.method}`);
  const raw = rawData(buf, entry);
  const data = entry.method === 0 ? Buffer.from(raw) : zlib.inflateRawSync(raw);
  if (data.length !== entry.size) throw new Error(`dimensione errata per ${entry.name}`);
  return data;
}

module.exports = { readEntries, extract };
