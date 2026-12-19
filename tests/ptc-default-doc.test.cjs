"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const DOC = path.join(ROOT, "docs", "Caronte_PTC_Default.md");
const MISURA = path.join(ROOT, ".icm", "ptc-locale", "03_misura", "output", "ptc-locale-001", "misura.md");

function leggi(p) {
  return fs.readFileSync(p, "utf8");
}

function sezione(testo, titolo) {
  const righe = testo.split(/\r?\n/);
  const i = righe.findIndex((r) => /^##\s/.test(r) && r.replace(/^##\s+/, "").trim() === titolo);
  if (i < 0) return null;
  let j = righe.findIndex((r, k) => k > i && /^##\s/.test(r));
  if (j < 0) j = righe.length;
  return righe.slice(i + 1, j).join("\n");
}

test("il dossier esiste", () => {
  assert.ok(fs.existsSync(DOC));
});

test("il dossier ha tutte le sezioni richieste", () => {
  const t = leggi(DOC);
  for (const titolo of [
    "Cosa è attivo di default",
    "Come funziona",
    "Come si disattiva",
    "Matrice dei profili",
    "Limiti noti",
    "Evidenze",
    "Cosa non è di default",
  ]) {
    const s = sezione(t, titolo);
    assert.ok(s !== null && s.trim().length > 0, `sezione mancante o vuota: ${titolo}`);
  }
});

test("la sezione di disattivazione cita CARONTE_PTC_MCP=off", () => {
  assert.match(sezione(leggi(DOC), "Come si disattiva"), /CARONTE_PTC_MCP=off/);
});

test("la matrice dei profili copre coordinatore, subagent non isolati e isolamento strict", () => {
  const s = sezione(leggi(DOC), "Matrice dei profili");
  assert.match(s, /coordinatore/i);
  assert.match(s, /subagent non isolati/i);
  assert.match(s, /isolamento strict/i);
});

test("i limiti noti citano ReDoS e TOCTOU", () => {
  const s = sezione(leggi(DOC), "Limiti noti");
  assert.match(s, /ReDoS/);
  assert.match(s, /TOCTOU/);
});

test("la sezione sul non di default cita la PTC dell'API", () => {
  assert.match(sezione(leggi(DOC), "Cosa non è di default"), /PTC dell'API/);
});

test("ogni percentuale del dossier compare nel file di misura", () => {
  const re = /\d+(,\d+)?\s?%/g;
  const misura = leggi(MISURA);
  const trovate = leggi(DOC).match(re) || [];
  for (const p of trovate) {
    assert.ok(misura.includes(p), `percentuale non tracciabile: ${p}`);
  }
});

test("i comandi node --test delle Evidenze nominano file di test esistenti", () => {
  const s = sezione(leggi(DOC), "Evidenze");
  const comandi = s.match(/node --test[^\n`]*/g) || [];
  assert.ok(comandi.length > 0, "nessun comando node --test citato");
  for (const c of comandi) {
    const file = c.match(/tests\/[\w.-]+\.test\.cjs/g) || [];
    assert.ok(file.length > 0, `comando senza file di test: ${c}`);
    for (const f of file) {
      assert.ok(fs.existsSync(path.join(ROOT, f)), `test inesistente: ${f}`);
    }
  }
});
