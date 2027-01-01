'use strict';
// Rifiuti di authorize e percorso isolato di discard e review, chiamati nel processo (F02, T05).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SRC, gitRepo, tempDir } = require('./helpers/formal-lab.cjs');
const { moduleDigest } = require(path.join(SRC, '.claude', 'routing', 'isolation-guard.cjs'));
const delivery = require(path.join(SRC, '.claude', 'routing', 'delivery.cjs'));

const PROFILE = 'implementazione-haiku';
const planOf = root => delivery.plan(root, { profile: PROFILE, files: ['a.txt'], tests: [], noTestsReason: 'fixture' });
const eventOf = (over = {}) => ({ session_id: 'sess', tool_use_id: 'tu-1', tool_input: { subagent_type: PROFILE, prompt: 'p' }, ...over });
const stateDir = root => path.join(root, '.git', 'claude-routing-work');
const activeFile = root => path.join(stateDir(root), 'active.json');

test.beforeEach(t => require('./helpers/protected-host.cjs').protectedHost(t));

for (const [label, event, message] of [
  ['un subagent', eventOf({ agent_id: 'w1' }), /Solo la sessione orchestratore/],
  ['un evento senza sessione', eventOf({ session_id: undefined }), /Solo la sessione orchestratore/],
  ['un worktree separato', eventOf({ tool_input: { subagent_type: PROFILE, isolation: 'worktree' } }), /stesso worktree/],
  ['un profilo diverso', eventOf({ tool_input: { subagent_type: 'altro' } }), /profilo della delega/],
  ['un evento senza input del tool', eventOf({ tool_input: undefined }), /profilo della delega/],
]) {
  test('F02 T05: authorize rifiuta ' + label, t => {
    const root = gitRepo(t), p = planOf(root);
    assert.throws(() => delivery.authorize(root, p.id, event), message);
    assert.equal(fs.existsSync(activeFile(root)), false);
  });
}

test('F02 T05: authorize rifiuta una baseline superata', t => {
  const root = gitRepo(t), p = planOf(root);
  fs.writeFileSync(path.join(root, 'a.txt'), 'cambiato dopo il piano\n');
  assert.throws(() => delivery.authorize(root, p.id, eventOf()), /Baseline superata/);
});

test('F02 T05: authorize rifiuta un piano già revisionato', t => {
  const root = gitRepo(t), p = planOf(root);
  delivery.authorize(root, p.id, eventOf());
  delivery.review(root, p.id);
  assert.throws(() => delivery.authorize(root, p.id, eventOf({ tool_use_id: 'tu-2' })), /Piano già revisionato/);
});

test('F02 T05: discard rifiuta un piano non isolato e non chiude la delega', t => {
  const root = gitRepo(t), p = planOf(root);
  delivery.authorize(root, p.id, eventOf());
  assert.throws(() => delivery.discard(root, p.id), /non è isolato/);
  assert.equal(fs.existsSync(activeFile(root)), true);
});

// Isolamento con backend simulato, solo per questo processo e solo per la durata del test.
function isolated(t) {
  const root = gitRepo(t, { 'a.txt': 'a\n', 'uno.test.cjs': "require('node:test')('ok', () => {});\n" }), values = {
    CARONTE_ISOLATION: '1', CARONTE_ISOLATION_BACKEND: 'fake', CARONTE_ISOLATION_WORK: tempDir(t),
    CARONTE_ISOLATION_MODULE: path.join(SRC, 'isolated-delivery.cjs'), CARONTE_ISOLATION_MODULE_SHA256: moduleDigest(SRC),
  };
  Object.assign(process.env, values);
  t.after(() => { for (const key of Object.keys(values)) delete process.env[key]; });
  fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(root, '.claude', 'settings.local.json'), JSON.stringify({ env: { CARONTE_ISOLATION_ALLOW_FAKE: '1' } }));
  const p = delivery.plan(root, { profile: PROFILE, files: ['a.txt'], criteria: [{ id: 'C1', description: 'a.txt aggiornato' }], tests: [{ runner: 'node', file: 'uno.test.cjs', because: 'prova' }] });
  return { root, p };
}

test('F02 T05: una copia isolata cambiata prima della delega viene rifiutata', t => {
  const { root, p } = isolated(t);
  fs.writeFileSync(path.join(p.candidateDir, 'a.txt'), 'anticipo\n');
  assert.throws(() => delivery.authorize(root, p.id, eventOf()), /modificata prima della delega/);
});

test('F02 T05: con un worker già legato la copia può essere cambiata e una nuova delega ha il motivo giusto', t => {
  const { root, p } = isolated(t);
  delivery.authorize(root, p.id, eventOf());
  delivery.enforceWorker(root, { cwd: root, session_id: 'sess', agent_id: 'w1', agent_type: PROFILE, tool_use_id: 'tu-9', tool_name: 'Write',
    tool_input: { file_path: path.join(p.candidateDir, 'a.txt') } });
  fs.writeFileSync(path.join(p.candidateDir, 'a.txt'), 'lavoro del worker\n');
  assert.throws(() => delivery.authorize(root, p.id, eventOf({ tool_use_id: 'tu-2' })), /Chiudi la delega scrivibile precedente/);
});

test('F02 T05: discard toglie la copia isolata e chiude la delega', t => {
  const { root, p } = isolated(t);
  delivery.authorize(root, p.id, eventOf());
  assert.deepEqual(delivery.discard(root, p.id), { discarded: true, candidateDir: p.candidateDir });
  assert.equal(fs.existsSync(p.candidateDir), false);
  assert.equal(fs.existsSync(activeFile(root)), false);
  assert.equal(delivery.discard(root, p.id).discarded, true);
});

test('F02 T05: review isolata riporta le modifiche e chiude la delega', t => {
  const { root, p } = isolated(t);
  delivery.authorize(root, p.id, eventOf());
  fs.writeFileSync(path.join(p.candidateDir, 'a.txt'), 'nuovo\n');
  const result = delivery.review(root, p.id);
  assert.deepEqual([result.isolated, result.diff, result.changed], [true, 'present', ['a.txt']]);
  assert.match(result.candidateDigest, /^[0-9a-f]{64}$/);
  assert.match(result.patchDigest, /^[0-9a-f]{64}$/);
  assert.equal(fs.existsSync(activeFile(root)), false);
});

test('F02 T05: review isolata respinta (file fuori dal piano) salva il rifiuto e chiude la delega', t => {
  const { root, p } = isolated(t);
  delivery.authorize(root, p.id, eventOf());
  fs.writeFileSync(path.join(p.candidateDir, 'estraneo.txt'), 'x\n');
  const result = delivery.review(root, p.id);
  assert.equal(result.diff, 'rejected');
  assert.equal(JSON.parse(fs.readFileSync(path.join(stateDir(root), p.id, 'review.json'), 'utf8')).diff, 'rejected');
  assert.equal(fs.existsSync(activeFile(root)), false);
});

test('F02 T05: enforceWorker non limita il coordinatore e nega la delega non ancora aperta', t => {
  const root = gitRepo(t);
  const write = { cwd: root, session_id: 'sess', tool_name: 'Write', tool_input: { file_path: 'b.txt' } };
  assert.equal(delivery.enforceWorker(root, write), undefined);
  assert.throws(() => delivery.enforceWorker(root, { ...write, agent_id: 'w1', agent_type: PROFILE }));
});

test('F02 T05: enforceWorker isolato: scrive solo nella copia, legge ma non i segreti', t => {
  const { root, p } = isolated(t);
  delivery.authorize(root, p.id, eventOf());
  const worker = (tool_name, tool_input) => delivery.enforceWorker(root,
    { cwd: root, session_id: 'sess', agent_id: 'w1', agent_type: PROFILE, tool_use_id: 'tu-9', tool_name, tool_input });
  assert.doesNotThrow(() => worker('Write', { file_path: path.join(p.candidateDir, 'a.txt') }));
  assert.equal(JSON.parse(fs.readFileSync(activeFile(root), 'utf8')).agent, 'w1');
  assert.throws(() => worker('Write', { file_path: path.join(root, 'a.txt') }), /solo nella copia candidata/);
  assert.doesNotThrow(() => worker('Read', { file_path: path.join(p.candidateDir, 'a.txt') }));
  assert.throws(() => worker('Read', { file_path: '.env' }), /segreti/);
});
