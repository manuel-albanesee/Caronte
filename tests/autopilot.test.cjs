const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
const A = require('../.claude/routing/autopilot.cjs');
const icm = require('../.claude/routing/icm.cjs');

const kit = path.resolve(__dirname, '..');
const T0 = Date.parse('2026-06-01T10:00:00.000Z');
const MIN = 60000;
const DAY = 24 * 60 * MIN;
const M = '.icm/demo/run.json';
const iso = (ms) => new Date(ms).toISOString();
const FORM_B = "const O='.icm/demo/',S='03_wrap';require('child_process').spawnSync('node',['.claude/routing/quality-receipt.cjs','check',O+S])";

function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
function git(root, ...args) { assert.equal(spawnSync('git', args, { cwd: root }).status, 0, `git ${args.join(' ')}`); }

function stageDef(id, dependsOn, code) {
  const dir = `.icm/demo/${id}`;
  const outputs = code ? [`src/${id}.cjs`, `${dir}/output/quality.json`, `${dir}/output/review.json`] : [`docs/${id}.md`];
  return { id, contract: `${dir}/CONTEXT.md`, inputs: [], outputs, dependsOn, verify: { command: 'node', args: ['-e', 'process.exit(0)'] } };
}

function manifestData() {
  const doc = { ...stageDef('01_doc', [], false), profile: 'p1', class: 'c1' };
  const code = stageDef('02_code', ['01_doc'], true);
  code.verify.args = ['.claude/routing/quality-receipt.cjs', 'check', '.icm/demo/02_code', '--tests', 'tests/x.test.cjs'];
  const wrap = stageDef('03_wrap', ['02_code'], true);
  wrap.verify.args = ['-e', FORM_B];
  return { version: 1, runId: 'demo-1', objective: 'demo', stages: [doc, code, wrap] };
}

function repo(t, mutate) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-autopilot-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '-q');
  const data = manifestData();
  if (mutate) mutate(data);
  write(root, '.claude/routing/policy.json', fs.readFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), 'utf8'));
  write(root, M, JSON.stringify(data, null, 2));
  for (const s of data.stages) {
    write(root, s.contract, `contratto ${s.id}`);
    for (const o of s.outputs) write(root, o, 'x');
  }
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'base');
  return root;
}

function trans(t, records) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-autopilot-tr-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transcript.jsonl');
  fs.writeFileSync(file, records.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n');
  return file;
}

const human = (content, extra = {}) => ({ type: 'user', message: { role: 'user', content }, ...extra });
let uuidSeq = 0;
const asst = (usage) => ({ type: 'assistant', uuid: 'u' + (++uuidSeq), message: { role: 'assistant', content: [], ...(usage ? { usage } : {}) } });
const many = (k) => Array.from({ length: k }, () => asst());
const launch = (id, result = { isAsync: true, status: 'async_launched', agentId: 'a1' }) => ({
  type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: [] }] }, toolUseResult: result,
});
const notifText = (id) => `<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>${id}</tool-use-id>\n</task-notification>`;
const notifAtt = (id) => ({ type: 'attachment', attachment: { type: 'queued_command', prompt: notifText(id) } });

const fpOf = (root) => A.fingerprint(root, M);
const promptOf = (root) => `autopilota approva ${M} ${fpOf(root).short}`;
const ev = (file, extra = {}) => ({ session_id: 's1', transcript_path: file, ...extra });
const hint = (root) => `Per riprendere: autopilota approva ${M} ${fpOf(root).short}`;

function seed(root, over = {}) {
  const fp = fpOf(root).fingerprint;
  const st = {
    session: 's1', manifest: M, fingerprint: fp, status: 'on', reason: null, prompt: 'p', promptAt: iso(T0), pendingExpiresAt: iso(T0 + 10 * MIN),
    approvedAt: iso(T0), expiresAt: iso(T0 + DAY), continuations: 0, maxContinuations: 8, tokenBase: 0, maxTokens: 3000000,
    attempts: {}, lastNext: null, lastAt: null, stalls: 0, lastBlock: null,
    version: 2, revision: 0, stopEpoch: 0, policyDigest: fpOf(root).policyDigest,
    worktree: fs.realpathSync.native(root).replace(/\\/g, '/'), lastEventId: null, ...over,
  };
  A.writeState(root, 's1', st);
  return st;
}
const stateOf = (root) => A.readState(root, 's1');
function stopWith(t, root, records, now, extra) { return A.onStop(root, ev(trans(t, records), extra), now); }
function failReceipt(root, id, at) { write(root, `.icm/demo/.state-demo-1/${id}.json`, JSON.stringify({ status: 'fail', reason: 'x', at })); }
function passReceipt(root, id) { icm.check(icm.loadRun(root, M), id); }
function approved(t, root, now = T0) {
  const prompt = promptOf(root);
  A.onPrompt(root, { session_id: 's1', prompt }, now);
  return prompt;
}

// ---------- controllo statico ----------

test('staticCheck: forma a e forma b accettate, fase non di codice ignorata', () => {
  const d = manifestData();
  d.stages[0].verify.command = 'sh';
  assert.deepEqual(A.staticCheck(d), { formB: ['03_wrap'], rejected: [] });
});

test('staticCheck: motivi di rifiuto esatti', () => {
  const reason = (mutate) => {
    const d = manifestData();
    mutate(d);
    return A.staticCheck(d).rejected.map((r) => `${r.id}: ${r.reason}`);
  };
  assert.deepEqual(reason((d) => { d.stages[1].outputs.pop(); }), ['02_code: output quality.json/review.json mancanti']);
  assert.deepEqual(reason((d) => { d.stages[1].outputs.splice(1, 1); }), ['02_code: output quality.json/review.json mancanti']);
  assert.deepEqual(reason((d) => { d.stages[1].verify.command = 'sh'; }), ['02_code: verify non node']);
  assert.deepEqual(reason((d) => { d.stages[1].verify.args = ['-e', 'console.log(1)']; }), ['02_code: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { d.stages[1].verify.args = ['-e']; }), ['02_code: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { d.stages[1].verify.args = ['x.js']; }), ['02_code: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { delete d.stages[1].verify.args; }), ['02_code: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { d.stages[1].verify.args[1] = 'review'; }), ['02_code: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { d.stages[1].verify.args[2] = '.icm/demo/01_doc'; }), ['02_code: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { d.stages[1].verify.args[0] = 'altro.cjs'; }), ['02_code: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { d.stages[1].verify.command = 'node.exe'; }), ['02_code: verify non node']);
  assert.deepEqual(reason((d) => { d.stages[1].verify.args = 'check'; }), ['02_code: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { d.stages[2].verify.args = ['-e', FORM_B, 'extra']; }), ['03_wrap: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { d.stages[2].verify.args = ['-p', FORM_B]; }), ['03_wrap: nessuna forma valida (manca quality-receipt.cjs)']);
  assert.deepEqual(reason((d) => { d.stages[2].verify.args = ['--eval', "x('check','quality-receipt.cjs')"]; }), ['03_wrap: forma b: manca dir o id+runDir']);
  assert.deepEqual(reason((d) => { d.stages[2].verify = {}; }), ['03_wrap: verify non node']);
  assert.deepEqual(reason((d) => { delete d.stages[2].verify; }), ['03_wrap: verify non node']);
});

test('staticCheck: forma b con --eval, dir letterale, id+runDir, check e citazioni di altre fasi', () => {
  const formB = (src, flag = '-e') => {
    const d = manifestData();
    d.stages[2].verify.args = [flag, src];
    return A.staticCheck(d);
  };
  assert.deepEqual(formB(FORM_B, '--eval'), { formB: ['03_wrap'], rejected: [] });
  assert.deepEqual(formB("x('quality-receipt.cjs','check','.icm/demo/03_wrap')").rejected, []);
  assert.deepEqual(formB('x("quality-receipt.cjs","check","03_wrap",`.icm/demo`)').rejected, []);
  const bad = (src) => formB(src).rejected.map((r) => `${r.id}: ${r.reason}`);
  assert.deepEqual(bad("x('quality-receipt.cjs','.icm/demo/03_wrap')"), ['03_wrap: forma b: manca check']);
  assert.deepEqual(bad("x('quality-receipt.cjs','check','03_wrap')"), ['03_wrap: forma b: manca dir o id+runDir']);
  assert.deepEqual(bad("x('quality-receipt.cjs','check','.icm/demo')"), ['03_wrap: forma b: manca dir o id+runDir']);
  assert.deepEqual(bad("x('quality-receipt.cjs','check','.icm/demo/03_wrap','02_code')"), ['03_wrap: forma b: cita la fase 02_code']);
  assert.deepEqual(bad("x('quality-receipt.cjs','check','.icm/demo/03_wrap','.icm/demo/01_doc')"), ['03_wrap: forma b: cita la fase 01_doc']);
  assert.deepEqual(bad("x('check','.icm/demo/03_wrap')"), ['03_wrap: nessuna forma valida (manca quality-receipt.cjs)']);
});

test('isCodeStage e literalsOf', () => {
  assert.equal(A.isCodeStage({ outputs: ['a.md'] }), false);
  assert.equal(A.isCodeStage({ outputs: ['a.md', 'b.py'] }), true);
  assert.equal(A.isCodeStage({ outputs: ['a.md'], code: true }), true);
  assert.equal(A.isCodeStage({ outputs: ['a.md'], code: 'si' }), false);
  assert.deepEqual(A.literalsOf("'a/' \"b\" `c` x"), ['a', 'b', 'c']);
  assert.deepEqual(A.literalsOf('niente'), []);
});

// ---------- funzioni pure ----------

test('parseCommand: forme valide e rifiutate', () => {
  assert.deepEqual(A.parseCommand('autopilota approva .icm/a/run.json 0123abcd'), { kind: 'approve', manifest: '.icm/a/run.json', short: '0123abcd' });
  assert.deepEqual(A.parseCommand('  autopilota approva m 0123abcd \n'), { kind: 'approve', manifest: 'm', short: '0123abcd' });
  assert.deepEqual(A.parseCommand('autopilota stato'), { kind: 'stato' });
  assert.deepEqual(A.parseCommand('autopilota stop'), { kind: 'stop' });
  for (const bad of ['', 'autopilota stop ora', 'Autopilota stop', 'autopilota approva m', 'autopilota approva m 0123abc', 'autopilota approva m 0123abcde', 'autopilota approva m 0123ABCD', 'avvia autopilota', 'x autopilota stop']) {
    assert.equal(A.parseCommand(bad), null, bad);
  }
});

test('isNonHumanPrompt e isHumanRecord', () => {
  assert.equal(A.isNonHumanPrompt('<task-notification>\nx'), true);
  assert.equal(A.isNonHumanPrompt('  Another Claude session sent a message:\nx'), true);
  assert.equal(A.isNonHumanPrompt('ciao <task-notification>'), false);
  assert.equal(A.isNonHumanPrompt('ciao'), false);
  assert.equal(A.isNonHumanPrompt('<agent-message from="af33">\nx'), true);
  assert.equal(A.isNonHumanPrompt('  <agent-message from="x">'), true);
  assert.equal(A.isNonHumanPrompt('vedi <agent-message from="x">'), false);
  assert.equal(A.isNonHumanPrompt('<agent-messages from="x">'), false);
  assert.equal(A.isHumanRecord(human('ciao')), true);
  assert.equal(A.isHumanRecord(human('ciao', { origin: { kind: 'human' } })), true);
  assert.equal(A.isHumanRecord(human('ciao', { origin: { kind: 'peer' } })), false);
  assert.equal(A.isHumanRecord(human('ciao', { origin: { kind: 'scheduled' } })), false);
  assert.equal(A.isHumanRecord(human('ciao', { isMeta: true })), false);
  assert.equal(A.isHumanRecord(human('ciao', { sourceToolAssistantUUID: 'u' })), false);
  assert.equal(A.isHumanRecord(human('ciao', { isCompactSummary: true })), false);
  assert.equal(A.isHumanRecord(human([{ type: 'text', text: 'ciao' }])), false);
  assert.equal(A.isHumanRecord(human(notifText('t'))), false);
  assert.equal(A.isHumanRecord(asst()), false);
  assert.equal(A.isHumanRecord({ type: 'user' }), false);
  assert.equal(A.isHumanRecord(null), false);
});

test('lastHumanPrompt: ultimo prompt umano, righe non valide ignorate, file mancante lancia', (t) => {
  const f = trans(t, [human('uno'), 'non json', '"stringa"', 'null', asst(), human('peer', { origin: { kind: 'peer' } }), human(notifText('x')), human('meta', { isMeta: true }), launch('t1'), human('due', { origin: { kind: 'human' } }), human('sintesi', { isCompactSummary: true })]);
  assert.equal(A.lastHumanPrompt(f), 'due');
  assert.equal(A.lastHumanPrompt(trans(t, [asst()])), null);
  assert.equal(A.lastHumanPrompt(trans(t, [])), null);
  assert.throws(() => A.lastHumanPrompt(path.join(path.dirname(f), 'manca.jsonl')));
});

test('tokenUsage: somma input, output e cache creation dei soli record assistant', () => {
  assert.equal(A.tokenUsage([]), 0);
  assert.equal(A.tokenUsage([asst({ input_tokens: 1, output_tokens: 20, cache_creation_input_tokens: 300, cache_read_input_tokens: 9000 }), asst({ input_tokens: 'x' }), asst(), human('t')]), 321);
  assert.equal(A.tokenUsage([{ type: 'user', message: { usage: { input_tokens: 5 } } }]), 0);
  assert.equal(A.tokenUsage([{ type: 'assistant' }]), 0);
});

test('openBackgroundDelegations: apre dal risultato del tool, chiude con la notifica', () => {
  const open = A.openBackgroundDelegations;
  assert.deepEqual(open([]), []);
  assert.deepEqual(open([launch('toolu_1')]), ['toolu_1']);
  assert.deepEqual(open([launch('toolu_1'), launch('toolu_2')]), ['toolu_1', 'toolu_2']);
  assert.deepEqual(open([launch('toolu_1'), notifAtt('toolu_1')]), []);
  assert.deepEqual(open([launch('toolu_1'), human(notifText('toolu_1'))]), []);
  assert.deepEqual(open([launch('toolu_1'), launch('toolu_2'), notifAtt('toolu_1'), notifAtt('toolu_1')]), ['toolu_2']);
  assert.deepEqual(open([notifAtt('toolu_1'), launch('toolu_1')]), ['toolu_1']);
  const mixed = { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'x' }, { type: 'tool_result', content: [] }, null, { type: 'tool_result', tool_use_id: 'toolu_9' }, { type: 'tool_use', tool_use_id: 'toolu_8' }] }, toolUseResult: { status: 'async_launched' } };
  assert.deepEqual(open([mixed]), ['toolu_9']);
  assert.deepEqual(open([{ ...mixed, toolUseResult: { status: 'completed' } }]), []);
  assert.deepEqual(open([{ ...mixed, toolUseResult: { status: 'async_launched', resumedAgentId: 5 } }]), ['toolu_9']);
  // ripresa con SendMessage
  assert.deepEqual(open([launch('toolu_3', { success: true, message: 'ok', resumedAgentId: 'a1' })]), ['toolu_3']);
  assert.deepEqual(open([launch('toolu_3', { success: true, resumedAgentId: 5 })]), []);
  // sincrone, rifiuti, record senza esito
  assert.deepEqual(open([launch('toolu_4', { status: 'completed' })]), []);
  assert.deepEqual(open([launch('toolu_4', 'rifiutato')]), []);
  assert.deepEqual(open([launch('toolu_4', null)]), []);
  assert.deepEqual(open([launch('toolu_4', { success: true })]), []);
  assert.deepEqual(open([{ type: 'user', message: { role: 'user', content: 'x' }, toolUseResult: { status: 'async_launched' } }]), []);
  assert.deepEqual(open([{ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'x' }] }, toolUseResult: { status: 'async_launched' } }]), []);
  assert.deepEqual(open([{ type: 'user', toolUseResult: { status: 'async_launched' } }]), []);
  // l'input non e' affidabile: un tool_use con run_in_background true non apre nulla
  const use = { type: 'assistant', uuid: 'u-use', message: { content: [{ type: 'tool_use', id: 'toolu_5', name: 'Agent', input: { run_in_background: true } }] } };
  assert.deepEqual(open([use]), []);
  // notifiche che non chiudono
  assert.deepEqual(open([launch('toolu_1'), { type: 'queue-operation', content: notifText('toolu_1') }]), ['toolu_1']);
  assert.deepEqual(open([launch('toolu_1'), { type: 'queue-operation', attachment: { type: 'queued_command', prompt: notifText('toolu_1') } }]), ['toolu_1']);
  assert.deepEqual(open([launch('toolu_1'), { type: 'attachment', attachment: { type: 'altro', prompt: notifText('toolu_1') } }]), ['toolu_1']);
  assert.deepEqual(open([launch('toolu_1'), { type: 'attachment', attachment: { type: 'queued_command', prompt: 5 } }]), ['toolu_1']);
  assert.deepEqual(open([launch('toolu_1'), { type: 'attachment' }]), ['toolu_1']);
  assert.deepEqual(open([launch('toolu_1'), human([{ type: 'text', text: notifText('toolu_1') }])]), ['toolu_1']);
  assert.deepEqual(open([launch('toolu_1'), { type: 'user' }]), ['toolu_1']);
});

// ---------- stato e impronta ----------

test('statePath, readState e writeState', (t) => {
  const root = repo(t);
  assert.match(A.statePath(root, 's1'), /-autopilot\.json$/);
  assert.equal(A.statePath(root, ''), null);
  assert.equal(A.statePath(root, 5), null);
  assert.equal(A.readState(root, ''), null);
  assert.equal(A.readState(root, 's1'), null);
  assert.throws(() => A.writeState(root, '', {}), /sessione non valida/);
  A.writeState(root, 's1', { status: 'on', n: 1 });
  assert.deepEqual(A.readState(root, 's1'), { status: 'on', n: 1 });
  assert.equal(A.readState(root, 's2'), null);
  write(root, path.relative(root, A.statePath(root, 's1')), '{rotto');
  assert.equal(A.readState(root, 's1'), null);
});

test('fingerprint: cambia con manifest e contratti, non con le ricevute; segnala Git sporco', (t) => {
  const root = repo(t);
  const a = fpOf(root);
  assert.match(a.fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(a.short, a.fingerprint.slice(0, 8));
  assert.deepEqual(a.formB, ['03_wrap']);
  assert.deepEqual(a.rejected, []);
  assert.equal(a.clean, true);
  passReceipt(root, '01_doc');
  assert.equal(fpOf(root).fingerprint, a.fingerprint);
  assert.equal(fpOf(root).clean, true);
  write(root, '.icm/demo/02_code/CONTEXT.md', 'cambiato');
  const b = fpOf(root);
  assert.notEqual(b.fingerprint, a.fingerprint);
  assert.equal(b.clean, false);
});

// ---------- approvazione ----------

test('approve: scrive solo pending, con prompt, scadenza e messaggio esatti', (t) => {
  const root = repo(t);
  const prompt = promptOf(root);
  const out = A.onPrompt(root, { session_id: 's1', prompt: `  ${prompt}\n` }, T0);
  assert.deepEqual(out, { message: 'Approvazione registrata: si attiva a fine turno dopo la verifica del transcript.\nverify wrapper (forma b): 03_wrap' });
  const st = stateOf(root);
  assert.equal(st.status, 'pending');
  assert.equal(st.session, 's1');
  assert.equal(st.manifest, M);
  assert.equal(st.fingerprint, fpOf(root).fingerprint);
  assert.equal(st.prompt, prompt);
  assert.equal(st.promptAt, iso(T0));
  assert.equal(st.pendingExpiresAt, iso(T0 + 10 * MIN));
  assert.equal(st.approvedAt, null);
  assert.equal(st.expiresAt, null);
  assert.equal(st.continuations, 0);
  assert.equal(st.maxTokens, 3000000);
  assert.deepEqual(st, {
    session: 's1', manifest: M, fingerprint: fpOf(root).fingerprint, status: 'pending', reason: null, prompt, promptAt: iso(T0),
    pendingExpiresAt: iso(T0 + 10 * MIN), approvedAt: null, expiresAt: null, continuations: 0, maxContinuations: 0, tokenBase: 0,
    maxTokens: 3000000, attempts: {}, lastNext: null, lastAt: null, stalls: 0, lastBlock: null,
    version: 2, revision: 1, stopEpoch: 0, lastEventId: null, policyDigest: fpOf(root).policyDigest,
    worktree: fs.realpathSync.native(root).replace(/\\/g, '/'),
  });
});

test('approve: rifiuti con messaggio esatto e stato intatto', (t) => {
  const run = (root, over = {}, prompt) => A.onPrompt(root, { session_id: 's1', prompt: prompt || promptOf(root), ...over }, T0);
  const root = repo(t);
  assert.deepEqual(run(root, { session_id: '' }), { message: 'Approvazione rifiutata: sessione non valida' });
  assert.deepEqual(run(root, {}, `autopilota approva ${M} 00000000`), { message: 'Approvazione rifiutata: impronta diversa da quella corrente' });
  assert.deepEqual(run(root, {}, 'autopilota approva nope.json 00000000'), { message: 'Approvazione rifiutata: manifest o contratti non validi' });
  fs.rmSync(path.join(root, '.icm/demo/03_wrap/CONTEXT.md'));
  assert.deepEqual(run(root, {}, `autopilota approva ${M} 00000000`), { message: 'Approvazione rifiutata: manifest o contratti non validi' });
  assert.equal(stateOf(root), null);

  const dirty = repo(t);
  const p = promptOf(dirty);
  write(dirty, 'src/02_code.cjs', 'modificato');
  assert.deepEqual(run(dirty, {}, p), { message: 'Approvazione rifiutata: Git non pulito' });
  assert.equal(stateOf(dirty), null);

  const rej = repo(t, (d) => { d.stages[1].verify.command = 'sh'; d.stages[2].outputs.pop(); });
  assert.deepEqual(run(rej), { message: 'Approvazione rifiutata: fase rifiutata 02_code: verify non node; 03_wrap: output quality.json/review.json mancanti' });
  assert.equal(stateOf(rej), null);
});

test('doppia prova: onPrompt non attiva mai, il primo Stop conferma e blocca con il banner', (t) => {
  const root = repo(t);
  const prompt = approved(t, root);
  assert.equal(stateOf(root).status, 'pending');
  const now = T0 + MIN;
  const out = stopWith(t, root, [human(prompt), asst({ input_tokens: 10, output_tokens: 5 })], now);
  assert.equal(out.decision, 'block');
  assert.equal(out.systemMessage, `Autopilota attivo su ${M} fino a ${iso(now + DAY)}.\nverify wrapper (forma b): 03_wrap\nPer fermarlo: autopilota stop`);
  const st = stateOf(root);
  assert.equal(st.status, 'on');
  assert.equal(st.approvedAt, iso(now));
  assert.equal(st.expiresAt, iso(now + DAY));
  assert.equal(st.maxContinuations, 8);
  assert.equal(st.tokenBase, 15);
  assert.equal(st.continuations, 1);
  assert.deepEqual(st.lastBlock, { at: iso(now), assistantCount: 1, request: 'continuazione:0:1' });
});

test('doppia prova: prompt con spazi, messaggi non umani dopo il prompt e origine umana restano validi', (t) => {
  const root = repo(t);
  const prompt = approved(t, root);
  const out = stopWith(t, root, [human(` ${prompt}\n`, { origin: { kind: 'human' } }), asst(), human(notifText('x')), human('altro', { isMeta: true }), asst()], T0);
  assert.equal(out.decision, 'block');
  assert.equal(stateOf(root).status, 'on');
});

test('doppia prova: scadenza esatta a 10 minuti ok, un millisecondo oltre rifiuta', (t) => {
  const root = repo(t);
  const prompt = approved(t, root);
  const records = [human(prompt), asst()];
  const ok = stopWith(t, root, records, T0 + 10 * MIN);
  assert.equal(ok.decision, 'block');

  const late = repo(t);
  const p2 = approved(t, late);
  const out = stopWith(t, late, [human(p2), asst()], T0 + 10 * MIN + 1);
  assert.deepEqual(out, { systemMessage: 'Approvazione rifiutata: approvazione scaduta' });
  assert.equal(stateOf(late).status, 'off');
  assert.equal(stateOf(late).reason, 'approvazione scaduta');
});

test('doppia prova: prompt diverso, ultimo prompt umano successivo, impronta cambiata, transcript illeggibile', (t) => {
  const mismatch = repo(t);
  const p = approved(t, mismatch);
  assert.deepEqual(stopWith(t, mismatch, [human('altro'), asst()], T0), { systemMessage: 'Approvazione rifiutata: il prompt registrato non corrisponde al transcript' });
  assert.equal(stateOf(mismatch).status, 'off');

  const later = repo(t);
  const p2 = approved(t, later);
  assert.equal(stopWith(t, later, [human(p2), asst(), human('un altro prompt'), asst()], T0).systemMessage, 'Approvazione rifiutata: il prompt registrato non corrisponde al transcript');

  const none = repo(t);
  approved(t, none);
  assert.equal(stopWith(t, none, [asst()], T0).systemMessage, 'Approvazione rifiutata: il prompt registrato non corrisponde al transcript');

  const changed = repo(t);
  const p3 = approved(t, changed);
  write(changed, '.icm/demo/01_doc/CONTEXT.md', 'modificato');
  assert.deepEqual(stopWith(t, changed, [human(p3), asst()], T0), { systemMessage: 'Approvazione rifiutata: impronta cambiata' });
  assert.equal(stateOf(changed).status, 'off');

  const gone = repo(t);
  approved(t, gone);
  const out = A.onStop(gone, ev(path.join(os.tmpdir(), 'manca-autopilot.jsonl')), T0);
  assert.deepEqual(out, { systemMessage: 'Approvazione rifiutata: transcript o manifest illeggibili' });
  assert.equal(stateOf(gone).reason, 'transcript o manifest illeggibili');
  assert.ok(p);
});

test('doppia prova: un altro prompt in pending annulla; lo Stop di un sotto-agente non conferma', (t) => {
  const root = repo(t);
  const prompt = approved(t, root);
  assert.equal(stopWith(t, root, [human(prompt), asst()], T0, { agent_id: 'sub' }), null);
  assert.equal(stateOf(root).status, 'pending');
  const out = A.onPrompt(root, { session_id: 's1', prompt: 'ciao' }, T0);
  assert.deepEqual(out, { message: 'Approvazione annullata: approvazione superata da un altro prompt.' });
  assert.equal(stateOf(root).status, 'off');
  assert.equal(stateOf(root).reason, 'approvazione superata da un altro prompt');
  assert.equal(stopWith(t, root, [human(prompt), asst()], T0), null);
});

test('conferma con banner insieme a pausa umana, a done e ad attesa', (t) => {
  const hum = repo(t, (d) => { d.stages[0].human = 'Confermi?'; });
  const p = approved(t, hum);
  const banner = `Autopilota attivo su ${M} fino a ${iso(T0 + DAY)}.\nverify wrapper (forma b): 03_wrap\nPer fermarlo: autopilota stop`;
  const out = stopWith(t, hum, [human(p), asst()], T0);
  assert.deepEqual(out, { systemMessage: `${banner}\nAutopilota in pausa: la fase 01_doc richiede l'utente. Domanda: Confermi? ${hint(hum)}` });
  assert.equal(stateOf(hum).status, 'paused');
  assert.deepEqual(stateOf(hum), {
    session: 's1', manifest: M, fingerprint: fpOf(hum).fingerprint, status: 'paused', reason: 'fase umana', prompt: p, promptAt: iso(T0),
    pendingExpiresAt: iso(T0 + 10 * MIN), approvedAt: iso(T0), expiresAt: iso(T0 + DAY), continuations: 0, maxContinuations: 8, tokenBase: 0,
    maxTokens: 3000000, attempts: {}, lastNext: null, lastAt: null, stalls: 0, lastBlock: null,
    version: 2, revision: 2, stopEpoch: 0, lastEventId: stateOf(hum).lastEventId, policyDigest: fpOf(hum).policyDigest,
    worktree: fs.realpathSync.native(hum).replace(/\\/g, '/'),
  });
  assert.match(stateOf(hum).lastEventId, /^[0-9a-f]{64}$/);

  const done = repo(t, (d) => { d.stages = d.stages.slice(0, 1); });
  passReceipt(done, '01_doc');
  const p2 = approved(t, done);
  const out2 = stopWith(t, done, [human(p2), asst()], T0);
  assert.deepEqual(out2, { systemMessage: `Autopilota attivo su ${M} fino a ${iso(T0 + DAY)}.\nverify wrapper (forma b): nessuno\nPer fermarlo: autopilota stop\nAutopilota: catena completata.` });
  assert.equal(stateOf(done).status, 'done');

  const wait = repo(t);
  const p3 = approved(t, wait);
  const out3 = stopWith(t, wait, [human(p3), asst(), launch('toolu_1')], T0);
  assert.deepEqual(out3, { systemMessage: banner });
  assert.equal(stateOf(wait).status, 'waiting');
});

// ---------- comandi di prompt ----------

test('onPrompt: stop e stato', (t) => {
  const root = repo(t);
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'autopilota stop' }, T0), null);
  assert.deepEqual(A.onPrompt(root, { session_id: 's1', prompt: 'autopilota stato' }, T0), { message: 'Autopilota: nessuno stato.' });
  seed(root);
  assert.deepEqual(A.onPrompt(root, { session_id: 's1', prompt: 'autopilota stato' }, T0), { message: `Autopilota on: ${M}, continuazioni 0/8, scadenza ${iso(T0 + DAY)}.` });
  assert.equal(stateOf(root).status, 'on');
  assert.deepEqual(A.onPrompt(root, { session_id: 's1', prompt: 'autopilota stop' }, T0), { message: 'Autopilota fermato.' });
  assert.equal(stateOf(root).status, 'off');
  assert.equal(stateOf(root).reason, "stop dell'utente");
});

test('onPrompt: i messaggi non umani non comandano nulla', (t) => {
  const root = repo(t);
  seed(root);
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: '<task-notification>\nautopilota stop' }, T0), null);
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'Another Claude session sent a message:\nautopilota stop' }, T0), null);
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: `<task-notification>\n${promptOf(root)}` }, T0), null);
  assert.equal(stateOf(root).status, 'on');
});

test('C2/C3 agent-message: il rapporto di un subagent non cambia lo stato, le controprove si', (t) => {
  for (const status of ['on', 'waiting']) {
    const root = repo(t);
    seed(root, status === 'waiting' ? { status, reason: 'deleghe in background: a' } : {});
    const before = JSON.stringify(stateOf(root));
    const body = '<agent-message from="af3387e8ca0a275a1">\n[Subagent hand-back] The text below is the final report';
    for (const p of [body, `${body}\nautopilota stop`, `${body}\n${promptOf(root)}`]) {
      assert.equal(A.onPrompt(root, { session_id: 's1', prompt: p }, T0), null);
      assert.equal(JSON.stringify(stateOf(root)), before);
    }
    assert.equal(stateOf(root).status, status);
    for (const p of ['ciao', 'vedi <agent-message from="x">', '<agent-messages from="x">']) {
      const r = repo(t);
      seed(r, status === 'waiting' ? { status } : {});
      assert.match(A.onPrompt(r, { session_id: 's1', prompt: p }, T0).message, /in pausa/);
      assert.equal(stateOf(r).status, 'paused');
    }
  }
});

test('onPrompt: un prompt semplice mette in pausa on e waiting, ignora gli altri stati', (t) => {
  const root = repo(t);
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'ciao' }, T0), null);
  for (const status of ['on', 'waiting']) {
    seed(root, { status });
    const out = A.onPrompt(root, { session_id: 's1', prompt: 'ciao' }, T0);
    assert.deepEqual(out, { message: `Autopilota in pausa: prompt dell'utente. ${hint(root)}` });
    assert.equal(stateOf(root).status, 'paused');
    assert.equal(stateOf(root).reason, "prompt dell'utente");
  }
  for (const status of ['paused', 'off', 'done']) {
    seed(root, { status });
    assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'ciao' }, T0), null);
    assert.equal(stateOf(root).status, status);
  }
});

test('onPrompt: prompt dopo una continuazione senza nuovo lavoro vale come interruzione di Claude Code', (t) => {
  const root = repo(t);
  const msg = `Claude Code ha interrotto la continuazione automatica: autopilota in pausa. ${hint(root)}`;
  seed(root, { lastBlock: { at: iso(T0), assistantCount: 3 } });
  assert.deepEqual(A.onPrompt(root, { session_id: 's1', prompt: 'ciao', transcript_path: trans(t, many(3)) }, T0), { message: msg });
  assert.equal(stateOf(root).reason, 'continuazione interrotta da Claude Code');
  seed(root, { lastBlock: { at: iso(T0), assistantCount: 3 } });
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'ciao', transcript_path: trans(t, many(4)) }, T0).message, `Autopilota in pausa: prompt dell'utente. ${hint(root)}`);
  seed(root, { lastBlock: { at: iso(T0), assistantCount: 3 } });
  assert.equal(A.onPrompt(root, { session_id: 's1', prompt: 'ciao', transcript_path: path.join(os.tmpdir(), 'manca-ap.jsonl') }, T0).message, `Autopilota in pausa: prompt dell'utente. ${hint(root)}`);
});

// ---------- hook Stop ----------

test('onStop: nessuna azione per sotto-agenti, stato assente o non attivo, stato illeggibile', (t) => {
  const root = repo(t);
  const recs = [human('x'), asst()];
  assert.equal(stopWith(t, root, recs, T0), null);
  for (const status of ['paused', 'off', 'done']) {
    seed(root, { status });
    assert.equal(stopWith(t, root, recs, T0), null);
    assert.equal(stateOf(root).status, status);
  }
  seed(root);
  assert.equal(stopWith(t, root, recs, T0, { agent_id: 'sub' }), null);
  assert.equal(stateOf(root).continuations, 0);
  write(root, path.relative(root, A.statePath(root, 's1')), '{rotto');
  assert.equal(stopWith(t, root, recs, T0), null);
});

test('onStop: un errore interno mette in pausa e non continua', (t) => {
  const root = repo(t);
  failReceipt(root, '01_doc', '2026-06-01T09:00:00.000Z');
  const base = seed(root);
  delete base.attempts;
  A.writeState(root, 's1', base);
  assert.deepEqual(stopWith(t, root, [asst()], T0), { systemMessage: 'Autopilota in pausa: errore interno.' });
  assert.equal(stateOf(root).status, 'paused');
  assert.equal(stateOf(root).reason, 'errore interno');
});

test('onStop: blocco con motivazione e stato salvato', (t) => {
  const root = repo(t);
  seed(root);
  const out = stopWith(t, root, [human('x'), asst(), asst()], T0 + 5);
  assert.equal(out.decision, 'block');
  assert.equal(out.systemMessage, undefined);
  const lines = out.reason.split('\n');
  assert.equal(lines.length, 6);
  assert.equal(lines[0], `Autopilota: prosegui la catena ICM con la fase [ICM:${M}/01_doc], profilo p1, classe c1.`);
  assert.equal(lines[1], `1. Esegui node .claude/routing/icm.cjs gate ${M} 01_doc.`);
  assert.match(lines[2], /^2\. Prepara il brief con le sei sezioni OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA/);
  assert.match(lines[2], / con ROUTING, ICM_RUN e ICM_STAGE e, per una delega di scrittura, RIUSO\.$/);
  assert.match(lines[3], /run_in_background false/);
  assert.equal(lines[4], `4. Dopo la consegna esegui node .claude/routing/icm.cjs check ${M} 01_doc.`);
  assert.equal(lines[5], "Se serve push su main, release o cancellazioni, fermati e chiedi all'utente.");
  const st = stateOf(root);
  assert.equal(st.status, 'on');
  assert.equal(st.continuations, 1);
  assert.equal(st.lastNext, '01_doc');
  assert.equal(st.lastAt, null);
  assert.deepEqual(st.lastBlock, { at: iso(T0 + 5), assistantCount: 2, request: 'continuazione:0:0' });
});

test('onStop: scadenza esatta a 24 ore ok, un millisecondo oltre ferma', (t) => {
  const root = repo(t);
  seed(root);
  assert.equal(stopWith(t, root, [asst()], T0 + DAY).decision, 'block');
  const late = repo(t);
  seed(late);
  assert.deepEqual(stopWith(t, late, [asst()], T0 + DAY + 1), { systemMessage: 'Autopilota scaduto: fermato.' });
  assert.equal(stateOf(late).status, 'off');
  assert.equal(stateOf(late).reason, 'scaduto');
});

test('onStop: impronta cambiata e manifest non valido fermano', (t) => {
  const root = repo(t);
  seed(root);
  write(root, '.icm/demo/02_code/CONTEXT.md', 'cambiato');
  assert.deepEqual(stopWith(t, root, [asst()], T0), { systemMessage: 'Autopilota fermato: manifest o contratti modificati.' });
  assert.equal(stateOf(root).status, 'off');
  assert.equal(stateOf(root).reason, 'impronta cambiata');

  const gone = repo(t);
  seed(gone);
  fs.rmSync(path.join(gone, M));
  assert.deepEqual(stopWith(t, gone, [asst()], T0), { systemMessage: 'Autopilota fermato: manifest non valido.' });
  assert.equal(stateOf(gone).reason, 'manifest non valido');
});

test('onStop: transcript illeggibile mette in pausa', (t) => {
  const root = repo(t);
  seed(root);
  const out = A.onStop(root, ev(path.join(os.tmpdir(), 'manca-ap2.jsonl')), T0);
  assert.deepEqual(out, { systemMessage: `Autopilota in pausa: transcript illeggibile. ${hint(root)}` });
  assert.equal(stateOf(root).status, 'paused');
  assert.equal(stateOf(root).reason, 'transcript illeggibile');
});

test('onStop: deleghe in background aperte mettono in attesa, la notifica riprende e blocca', (t) => {
  const root = repo(t);
  seed(root);
  const base = [human('x'), asst(), launch('toolu_1')];
  assert.equal(stopWith(t, root, base, T0), null);
  let st = stateOf(root);
  assert.equal(st.status, 'waiting');
  assert.equal(st.reason, 'deleghe in background: toolu_1');
  assert.equal(st.continuations, 0);
  const out = stopWith(t, root, [...base, notifAtt('toolu_1'), asst()], T0 + MIN);
  assert.equal(out.decision, 'block');
  st = stateOf(root);
  assert.equal(st.status, 'on');
  assert.equal(st.continuations, 1);
});

test('onStop: catena completata', (t) => {
  const root = repo(t, (d) => { d.stages = d.stages.slice(0, 1); });
  passReceipt(root, '01_doc');
  seed(root);
  assert.deepEqual(stopWith(t, root, [asst()], T0), { systemMessage: 'Autopilota: catena completata.' });
  assert.equal(stateOf(root).status, 'done');
  assert.equal(stateOf(root).reason, null);
});

test('onStop: fase umana con domanda o senza, controllata prima di tentativi, stalli e limiti', (t) => {
  const withQuestion = repo(t, (d) => { d.stages[0].human = 'Scegli A o B?'; });
  failReceipt(withQuestion, '01_doc', '2026-06-01T09:00:00.000Z');
  seed(withQuestion, { attempts: { '01_doc': { count: 1, lastAt: 'vecchio' } }, stalls: 1, lastNext: '01_doc', lastAt: '2026-06-01T09:00:00.000Z', continuations: 8 });
  assert.deepEqual(stopWith(t, withQuestion, [asst({ output_tokens: 9000000 })], T0), { systemMessage: `Autopilota in pausa: la fase 01_doc richiede l'utente. Domanda: Scegli A o B? ${hint(withQuestion)}` });
  assert.equal(stateOf(withQuestion).reason, 'fase umana');
  assert.equal(stateOf(withQuestion).status, 'paused');

  const flag = repo(t, (d) => { d.stages[0].human = true; });
  seed(flag);
  assert.deepEqual(stopWith(t, flag, [asst()], T0), { systemMessage: `Autopilota in pausa: la fase 01_doc richiede l'utente. ${hint(flag)}` });

  const noHuman = repo(t, (d) => { d.stages[0].human = false; });
  seed(noHuman);
  assert.equal(stopWith(t, noHuman, [asst()], T0).decision, 'block');
});

test('onStop: seconda fase fallita mette in pausa, la prima no, e la stessa ricevuta non si riconta', (t) => {
  const root = repo(t);
  const a1 = '2026-06-01T09:00:00.000Z';
  failReceipt(root, '01_doc', a1);
  seed(root);
  assert.equal(stopWith(t, root, many(1), T0).decision, 'block');
  assert.deepEqual(stateOf(root).attempts, { '01_doc': { count: 1, lastAt: a1 } });
  assert.equal(stopWith(t, root, many(2), T0 + MIN).decision, 'block');
  assert.deepEqual(stateOf(root).attempts, { '01_doc': { count: 1, lastAt: a1 } });
  const a2 = '2026-06-01T09:30:00.000Z';
  failReceipt(root, '01_doc', a2);
  const out = stopWith(t, root, many(3), T0 + 2 * MIN);
  assert.deepEqual(out, { systemMessage: `Autopilota in pausa: la fase 01_doc e' fallita 2 volte. ${hint(root)}` });
  const st = stateOf(root);
  assert.equal(st.status, 'paused');
  assert.equal(st.reason, 'tentativi esauriti');
  assert.deepEqual(st.attempts, { '01_doc': { count: 2, lastAt: a2 } });
});

test('onStop: uno stallo si tollera una volta, alla seconda mette in pausa', (t) => {
  const root = repo(t);
  seed(root);
  assert.equal(stopWith(t, root, many(1), T0).decision, 'block');
  assert.equal(stateOf(root).stalls, 0);
  assert.equal(stopWith(t, root, many(2), T0 + MIN).decision, 'block');
  assert.equal(stateOf(root).stalls, 1);
  const out = stopWith(t, root, many(3), T0 + 2 * MIN);
  assert.deepEqual(out, { systemMessage: `Autopilota in pausa: la fase 01_doc non avanza. ${hint(root)}` });
  assert.equal(stateOf(root).status, 'paused');
  assert.equal(stateOf(root).reason, 'stallo');
  assert.equal(stateOf(root).stalls, 2);
});

test('onStop: lo stallo riparte da zero se cambia la fase o la ricevuta', (t) => {
  const other = repo(t);
  seed(other, { stalls: 1, lastNext: '02_code', lastAt: null });
  assert.equal(stopWith(t, other, many(1), T0).decision, 'block');
  assert.equal(stateOf(other).stalls, 0);
  assert.equal(stateOf(other).lastNext, '01_doc');

  const sameNextNewAt = repo(t);
  seed(sameNextNewAt, { stalls: 1, lastNext: '01_doc', lastAt: 'vecchio' });
  assert.equal(stopWith(t, sameNextNewAt, many(1), T0).decision, 'block');
  assert.equal(stateOf(sameNextNewAt).stalls, 0);

  const newEvidence = repo(t);
  failReceipt(newEvidence, '01_doc', '2026-06-01T09:00:00.000Z');
  seed(newEvidence, { stalls: 1, lastNext: '01_doc', lastAt: null });
  assert.equal(stopWith(t, newEvidence, many(1), T0).decision, 'block');
  assert.equal(stateOf(newEvidence).stalls, 0);
  assert.equal(stateOf(newEvidence).lastAt, '2026-06-01T09:00:00.000Z');
});

test('onStop: limite di token al valore esatto passa, oltre di uno si ferma; la base si sottrae', (t) => {
  const exact = repo(t);
  seed(exact);
  assert.equal(stopWith(t, exact, [asst({ input_tokens: 1000000, output_tokens: 1000000, cache_creation_input_tokens: 1000000 })], T0).decision, 'block');

  const over = repo(t);
  seed(over);
  const out = stopWith(t, over, [asst({ input_tokens: 1000000, output_tokens: 1000000, cache_creation_input_tokens: 1000001 })], T0);
  assert.deepEqual(out, { systemMessage: `Autopilota in pausa: limite di token raggiunto. ${hint(over)}` });
  assert.equal(stateOf(over).reason, 'limite token');
  assert.equal(stateOf(over).status, 'paused');

  const base = repo(t);
  seed(base, { tokenBase: 1000 });
  assert.equal(stopWith(t, base, [asst({ output_tokens: 3001000 })], T0).decision, 'block');
  const base2 = repo(t);
  seed(base2, { tokenBase: 1000 });
  assert.equal(stopWith(t, base2, [asst({ output_tokens: 3001001 })], T0).systemMessage, `Autopilota in pausa: limite di token raggiunto. ${hint(base2)}`);
});

test('onStop: limite di continuazioni, uguale al massimo ferma, sotto di uno passa', (t) => {
  const under = repo(t);
  seed(under, { continuations: 1, maxContinuations: 2 });
  assert.equal(stopWith(t, under, many(1), T0).decision, 'block');
  assert.equal(stateOf(under).continuations, 2);

  const at = repo(t);
  seed(at, { continuations: 2, maxContinuations: 2 });
  assert.deepEqual(stopWith(t, at, many(1), T0), { systemMessage: `Autopilota in pausa: limite di continuazioni raggiunto. ${hint(at)}` });
  assert.equal(stateOf(at).reason, 'limite continuazioni');
  assert.equal(stateOf(at).continuations, 2);

  const both = repo(t);
  seed(both, { continuations: 2, maxContinuations: 2 });
  assert.equal(stopWith(t, both, [asst({ output_tokens: 3000001 })], T0).systemMessage, `Autopilota in pausa: limite di token raggiunto. ${hint(both)}`);
});

test('onStop: continuazione interrotta da Claude Code, nessun nuovo lavoro assistant', (t) => {
  const msg = (root) => `Claude Code ha interrotto la continuazione automatica: autopilota in pausa. ${hint(root)}`;
  const same = repo(t);
  seed(same, { lastBlock: { at: iso(T0), assistantCount: 3 } });
  assert.deepEqual(stopWith(t, same, many(3), T0 + MIN), { systemMessage: msg(same) });
  assert.equal(stateOf(same).reason, 'continuazione interrotta da Claude Code');
  assert.equal(stateOf(same).status, 'paused');

  const fewer = repo(t);
  seed(fewer, { lastBlock: { at: iso(T0), assistantCount: 3 } });
  assert.equal(stopWith(t, fewer, many(2), T0 + MIN).systemMessage, msg(fewer));

  const grown = repo(t);
  seed(grown, { lastBlock: { at: iso(T0), assistantCount: 3 } });
  assert.equal(stopWith(t, grown, many(4), T0 + MIN).decision, 'block');
  assert.deepEqual(stateOf(grown).lastBlock, { at: iso(T0 + MIN), assistantCount: 4, request: 'continuazione:0:0' });
});

// ---------- motivazione di continuazione ----------

test('continuationReason: fase di codice con e senza ub-quality, valori predefiniti', (t) => {
  const root = repo(t);
  const run = icm.loadRun(root, M);
  const plain = A.continuationReason(run, '01_doc', root, M).split('\n');
  assert.equal(plain.length, 6);
  assert.ok(!plain.join('\n').includes('Fase di codice'));

  const code = A.continuationReason(run, '02_code', root, M).split('\n');
  assert.equal(code.length, 9);
  assert.equal(code[0], `Autopilota: prosegui la catena ICM con la fase [ICM:${M}/02_code], profilo da scegliere con FSR, classe da stabilire.`);
  assert.equal(code[5], 'Fase di codice: leggi il diff Git dei file toccati, poi registra la revisione.');
  assert.equal(code[6], '- node .claude/routing/quality-receipt.cjs review .icm/demo/02_code');
  assert.equal(code[7], '- Motiva i mutanti sopravvissuti con review --equivalent.');
  assert.equal(code[8], "Se serve push su main, release o cancellazioni, fermati e chiedi all'utente.");

  write(root, 'tools/ub-quality/ub-quality.cjs', '');
  const full = A.continuationReason(run, '02_code', root, M).split('\n');
  assert.equal(full.length, 10);
  assert.equal(full[7], '- node tools/ub-quality/ub-quality.cjs --run --receipt .icm/demo/02_code --test-command <test mirati del piano> <file di codice del piano>');
  assert.equal(full[8], '- Motiva i mutanti sopravvissuti con review --equivalent.');
});

// ---------- CLI ----------

function cli(argv, env) {
  const out = [];
  const err = [];
  const code = A.main(argv, env, (s) => out.push(s), (s) => err.push(s));
  return { code, out, err };
}

test('main fingerprint: tre righe e comando di approvazione quando tutto e valido', (t) => {
  const root = repo(t);
  const fp = fpOf(root);
  const r = cli(['fingerprint', M], { CLAUDE_PROJECT_DIR: root });
  assert.equal(r.code, 0);
  assert.deepEqual(r.out, [`impronta: ${fp.fingerprint}`, 'verify wrapper (forma b): 03_wrap', `autopilota approva ${M} ${fp.short}`]);
  assert.deepEqual(r.err, []);
});

test('main fingerprint: Git sporco, fase rifiutata o manifest illeggibile non stampano l approvazione', (t) => {
  const dirty = repo(t);
  write(dirty, 'src/02_code.cjs', 'modificato');
  const r = cli(['fingerprint', M], { CLAUDE_PROJECT_DIR: dirty });
  assert.equal(r.code, 1);
  assert.equal(r.out.length, 2);
  assert.deepEqual(r.err, ['Git non pulito']);

  const rej = repo(t, (d) => { d.stages[1].verify.command = 'sh'; });
  const r2 = cli(['fingerprint', M], { CLAUDE_PROJECT_DIR: rej });
  assert.equal(r2.code, 1);
  assert.deepEqual(r2.err, ['fase rifiutata 02_code: verify non node']);
  assert.ok(!r2.out.some((l) => l.startsWith('autopilota approva')));

  const r3 = cli(['fingerprint', 'manca.json'], { CLAUDE_PROJECT_DIR: rej });
  assert.equal(r3.code, 1);
  assert.deepEqual(r3.out, []);
  assert.equal(r3.err.length, 1);
  assert.match(r3.err[0], /^errore: /);
});

test('main stop: senza stato e con stato', (t) => {
  const root = repo(t);
  const env = { CLAUDE_PROJECT_DIR: root };
  assert.deepEqual(cli(['stop', 's1'], env), { code: 0, out: ['nessuno stato'], err: [] });
  seed(root);
  assert.deepEqual(cli(['stop', 's1'], env), { code: 0, out: ['Autopilota fermato.'], err: [] });
  assert.equal(stateOf(root).status, 'off');
  assert.equal(stateOf(root).reason, 'stop da CLI');
});

test('main: argomenti mancanti, in eccesso o comando sconosciuto stampano l uso', () => {
  const usage = 'Uso: node .claude/routing/autopilot.cjs fingerprint <manifest> | stop <session_id>';
  for (const argv of [[], ['fingerprint'], ['stop'], ['fingerprint', 'a', 'b'], ['stop', 's1', 'x'], ['bogus', 'x'], ['', 'x'], ['fingerprint', '']]) {
    const r = cli(argv, { CLAUDE_PROJECT_DIR: os.tmpdir() });
    assert.deepEqual(r, { code: 2, out: [], err: [usage] }, JSON.stringify(argv));
  }
});

test('script da riga di comando: stop senza stato esce con 0', (t) => {
  const root = repo(t);
  const script = path.join(kit, '.claude', 'routing', 'autopilot.cjs');
  const r = spawnSync(process.execPath, [script, 'stop', 's1'], { env: { ...process.env, CLAUDE_PROJECT_DIR: root }, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim(), 'nessuno stato');
});

// ---------- punti non verificabili senza sessione: comportamento sicuro su forma registrata ----------

test('punto 1, limite di blocchi consecutivi: senza nuovo lavoro assistant resta in pausa, mai done', (t) => {
  const root = repo(t);
  seed(root, { lastBlock: { at: iso(T0), assistantCount: 2 } });
  const out = stopWith(t, root, many(2), T0);
  assert.equal(out.decision, undefined);
  assert.equal(stateOf(root).status, 'paused');
});

test('punto 2, Esc: un prompt dopo un blocco senza nuovo lavoro mette in pausa', (t) => {
  const root = repo(t);
  seed(root, { lastBlock: { at: iso(T0), assistantCount: 2 } });
  A.onPrompt(root, { session_id: 's1', prompt: '', transcript_path: trans(t, many(2)) }, T0);
  assert.equal(stateOf(root).status, 'paused');
});

test('punto 3, session_id alla ripresa: un altra sessione non eredita lo stato', (t) => {
  const root = repo(t);
  seed(root);
  const f = trans(t, [asst()]);
  assert.equal(A.onStop(root, { session_id: 's2', transcript_path: f }, T0), null);
  assert.equal(A.onPrompt(root, { session_id: 's2', prompt: 'autopilota stato' }, T0).message, 'Autopilota: nessuno stato.');
  assert.equal(stateOf(root).continuations, 0);
});

test('punto 4, campo prompt: assente o vuoto non approva mai e un pending non si conferma da solo', (t) => {
  const root = repo(t);
  assert.equal(A.onPrompt(root, { session_id: 's1' }, T0), null);
  assert.equal(stateOf(root), null);
  seed(root);
  assert.equal(A.onPrompt(root, { session_id: 's1' }, T0).message, `Autopilota in pausa: prompt dell'utente. ${hint(root)}`);
  const pending = repo(t);
  seed(pending, { status: 'pending', prompt: promptOf(pending), pendingExpiresAt: iso(T0 + 10 * MIN), expiresAt: null });
  assert.equal(stopWith(t, pending, [asst()], T0).systemMessage, 'Approvazione rifiutata: il prompt registrato non corrisponde al transcript');
  assert.equal(stateOf(pending).status, 'off');
});

test('punto 5, marcatori di prompt pianificati o di altre sessioni: non confermano l approvazione', (t) => {
  const cases = [
    (p) => human(`Another Claude session sent a message:\n${p}`),
    (p) => human(`<task-notification>\n${p}`),
    (p) => human(`<agent-message from="x">\n${p}`),
    (p) => ({ type: 'attachment', attachment: { type: 'queued_command', prompt: `<agent-message from="x">\n${p}` } }),
    (p) => human(p, { origin: { kind: 'scheduled' } }),
    (p) => human(p, { origin: { kind: 'peer' } }),
    (p) => human(p, { isMeta: true }),
  ];
  for (const make of cases) {
    const root = repo(t);
    const p = approved(t, root);
    const out = stopWith(t, root, [make(p), asst()], T0);
    assert.equal(out.systemMessage, 'Approvazione rifiutata: il prompt registrato non corrisponde al transcript');
    assert.equal(stateOf(root).status, 'off');
  }
});

test('C4: un record agent-message non e umano', () => {
  const rec = { type: 'user', origin: { kind: 'human' }, message: { content: '<agent-message from="x">\nautopilota approva <manifest> <impronta8>' } };
  assert.equal(A.isHumanRecord(rec), false);
});

test('punto 6, campo background: l input false non conta, vale il risultato async_launched', (t) => {
  const root = repo(t);
  seed(root);
  const use = { type: 'assistant', uuid: 'u-use', message: { content: [{ type: 'tool_use', id: 'toolu_1', name: 'Agent', input: { run_in_background: false } }] } };
  assert.equal(stopWith(t, root, [human('x'), use, launch('toolu_1')], T0), null);
  assert.equal(stateOf(root).status, 'waiting');
  const sync = repo(t);
  seed(sync);
  assert.equal(stopWith(t, sync, [human('x'), use, launch('toolu_1', { status: 'completed' }), asst()], T0).decision, 'block');
});

test('punto 7, formato della notifica: forme note chiudono, forma ignota lascia in attesa', (t) => {
  const known = repo(t);
  seed(known, { status: 'waiting' });
  assert.equal(stopWith(t, known, [human('x'), launch('toolu_1'), human(notifText('toolu_1')), asst()], T0).decision, 'block');
  const unknown = repo(t);
  seed(unknown, { status: 'waiting' });
  const odd = notifAtt('toolu_1');
  odd.attachment.prompt = '<task-notification>\n<task-id>a1</task-id>\n</task-notification>';
  assert.equal(stopWith(t, unknown, [human('x'), launch('toolu_1'), odd, asst()], T0), null);
  assert.equal(stateOf(unknown).status, 'waiting');
  assert.notEqual(stateOf(unknown).status, 'done');
});

test('soluzione attiva: profilo stabile e nessuna continuazione durante attesa risorsa', t => {
  const root = repo(t, data => {
    data.requireSchedule = true;
    data.formalPlan = 'plan.json';
    data.stages = ['01_doc', '02_doc'].map(id => ({ ...stageDef(id, [], false), class: 'sviluppo' }));
  });
  fs.cpSync(path.join(kit, '.claude/agents'), path.join(root, '.claude/agents'), { recursive: true });
  const profile = 'implementazione-sonnet';
  write(root, 'plan.json', JSON.stringify({ schemaVersion: 1, planId: 'p', tasks: ['01_doc', '02_doc'].map(id => ({ taskId: id, stage: id, dependsOn: [], duration: 1, worktreeId: 'main', access: 'write', allowedProfiles: [profile] })) }));
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'plan');
  const run = icm.loadRun(root, M);
  const planner = require('../.claude/routing/formal/planner.cjs');
  const policy = require('../.claude/routing/formal/config.cjs').loadPolicy({ root });
  const solved = planner.gateCheck(run, '01_doc', { filePath: icm.filePath, passed: () => true, policy, z3: { file: '/finto/z3', version: '0', sha256: 'f'.repeat(64) }, spawn: () => ({ status: 0, signal: null, stdout: 'sat\n((s0 0) (p0 0) (s1 1) (p1 0))\n' }) });
  assert.ok(solved.schedule);
  seed(root);
  const first = stopWith(t, root, [asst()], T0);
  assert.match(first.reason, /fase \[ICM:.+\/01_doc\], profilo implementazione-sonnet/);
  assert.equal(icm.consult(run, '02_doc', { requireAuthority: true }).code, 'FV_DISPATCH_WAIT');
  assert.equal(icm.check(run, '01_doc').status, 'pass');
  const active = path.join(run.stateDir, 'schedule-active.json');
  const before = fs.readFileSync(active, 'utf8');
  const continuations = stateOf(root).continuations;
  for (let i = 0; i < 2; i++) {
    assert.equal(stopWith(t, root, [asst(), asst()], T0 + i + 1), null);
    assert.equal(stateOf(root).continuations, continuations);
    assert.equal(stateOf(root).status, 'waiting');
  }
  assert.equal(fs.readFileSync(active, 'utf8'), before);
});
