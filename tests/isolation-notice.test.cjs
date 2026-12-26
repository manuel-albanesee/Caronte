const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { moduleDigest } = require('../.claude/routing/isolation-guard.cjs');
const policy = require('../.claude/routing/policy.cjs');
function saveState(s) { fs.mkdirSync(path.dirname(s.file), { recursive: true }); fs.writeFileSync(s.file, JSON.stringify(s.state)); }
const { noticeText, needsIsolationNotice, isolationNotice, denyReason, denyOutput, blockTelemetry, hookOutput } = require('../.claude/hooks/validate-agent-brief.cjs');

const kit = path.resolve(__dirname, '..');
const HEAD = agent => `Caronte: il subagent "${agent}" non è un profilo di Caronte e in modalità normale Caronte non limita le sue scritture né la shell. `;
const END = 'Questo avviso compare una volta per sessione.';
const LINUX = 'Per limitarlo installa Sandlock (kernel Linux 6.12 o successivo) e attiva l\'isolamento dei subagent: caronte isolate enable --backend sandlock. Con l\'isolamento attivo i subagent senza piano possono solo leggere e i flussi /ecc: che scrivono si fermano. Il confinamento è attestato solo su alcuni host: docs/Caronte_Dossier_Accettazione_Isolamento.md. ';
const WIN = 'Per limitarlo usa Caronte in WSL2 con Sandlock e attiva l\'isolamento dei subagent: caronte isolate enable --backend sandlock. Su Windows il backend mxc non esegue ancora i test delle consegne. Con l\'isolamento attivo i subagent senza piano possono solo leggere e i flussi /ecc: che scrivono si fermano. ';
const OTHER = 'Su questo sistema non c\'è un backend di isolamento dei subagent: controlla con attenzione le richieste di permesso di Claude Code. ';

function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key === 'CARONTE_ECC_FULL' || key === 'CARONTE_DELEGATION' || key.startsWith('CARONTE_ISOLATION')) delete env[key];
  return { ...env, ...extra };
}
function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-notice-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', dir]).status, 0);
  return dir;
}
function project(t) {
  const dir = repo(t);
  fs.cpSync(path.join(kit, '.claude'), path.join(dir, '.claude'), { recursive: true, dereference: true });
  return dir;
}
const full = { CARONTE_ECC_FULL: '1' };
const ev = (type = 'ecc:foo', extra = {}, prompt = 'Review the failing test.') => ({
  tool_name: 'Agent', session_id: 's', tool_input: { subagent_type: type, prompt }, ...extra,
});
function hook(root, env, payload) {
  const r = spawnSync(process.execPath, [path.join(root, '.claude/hooks/validate-agent-brief.cjs')], {
    cwd: root, env: { ...env, CLAUDE_PROJECT_DIR: root }, input: JSON.stringify(payload), encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}
function nativeFlow(root, session = 's') {
  const s = policy.readState(root, session);
  s.state.nativeFlowAt = Date.now();
  saveState(s);
}

test('noticeText: testi esatti per le tre piattaforme', () => {
  assert.equal(noticeText('ecc:foo', 'linux'), HEAD('ecc:foo') + LINUX + END);
  assert.equal(noticeText('ecc:foo', 'win32'), HEAD('ecc:foo') + WIN + END);
  assert.equal(noticeText('ecc:foo', 'darwin'), HEAD('ecc:foo') + OTHER + END);
  assert.equal(noticeText('ecc:foo').startsWith(HEAD('ecc:foo')), true);
});
test('noticeText: nome non ammesso diventa general-purpose', () => {
  for (const bad of ['a b', 'x"y', '', 'a\nb']) assert.equal(noticeText(bad, 'linux'), HEAD('general-purpose') + LINUX + END);
  assert.equal(noticeText('Az_09:.-', 'linux'), HEAD('Az_09:.-') + LINUX + END);
});

test('needsIsolationNotice: caso positivo e ogni condizione da sola', t => {
  const root = repo(t);
  assert.equal(needsIsolationNotice(ev(), root, full), true);
  assert.equal(needsIsolationNotice(ev(), root, { ...full, CARONTE_ISOLATION: '' }), true);
  assert.equal(needsIsolationNotice({ ...ev(), tool_name: 'Task' }, root, full), true);
  assert.equal(needsIsolationNotice({ ...ev(), tool_name: 'Bash' }, root, full), false);
  assert.equal(needsIsolationNotice(ev(), root, {}), false);
  assert.equal(needsIsolationNotice(ev(), root, { CARONTE_ECC_FULL: '0' }), false);
  assert.equal(needsIsolationNotice(ev('ecc:foo', { agent_id: 'a' }), root, full), false);
  assert.equal(needsIsolationNotice(ev('implementazione-sonnet'), root, full), false);
  assert.equal(needsIsolationNotice(ev('ricerca-haiku'), root, full), false);
  assert.equal(needsIsolationNotice(ev('Explore'), root, full), false);
  assert.equal(needsIsolationNotice(ev('explore'), root, full), true);
  assert.equal(needsIsolationNotice(ev(undefined, {}), root, full), true);
  const noType = { tool_name: 'Agent', tool_input: { prompt: 'x' } };
  assert.equal(needsIsolationNotice(noType, root, full), true);
  assert.equal(needsIsolationNotice({ tool_name: 'Agent' }, root, full), true);
});
test('needsIsolationNotice: REVIEW_ID in prima riga o a metà prompt, solo se valorizzato', t => {
  const root = repo(t);
  assert.equal(needsIsolationNotice(ev('ecc:foo', {}, 'REVIEW_ID: abc'), root, full), false);
  assert.equal(needsIsolationNotice(ev('ecc:foo', {}, 'a\nREVIEW_ID:\tabc\nb'), root, full), false);
  assert.equal(needsIsolationNotice(ev('ecc:foo', {}, 'REVIEW_ID:abc'), root, full), false);
  assert.equal(needsIsolationNotice(ev('ecc:foo', {}, 'REVIEW_ID:'), root, full), true);
  assert.equal(needsIsolationNotice(ev('ecc:foo', {}, 'REVIEW_ID:   \nx'), root, full), true);
  assert.equal(needsIsolationNotice(ev('ecc:foo', {}, 'x REVIEW_ID: abc'), root, full), true);
  assert.equal(needsIsolationNotice(ev('ecc:foo', {}, 42), root, full), true);
});
test('needsIsolationNotice: isolamento attivo valido o con errore', t => {
  const root = repo(t);
  assert.equal(needsIsolationNotice(ev(), root, { ...full, CARONTE_ISOLATION: '1' }), false);
  const valid = { ...full, CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'sandlock', CARONTE_ISOLATION_MODULE: path.join(kit, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(kit) };
  assert.equal(needsIsolationNotice(ev(), root, valid), false);
});

test('claimOnce: null senza stato, true poi false, chiavi indipendenti e altre chiavi conservate', t => {
  const root = repo(t);
  assert.equal(policy.claimOnce(root, undefined, 'k'), null);
  assert.equal(policy.claimOnce(root, '', 'k'), null);
  const s = policy.readState(root, 's');
  s.state.altro = 'x'; s.state.turn = 7;
  saveState(s);
  assert.equal(policy.claimOnce(root, 's', 'k'), true);
  assert.equal(policy.claimOnce(root, 's', 'k'), false);
  assert.equal(policy.claimOnce(root, 's', 'k2'), true);
  assert.equal(policy.claimOnce(root, 'altra', 'k'), true);
  const { state } = policy.readState(root, 's');
  assert.equal(state.altro, 'x'); assert.equal(state.turn, 7);
  assert.ok(Math.abs(Date.now() - state.k) < 60000);
  assert.ok(state.k2 > 0);
});
test('claimOnce: senza Git restituisce null', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-nogit-'));
  try { assert.equal(policy.claimOnce(dir, 's', 'k'), null); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('isolationNotice: primo avviso, poi nulla; sessioni diverse indipendenti', t => {
  const root = repo(t);
  assert.equal(isolationNotice(ev(), root, full, 'linux'), HEAD('ecc:foo') + LINUX + END);
  assert.equal(isolationNotice(ev(), root, full, 'linux'), null);
  assert.equal(isolationNotice(ev('ecc:foo', { session_id: 'b' }), root, full, 'win32'), HEAD('ecc:foo') + WIN + END);
});
test('isolationNotice: senza subagent_type usa general-purpose, nome non ammesso pure', t => {
  const root = repo(t);
  assert.equal(isolationNotice({ tool_name: 'Task', session_id: 's', tool_input: { prompt: 'x' } }, root, full, 'linux'), HEAD('general-purpose') + LINUX + END);
  assert.equal(isolationNotice(ev('a b', { session_id: 'c' }), root, full, 'linux'), HEAD('general-purpose') + LINUX + END);
});
test('isolationNotice: casi senza avviso non consumano la sessione', t => {
  const root = repo(t);
  assert.equal(isolationNotice(ev('Explore'), root, full), null);
  assert.equal(isolationNotice(ev(), root, {}), null);
  assert.equal(isolationNotice(ev(), root, { ...full, CARONTE_ISOLATION: '1' }), null);
  assert.equal(isolationNotice(ev(), root, full, 'linux'), HEAD('ecc:foo') + LINUX + END);
});
test('isolationNotice: senza stato o con eccezione restituisce null', t => {
  const root = repo(t);
  assert.equal(isolationNotice({ ...ev(), session_id: undefined }, root, full), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-nogit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(isolationNotice(ev(), dir, full), null);
  assert.equal(isolationNotice(null, root, full), null);
});

test('hook end-to-end: flusso nativo dal thread principale, solo systemMessage, poi nulla', t => {
  const root = project(t);
  nativeFlow(root);
  const out = hook(root, cleanEnv(full), ev());
  assert.deepEqual(Object.keys(out), ['systemMessage']);
  assert.match(out.systemMessage, /^Caronte: il subagent "ecc:foo" non è un profilo di Caronte/);
  assert.match(out.systemMessage, /Questo avviso compare una volta per sessione\.$/);
  assert.equal(hook(root, cleanEnv(full), ev()), null);
});
test('hook end-to-end: ECC non completo o evento con agent_id senza avviso', t => {
  const root = project(t);
  nativeFlow(root);
  assert.equal(hook(root, cleanEnv(), ev())?.systemMessage, undefined);
  assert.equal(hook(root, cleanEnv(full), ev('ecc:foo', { agent_id: 'n', agent_type: 'ecc:x' }))?.systemMessage, undefined);
});
test('hook end-to-end: isolamento attivo con errore senza avviso', t => {
  const root = project(t);
  nativeFlow(root);
  assert.equal(hook(root, cleanEnv({ ...full, CARONTE_ISOLATION: '1' }), ev()), null);
});
test('hook end-to-end: brief non valido nega come prima, senza systemMessage', t => {
  const root = project(t);
  const out = hook(root, cleanEnv(full), ev());
  assert.deepEqual(Object.keys(out), ['hookSpecificOutput']);
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /Inizia con OBIETTIVO:/);
});
test('hook end-to-end: senza Git nessun avviso (il deny resta quello di validate)', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-nostate-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(kit, '.claude'), path.join(dir, '.claude'), { recursive: true, dereference: true });
  const out = hook(dir, cleanEnv(full), ev());
  assert.equal(out.systemMessage, undefined);
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /Inizia con OBIETTIVO:/);
});

test('hookOutput: JSON illeggibile nega senza avviso', () => {
  const out = hookOutput('{non json', {});
  assert.deepEqual(Object.keys(out), ['hookSpecificOutput']);
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(hookOutput('null', {}).hookSpecificOutput.permissionDecision, 'deny');
});
test('hookOutput: BOM accettato, brief non valido nega con il testo di sempre', t => {
  const root = project(t);
  const env = { ...full, CLAUDE_PROJECT_DIR: root };
  const out = hookOutput('\uFEFF' + JSON.stringify(ev()), env);
  assert.deepEqual(Object.keys(out), ['hookSpecificOutput']);
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /Inizia con OBIETTIVO:/);
  assert.match(out.hookSpecificOutput.permissionDecisionReason, / Brief: OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA\. Conserva i letterali in blocchi di codice\.$/);
});
test('hookOutput: tool diverso da Agent senza avviso restituisce null', t => {
  const root = project(t);
  assert.equal(hookOutput(JSON.stringify({ ...ev(), tool_name: 'Bash' }), { ...full, CLAUDE_PROJECT_DIR: root }), null);
});
test('hookOutput: avviso con la sola chiave systemMessage; root da CLAUDE_PROJECT_DIR prima di cwd', t => {
  const root = project(t);
  nativeFlow(root);
  const saved = process.env.CARONTE_ECC_FULL;
  process.env.CARONTE_ECC_FULL = '1'; // validate legge eccFull() da process.env
  t.after(() => { if (saved === undefined) delete process.env.CARONTE_ECC_FULL; else process.env.CARONTE_ECC_FULL = saved; });
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-nogit-'));
  t.after(() => fs.rmSync(other, { recursive: true, force: true }));
  const out = hookOutput(JSON.stringify(ev('ecc:foo', { cwd: other })), { ...full, CLAUDE_PROJECT_DIR: root });
  assert.deepEqual(Object.keys(out), ['systemMessage']);
  assert.match(out.systemMessage, /^Caronte: il subagent "ecc:foo"/);
  // senza CLAUDE_PROJECT_DIR conta cwd dell'evento (directory senza Git: nessun avviso, deny di validate)
  const viaCwd = hookOutput(JSON.stringify(ev('ecc:foo', { cwd: other, session_id: 'z' })), { ...full });
  assert.deepEqual(Object.keys(viaCwd), ['hookSpecificOutput']);
});
test('denyReason: le quattro reason, errore con reason con precedenza', () => {
  assert.equal(denyReason(Error('manca il manifest')), 'icm_gate');
  assert.equal(denyReason(Error('fase con dipendenza aperta')), 'icm_gate');
  assert.equal(denyReason(Error('serve un ICM run')), 'icm_gate');
  assert.equal(denyReason(Error('REVIEW_ID mancante')), 'review_plan');
  assert.equal(denyReason(Error('manca la baseline')), 'review_plan');
  assert.equal(denyReason(Error('solo l\'orchestratore')), 'review_plan');
  assert.equal(denyReason(Error('delega scrivibile negata')), 'review_plan');
  assert.equal(denyReason(Error('piano assente')), 'review_plan');
  assert.equal(denyReason(Error('Mancano campi obbligatori.')), 'brief_invalid');
  assert.equal(denyReason(Object.assign(Error('manifest'), { reason: 'altro' })), 'altro');
});
test('denyOutput: chiavi e testo del deny', () => {
  assert.deepEqual(denyOutput(Error('x')), { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny',
    permissionDecisionReason: 'x Brief: OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA. Conserva i letterali in blocchi di codice.' } });
});
test('blockTelemetry: registra il blocco; un errore del registratore non si propaga', () => {
  const calls = [];
  const e = ev();
  blockTelemetry('/r', e, Error('REVIEW_ID'), (...args) => calls.push(args));
  assert.deepEqual(calls, [['/r', e, 'blocked', 'review_plan']]);
  assert.doesNotThrow(() => blockTelemetry('/r', e, Error('x'), () => { throw Error('boom'); }));
});
test('hookOutput: senza CLAUDE_PROJECT_DIR la root è event.cwd e lo stato va nella root temporanea', t => {
  const root = project(t);
  nativeFlow(root);
  const saved = process.env.CARONTE_ECC_FULL;
  process.env.CARONTE_ECC_FULL = '1'; // validate legge eccFull() da process.env
  t.after(() => { if (saved === undefined) delete process.env.CARONTE_ECC_FULL; else process.env.CARONTE_ECC_FULL = saved; });
  const out = hookOutput(JSON.stringify(ev('ecc:foo', { cwd: root })), { ...full });
  assert.deepEqual(Object.keys(out), ['systemMessage']);
  assert.match(out.systemMessage, /^Caronte: il subagent "ecc:foo"/);
  assert.ok(policy.readState(root, 's').state.isolationNoticeAt > 0);
});
