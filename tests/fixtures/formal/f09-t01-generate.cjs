'use strict';
// Generatore della matrice T01 (F09): valuta ogni riga contro un kit e produce f09-t01-decisions.json.
// Uso: node f09-t01-generate.cjs --kit <dir> --out <file>   (il kit deve avere HEAD a5e3d1c)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const BASE = 'a5e3d1c';
const RUN = 'mcp__ptc__ptc_run';
const VALIDATE = 'mcp__ptc__ptc_validate';

// ---- Brief ----
function brief({ input = [], vincoli = ['ROUTING: ricerca'], skip = false, drop, order } = {}) {
  const parts = {
    OBIETTIVO: 'Cercare i riferimenti a una funzione nel repository.',
    INPUT: ['ECC_QUERY: search code references', 'ECC_TOOLS: []', ...(skip ? ['FSR_SKIP: indice FSR non installato nel container'] : []), ...input].join('\n'),
    FATTI: 'Il repository contiene solo file di esempio.',
    VINCOLI: vincoli.join('\n'),
    USCITA: 'Elenco dei file con i riferimenti trovati.',
    VERIFICA: 'Controllo a campione di due riferimenti.',
  };
  let keys = Object.keys(parts).filter(k => k !== drop);
  if (order) keys = order;
  return keys.map(k => k + ': ' + parts[k]).join('\n');
}
const agent = (type, prompt, extra = {}) => root => ({
  hook_event_name: 'PreToolUse', session_id: 's1', cwd: root, tool_name: 'Agent', tool_input: { subagent_type: type, prompt }, ...extra,
});
const worker = (type, tool) => root => ({
  hook_event_name: 'PreToolUse', session_id: 's1', cwd: root, agent_id: 'w1', agent_type: type, tool_name: tool, tool_input: { plan: { calls: [] } },
});
const coordinator = (tool, input) => root => ({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: root, tool_name: tool, tool_input: input });

const ROWS = [];
const add = (id, ingresso, evento, env = {}, stato = {}) => ROWS.push({ id, ingresso, evento, env, stato });

// ---- E: enforceWorker ----
const WORKERS = ['ricerca-haiku', 'Explore', 'decisione-opus', 'implementazione-sonnet', 'implementazione-haiku', 'ecc-tdd-guide',
  'ecc-build-error-resolver', 'ecc-java-build-resolver', 'ricerca-web-haiku', 'general-purpose'];
for (const type of WORKERS) for (const [name, tool] of [['ptc_run', RUN], ['ptc_validate', VALIDATE]]) add(`E:${type}:${name}`, 'E', worker(type, tool));
for (const [name, tool] of [['ptc_run', RUN], ['ptc_validate', VALIDATE]]) add(`E:ricerca-haiku:${name}:strict`, 'E', worker('ricerca-haiku', tool), {}, { strict: true });
add('E:ricerca-haiku:mcp__ptc__altro', 'E', worker('ricerca-haiku', 'mcp__ptc__altro'));

// ---- B: coordinator-budget ----
add('B:ptc_run:reads0', 'B', coordinator(RUN, { plan: { calls: [] } }));
add('B:ptc_validate', 'B', coordinator(VALIDATE, { plan: { calls: [] } }));
add('B:Read', 'B', coordinator('Read', { file_path: 'src/a.js' }));
add('B:Read:budget-esaurito', 'B', coordinator('Read', { file_path: 'src/ultimo.js' }), {}, { reads: 40 });

// ---- V: validate ----
const full = { CARONTE_ECC_FULL: '1' };
add('V:ricerca-haiku:valido-fsr-skip', 'V', agent('ricerca-haiku', brief({ skip: true })));
add('V:ricerca-haiku:senza-verifica', 'V', agent('ricerca-haiku', brief({ skip: true, drop: 'VERIFICA' })));
add('V:ricerca-haiku:sezioni-fuori-ordine', 'V', agent('ricerca-haiku', brief({ skip: true, order: ['OBIETTIVO', 'FATTI', 'INPUT', 'VINCOLI', 'USCITA', 'VERIFICA'] })));
add('V:ecc-full:general-purpose:senza-review-id', 'V', agent('general-purpose', 'Review the failing test.'), full);
add('V:ecc-full:Explore', 'V', agent('Explore', 'Review the failing test.'), full);
add('V:ecc-full:general-purpose:chiamante-nativo', 'V', agent('general-purpose', 'Review the failing test.', { agent_id: 'n1', agent_type: 'ecc:foo' }), full);
add('V:ecc-full:Explore:chiamante-nativo', 'V', agent('Explore', 'Review the failing test.', { agent_id: 'n1', agent_type: 'ecc:foo' }), full);
add('V:ricerca-web-haiku:lettura', 'V', agent('ricerca-web-haiku', brief({ skip: true })));
add('V:ricerca-web-haiku:write', 'V', agent('ricerca-web-haiku', brief({ skip: true, vincoli: ['ROUTING: ricerca', 'CAPABILITY: write'] })));
add('V:architetto-icm:icm-run-inesistente', 'V', agent('architetto-icm', brief({ skip: true, input: ['ICM_RUN: .icm/inesistente/run.json'], vincoli: ['ROUTING: catena-architettura', 'CAPABILITY: icm'] })));
add('V:architetto-icm:classe-sbagliata', 'V', agent('architetto-icm', brief({ skip: true, input: ['ICM_RUN: .icm/inesistente/run.json'], vincoli: ['ROUTING: ricerca', 'CAPABILITY: icm'] })));
add('V:scrittura:senza-icm-run-ne-lavoro-leggero', 'V', agent('implementazione-sonnet', brief({ skip: true, vincoli: ['ROUTING: sviluppo', 'CAPABILITY: write', 'REVIEW_ID: 4a94e6f6-6877-404e-954e-e763bc5211ce'] })));
add('V:scrittura:icm-skip', 'V', agent('implementazione-sonnet', brief({ skip: true, input: ['ICM_SKIP: lavoro piccolo senza catena'], vincoli: ['ROUTING: sviluppo', 'CAPABILITY: write', 'REVIEW_ID: 4a94e6f6-6877-404e-954e-e763bc5211ce'] })));
add('V:catena-icm', 'V', agent('catena-icm', brief({ skip: true, input: ['ICM_RUN: .icm/inesistente/run.json'], vincoli: ['ROUTING: catena-icm'] })));
add('V:ecc-tools-assente-senza-fsr-skip', 'V', agent('ricerca-haiku', brief().replace('ECC_TOOLS: []\n', '')));
add('V:ecc-tools-vuoto-con-fsr-skip', 'V', agent('ricerca-haiku', brief({ skip: true })));
add('V:metadati-in-blocco-di-codice', 'V', agent('ricerca-haiku', brief({ input: [], skip: false }).replace(/INPUT: ECC_QUERY[^\n]*\nECC_TOOLS: \[\]/, 'INPUT:\n```\nECC_QUERY: search code references\nECC_TOOLS: []\n```')));

// ---- Valutazione ----
function readError(error) {
  const bad = error instanceof TypeError || error instanceof ReferenceError || error?.code === 'ENOENT';
  return { bad, text: String(error?.reason ? error.reason + ': ' : '') + String(error?.message || error).replace(/\s+/g, ' ') };
}
function fsrIndex(dir) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'registry.sqlite3'));
  db.exec("CREATE TABLE capabilities(id INTEGER PRIMARY KEY, name TEXT, kind TEXT, status TEXT);" +
    "CREATE VIRTUAL TABLE capability_fts USING fts5(capability_id, description, capabilities, use_when, aliases, technologies);");
  db.close();
}
function evaluate(kitDir, row) {
  const kit = fs.realpathSync.native(kitDir);
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-f09-t01-')));
  const saved = { ...process.env };
  try {
    const root = path.join(tmp, 'progetto');
    fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
    if (spawnSync('git', ['init', '-q', root]).status !== 0) throw new Error('git init fallito');
    fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(root, '.claude', 'routing', 'policy.json'));
    // I profili del kit (modello e strumenti) vengono dagli agent del kit valutato.
    fs.cpSync(path.join(kit, '.claude', 'agents'), path.join(root, '.claude', 'agents'), { recursive: true, dereference: true });
    fsrIndex(path.join(tmp, 'fsr'));
    for (const key of Object.keys(process.env)) if (key.startsWith('CARONTE_') || key.startsWith('CLAUDE_')) delete process.env[key];
    Object.assign(process.env, { CLAUDE_CONFIG_DIR: path.join(tmp, 'config'), CLAUDE_PROJECT_DIR: root, CARONTE_SKILL_INDEX: path.join(tmp, 'fsr') }, row.env);
    if (row.stato.strict) {
      const { moduleDigest } = require(path.join(kit, '.claude', 'routing', 'isolation-guard.cjs'));
      Object.assign(process.env, {
        CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock',
        CARONTE_ISOLATION_MODULE: path.join(kit, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit),
      });
    }
    const event = row.evento(root);
    const hooks = f => require(path.join(kit, '.claude', 'hooks', f));
    const clean = s => s.split(root).join('<root>').slice(0, 240);
    const deny = text => ({ decisione: 'deny', motivo: clean(text) });
    const allow = { decisione: 'allow', motivo: '' };
    const attempt = fn => { try { fn(); return allow; } catch (error) { const e = readError(error); if (e.bad) throw new Error(`${row.id}: errore di programma, non un diniego: ${e.text}`); return deny(e.text); } };
    const decided = out => out?.hookSpecificOutput?.permissionDecision === 'deny';
    if (row.ingresso === 'E') return attempt(() => require(path.join(kit, '.claude', 'routing', 'delivery.cjs')).enforceWorker(root, event));
    if (row.ingresso === 'B') {
      const budget = hooks('coordinator-budget.cjs');
      for (let i = 0; i < (row.stato.reads || 0); i++) budget.run(coordinator('Read', { file_path: `src/${i}.js` })(root), { CLAUDE_PROJECT_DIR: root });
      const out = budget.run(event, { CLAUDE_PROJECT_DIR: root });
      return decided(out) ? deny(out.hookSpecificOutput.permissionDecisionReason) : allow;
    }
    const verdict = attempt(() => hooks('validate-agent-brief.cjs').validate(event, root, process.env));
    const { hookOutput } = hooks('validate-agent-brief.cjs');
    if (hookOutput) {
      const viaHook = decided(hookOutput(JSON.stringify(event), process.env)) ? 'deny' : 'allow';
      if (viaHook !== verdict.decisione) throw new Error(`${row.id}: validate (${verdict.decisione}) e hookOutput (${viaHook}) divergono`);
    }
    return verdict;
  } finally {
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, saved);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
function generate(kitDir) {
  const head = spawnSync('git', ['-C', kitDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  if (!head.startsWith(BASE)) throw new Error(`Il kit ha HEAD ${head || '(assente)'}, atteso ${BASE}`);
  return { base: BASE, righe: ROWS.map(row => ({ id: row.id, ingresso: row.ingresso, ...(({ decisione, motivo }) => ({ decisione, motivo }))(evaluate(kitDir, row)) })) };
}
module.exports = { BASE, ROWS, evaluate, generate };
if (require.main === module) {
  const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const kit = arg('--kit'), out = arg('--out');
  if (!kit || !out) { console.error('Uso: --kit <dir> --out <file>'); process.exit(2); }
  fs.writeFileSync(out, JSON.stringify(generate(path.resolve(kit)), null, 1) + '\n');
}
