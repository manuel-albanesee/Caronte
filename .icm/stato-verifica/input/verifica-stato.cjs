#!/usr/bin/env node
'use strict';
// Verify della fase 01_documenti (run stato-verifica-001). Sola lettura.
// Esce con 0 e stampa OK se VERIFICA.md, il dossier di isolamento e l'handoff
// riportano lo stato reale di CI e MXC; altrimenti esce con 1 ed elenca i motivi.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..', '..', '..');
const problems = [];

function read(rel) {
  try { return fs.readFileSync(path.join(root, rel), 'utf8'); }
  catch (e) { problems.push(rel + ': file mancante'); return ''; }
}
function has(label, text, s) { if (!text.includes(s)) problems.push(label + ': manca "' + s + '"'); }
function lacks(label, text, s) { if (text.includes(s)) problems.push(label + ': testo superato ancora presente "' + s + '"'); }
function lineStarting(lines, prefix) { return lines.find((l) => l.startsWith(prefix)); }
function section(text, heading) {
  const i = text.indexOf('\n' + heading + '\n');
  if (i < 0) return '';
  const rest = text.slice(i + heading.length + 2);
  const j = rest.search(/\n## /);
  return j < 0 ? rest : rest.slice(0, j);
}
function emDashes(text) { return (text.match(/\u2014/g) || []).length; }

const ROWS = [
  '| ubuntu-latest | 22.24.0 | 2085 | 2079 | 0 | 6 |',
  '| ubuntu-latest | 24.24.0 | 2085 | 2079 | 0 | 6 |',
  '| windows-latest | 22.24.0 | 2085 | 2052 | 0 | 33 |',
  '| windows-latest | 24.24.0 | 2085 | 2052 | 0 | 33 |',
];

// VERIFICA.md
const V = 'VERIFICA.md';
const v = read(V);
const vl = v.split(/\r?\n/);
if (vl[0] !== '# Verifica Caronte 2.4.0') problems.push(V + ': la riga 1 deve restare "# Verifica Caronte 2.4.0"');
const iStato = v.indexOf('## Stato attuale (26 dicembre 2026)');
const iMxc = v.indexOf('### MXC su Windows');
const iStorico = v.indexOf('18 novembre 2026.');
const iPiano = v.indexOf('## Piano di supervisione e ripresa');
if (iStato < 0) problems.push(V + ': manca la sezione "## Stato attuale (26 dicembre 2026)"');
if (iMxc < 0) problems.push(V + ': manca la sezione "### MXC su Windows"');
if (iStorico < 0 || iPiano < 0) problems.push(V + ': mancano i dati storici del 18 novembre 2026 o il Piano di supervisione');
if (iStato >= 0 && iMxc >= 0 && iStorico >= 0 && iPiano >= 0 && !(iStato < iMxc && iMxc < iStorico && iStorico < iPiano)) {
  problems.push(V + ': lo stato attuale e la sezione MXC devono stare in cima, prima delle prove storiche del 18 novembre 2026');
}
const vTop = iStato >= 0 && iStorico > iStato ? v.slice(iStato, iStorico) : '';
for (const r of ROWS) has(V + ' (stato attuale)', vTop, r);
for (const s of [
  'Run GitHub Actions 51918598501',
  'commit 8a6ec4d',
  'Le sezioni successive sono le prove storiche della versione 2.4.0',
  'I test saltati non contano come superati.',
  'La CI quindi non attesta il confinamento reale',
  'La prova di MXC su Windows con PSEC non è stata eseguita.',
  'issue 18',
  'Windows ProcessContainer non disponibile: PSEC non abilitato',
  '`.github/workflows/mxc-windows-psec.yml`',
  'non ha esecuzioni',
  'build 26200 è una prova storica e parziale',
  'la fase 05 (varianti UI granulari) non è stata eseguita',
]) has(V + ' (stato attuale)', vTop, s);
for (const s of [
  '70 test', '67 test', '63 test',
  'Esecuzione completa locale precedente',
  '141 test, 137 superati, 0 falliti, 4 saltati',
  'Per i conteggi attuali vedi la sezione "Stato attuale (26 dicembre 2026)" in cima.',
]) has(V, v, s);
for (const s of ['Ultima esecuzione completa', 'non il totale attuale']) lacks(V, v, s);
if (emDashes(v) > 7) problems.push(V + ': aggiunto un trattino lungo');

// Dossier
const D = 'docs/Caronte_Dossier_Accettazione_Isolamento.md';
const d = read(D);
const dl = d.split(/\r?\n/);
function lineHas(prefix, frags) {
  const l = lineStarting(dl, prefix);
  if (!l) { problems.push(D + ': manca la riga che inizia con "' + prefix + '"'); return; }
  for (const f of frags) if (!l.includes(f)) problems.push(D + ': la riga "' + prefix + '" non contiene "' + f + '"');
}
lineHas('Stato: dossier aggiornato al 2026-12-26', ['run 51918598501', 'del 2026-12-16']);
lineHas('| V17 |', [
  'Matrice CI: ESEGUITA su main il 2026-12-26 (run 51918598501',
  '2085 test per job, 0 falliti',
  'Rollback: ESEGUITO su questo host (tests/isolation-rollback.test.cjs, Node 22.23.5, Windows)',
  '305 test, 301 pass',
]);
lineHas('- MXC, varianti UI granulari (fase 05) e PowerShell: NON eseguite.', [
  'La prova di MXC su Windows con PSEC non e stata eseguita: il rinvio e tracciato nella issue 18.',
]);
const matrice = section(d, '## Matrice CI');
if (!matrice) problems.push(D + ': manca la sezione "## Matrice CI"');
for (const r of ROWS) has(D + ' (Matrice CI)', matrice, r);
for (const s of [
  'Esito letto il 2026-12-26: run 51918598501',
  'I test saltati non contano come superati.',
  'sandlock non presente sul runner, ENOENT',
  'la sonda MXC (PSEC non abilitato)',
  'Il workflow `.github/workflows/mxc-windows-psec.yml`',
  'non ha esecuzioni',
  'Node 22.23.5',
]) has(D + ' (Matrice CI)', matrice, s);
lineHas('- Supporto Node 22: non decisa.', ['Node 22.24.0 su ubuntu e windows, 0 falliti', 'attestato solo in WSL2']);
const nonEseguito = section(d, '## Non eseguito');
has(D + ' (Non eseguito)', nonEseguito, 'La CI ospitata non rientra piu qui: e stata eseguita su main il 2026-12-26');
has(D + ' (Non eseguito)', nonEseguito, 'I test con Sandlock reale sono eseguiti solo localmente in WSL2 e NON in una CI ospitata.');
lacks(D, d, 'La suite completa su Linux e Node 24 e Sandlock');
for (const s of [
  'Per la CI GitHub (ubuntu/windows x Node 22/24) vedi la sezione Matrice CI.',
  'wsb.exe e PSEC (rinviati su richiesta, issue 18)',
  '- Non attestati: MXC fase 05 (PSEC assente), V18, confinamento reale in CI',
  '- MXC/PSEC (rinviato su richiesta dell\'utente, issue 18;',
  '- (Esito CI ospitata letto il 2026-12-26: vedi sezione Matrice CI.',
  '213 test passati',
  'V18 | Pilota',
]) has(D, d, s);
for (const s of [
  'nessun esito letto',
  'non e stata letta alcuna evidenza',
  'NON eseguita da questa fase',
  "l'esito CI resta da leggere",
  'riportati dall\'orchestratore, non qui',
  "le riporta l'orchestratore",
  'V18, CI ospitata.',
]) lacks(D, d, s);
// Righe che devono restare identiche (sha256 della riga originale a main 8a6ec4d).
const INVARIANTI = [
  ['| V05 |', '13c453985934ee156d1802f262c6cd73d3205c3014fcd52a053ea06235f98287'],
  ['- Sandlock con Node 22 (evidenza del 2026-12-18', '53e4c9c1763da0e2115fd1f5730b777f8865220d2765843f8ea3248ee6e564d5'],
  ['- MXC ProcessContainer: provato su un host Windows build 26200', '9271942aca3e121022d2547d18ecf1a64be6d2130ec08526bb1bc661f186cd32'],
  ['- Sandlock: eseguito e attestato SOLO su questo host/kernel', '62d7b8a97fd9f09b3cb245964a3e6fe218c36921c18933901e2faf89e752662c'],
];
for (const [prefix, sha] of INVARIANTI) {
  const l = lineStarting(dl, prefix);
  if (!l || crypto.createHash('sha256').update(l).digest('hex') !== sha) problems.push(D + ': la riga "' + prefix + '" deve restare identica');
}
if (emDashes(d) > 0) problems.push(D + ': aggiunto un trattino lungo');

// Handoff
const H = '.icm/stato-verifica/01_documenti/output/stato-verifica-001/handoff.md';
const h = read(H);
if (h) has(H, h, 'Tool di qualita: non richiesti, documentazione senza logica.');

if (problems.length) {
  console.error('FALLITO (' + problems.length + ' motivi):\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('OK');
