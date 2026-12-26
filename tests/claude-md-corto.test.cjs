'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const rd = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');

const claude = rd('CLAUDE.md');

test('CLAUDE.md resta sotto il tetto e ha il titolo atteso', () => {
  assert.ok(Buffer.byteLength(claude, 'utf8') <= 11500);
  assert.strictEqual(claude.split('\n')[0], '# Routing dei modelli e ICM');
});

test('CLAUDE.md cita sedi esistenti', () => {
  for (const p of [
    '.claude/routing/CONSEGNA.md',
    '.claude/routing/ICM.md',
    '.claude/skills/sviluppo-icm/SKILL.md',
    '.claude/skills/ub-mode/SKILL.md',
    '.claude/skills/ptc-locale/SKILL.md',
  ]) {
    assert.ok(claude.includes(p), `CLAUDE.md non cita ${p}`);
    assert.ok(fs.existsSync(path.join(root, ...p.split('/'))), `manca ${p}`);
  }
});

const destinazioni = {
  '.claude/routing/CONSEGNA.md': [
    /general-purpose e claude sono negati/, /ESCALATION: <tentativo precedente e nuova evidenza>/,
    /ricevuta check ICM fallita della fase vale come evidenza/, /FSR_SKIP: <motivo concreto>/,
    /Il subagent li usa prima di cercarne altri/, /`ICM_STAGE: id` su righe separate/,
    /i file di test contano nel totale dei file/, /OBIETTIVO ampio/, /lightPath\.enabled=false/,
    /sorgente del kit/, /LAVORO_LEGGERO: <motivo di almeno 20 caratteri>/, /tests fuori piano/,
    /light-path\.cjs settle/, /anche senza review/, /motivo `deleted`/,
    /crapper e mutator non si possono eseguire/, /rifiuta le coppie toccate senza motivo/,
  ],
  '.claude/skills/sviluppo-icm/SKILL.md': [
    /non cancellano la cronologia/, /ICM_SKIP non è ammesso/, /docs\/Caronte_Autopilota\.md/,
  ],
  '.claude/skills/ub-mode/SKILL.md': [
    /--receipt <dir-fase>/, /`--full` disattiva riuso/, /dereference: true/, /Keep a Log/, /UB_TOOLS_DIR/,
  ],
  '.claude/skills/ptc-locale/SKILL.md': [
    /E_SCOPE/, /icm_summary/, /file_stats/, /multi_grep/, /agent sconosciuti/, /ptc_validate/,
    /Caronte_PTC_Benchmark/,
  ],
  '.claude/routing/ICM.md': [/\[ICM:<percorso run\.json>\/<id fase>\]/, /TaskCompleted/],
};

for (const [file, res] of Object.entries(destinazioni)) {
  test(`regole spostate presenti in ${file}`, () => {
    const t = rd(...file.split('/'));
    for (const re of res) assert.match(t, re, `${file}: ${re}`);
  });
}

test('regole non imposte dal codice restano in CLAUDE.md', () => {
  for (const re of [
    /non usarlo mai per accettare il lavoro/, /solo da un prompt dell'utente/, /mai su main/,
    /Dryer: <T> coppie toccate/, /solo l'orchestratore può eseguire tutta la suite/,
    /il verify di ogni fase/, /«non eseguita»/, /\[ICM:<run\.json>\/<fase>\]/,
    /prima della prima delega della sessione/,
  ]) assert.match(claude, re, String(re));
});
