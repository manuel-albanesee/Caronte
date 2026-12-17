'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const runnerPath = path.join(__dirname, '..', 'tools', 'ptc-poc', 'ptc-runner.cjs');
const ptc = require(runnerPath);

const toolUse = (id, name, input, caller) => ({
  type: 'tool_use', id, name, input: input || {}, caller: caller || { type: 'code_execution_20260120', tool_id: 'srvtoolu_1' },
});
const reply = (stop, content) => ({ stop_reason: stop, content, container: { id: 'cont_1', expires_at: 'x' } });
const endReply = (text) => reply('end_turn', [{ type: 'text', text }]);

function scripted(responses) {
  const requests = [];
  const transport = async (req) => {
    requests.push(JSON.parse(JSON.stringify(req)));
    const next = responses.shift();
    if (!next) throw new Error('no more scripted responses');
    return next;
  };
  return { transport, requests };
}

const baseTools = [{ name: 't', description: 'd', input_schema: { type: 'object', properties: {} } }];
const opts = (extra) => Object.assign({ model: 'claude-sonnet-5-5', prompt: 'p', tools: baseTools, maxTurns: 5 }, extra);

test('due tool_use programmatici nello stesso turno: un solo user di soli tool_result', async () => {
  const { transport, requests } = scripted([
    reply('tool_use', [{ type: 'server_tool_use', id: 'srvtoolu_1', name: 'code_execution', input: { code: 'x' } }, toolUse('a', 't', { n: 1 }), toolUse('b', 't', { n: 2 })]),
    endReply('fatto'),
  ]);
  const out = await ptc.runPtc(opts({ transport, executors: { t: async (i) => 'r' + i.n } }));
  assert.strictEqual(out.text, 'fatto');
  assert.strictEqual(requests.length, 2);
  const second = requests[1];
  const last = second.messages[second.messages.length - 1];
  assert.strictEqual(last.role, 'user');
  assert.deepStrictEqual(last.content, [
    { type: 'tool_result', tool_use_id: 'a', content: 'r1' },
    { type: 'tool_result', tool_use_id: 'b', content: 'r2' },
  ]);
  assert.strictEqual(second.container, 'cont_1');
  assert.deepStrictEqual(second.tools, requests[0].tools);
  assert.strictEqual(second.messages[1].role, 'assistant');
});

test('tool_use con caller direct gestito', async () => {
  const { transport, requests } = scripted([
    reply('tool_use', [toolUse('d', 't', {}, { type: 'direct' })]),
    endReply('ok'),
  ]);
  await ptc.runPtc(opts({ transport, executors: { t: async () => 'diretto' } }));
  const last = requests[1].messages[2];
  assert.deepStrictEqual(last.content, [{ type: 'tool_result', tool_use_id: 'd', content: 'diretto' }]);
});

test('eccezione e timeout producono tool_result di errore e il ciclo prosegue', async () => {
  const { transport, requests } = scripted([
    reply('tool_use', [toolUse('e', 'boom', {}), toolUse('s', 'slow', {})]),
    endReply('ok'),
  ]);
  const executors = {
    boom: async () => { throw new Error('rotto'); },
    slow: () => new Promise(() => {}),
  };
  const out = await ptc.runPtc(opts({ transport, executors, toolTimeoutMs: 20 }));
  assert.strictEqual(out.text, 'ok');
  const results = requests[1].messages[2].content;
  assert.match(results[0].content, /^Error: .*rotto/);
  assert.match(results[1].content, /^Error: .*timeout/i);
});

test('maxTurns superato -> errore', async () => {
  const loop = () => reply('tool_use', [toolUse('a', 't', {})]);
  const { transport } = scripted([loop(), loop(), loop()]);
  await assert.rejects(
    ptc.runPtc(opts({ transport, maxTurns: 2, executors: { t: async () => 'x' } })),
    /maxTurns/
  );
});

test('richiesta iniziale senza strict/tool_choice/disable_parallel e con allowed_callers', () => {
  const req = ptc.buildRequest(opts({}));
  assert.deepStrictEqual(req.tools[0], { type: 'code_execution_20260120', name: 'code_execution' });
  assert.deepStrictEqual(req.tools[1].allowed_callers, ['code_execution_20260120']);
  const text = JSON.stringify(req);
  for (const k of ['strict', 'tool_choice', 'disable_parallel_tool_use']) assert.ok(!text.includes(k), k);
});

test('modello Haiku 4.5 rifiutato', async () => {
  for (const model of ['claude-haiku-4-5', 'claude-haiku-4-5-20251001']) {
    await assert.rejects(ptc.runPtc(opts({ model, transport: async () => endReply('x'), executors: {} })), /haiku/i);
  }
});

test('read_doc rifiuta path traversal e legge solo docs', async () => {
  const { executors } = ptc.createDocTools();
  await assert.rejects(Promise.resolve().then(() => executors.read_doc({ name: '../package.json' })), /non consentito|not allowed/i);
  await assert.rejects(Promise.resolve().then(() => executors.read_doc({ name: 'sub/x.md' })), /non consentito|not allowed/i);
  const list = JSON.parse(await executors.list_docs({}));
  assert.ok(list.some((d) => d.name === 'Caronte_Programmatic_Tool_Calling.md' && d.title));
  const doc = JSON.parse(await executors.read_doc({ name: 'Caronte_Programmatic_Tool_Calling.md' }));
  assert.ok(doc.content.length > 100);
});

test('--dry-run non usa la rete', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-'));
  const preload = path.join(dir, 'no-fetch-preload.cjs');
  fs.writeFileSync(preload, "globalThis.fetch = () => { throw new Error('NETWORK'); };\n");
  try {
    const r = spawnSync(process.execPath, ['--require', preload, runnerPath, '--dry-run'], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    const req = JSON.parse(r.stdout);
    assert.strictEqual(req.tools[0].type, 'code_execution_20260120');
    assert.ok(!/NETWORK/.test(r.stderr));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runTool: tool sconosciuto -> tool_result di errore', async () => {
  const r = await ptc.runTool({ id: 'u', name: 'nope', input: {} }, {}, 50);
  assert.deepStrictEqual(r, { type: 'tool_result', tool_use_id: 'u', content: 'Error: tool sconosciuto: nope' });
  const r2 = await ptc.runTool({ id: 'v', name: 'nope' }, undefined, 50);
  assert.strictEqual(r2.content, 'Error: tool sconosciuto: nope');
});

test('runTool: oggetto serializzato in JSON, stringa invariata, input assente -> {}', async () => {
  let seen;
  const executors = { o: async (i) => { seen = i; return { a: 1 }; }, s: () => 'testo' };
  const r = await ptc.runTool({ id: 'o', name: 'o' }, executors, 50);
  assert.strictEqual(r.content, '{"a":1}');
  assert.deepStrictEqual(seen, {});
  assert.strictEqual((await ptc.runTool({ id: 's', name: 's', input: {} }, executors, 50)).content, 'testo');
});

test('runTool: executor che lancia (anche non-Error) e timeout', async () => {
  const executors = {
    e: () => { throw new Error('rotto'); },
    p: () => Promise.reject('stringa'),
    n: () => Promise.reject(null),
    slow: () => new Promise(() => {}),
  };
  assert.strictEqual((await ptc.runTool({ id: '1', name: 'e' }, executors, 50)).content, 'Error: rotto');
  assert.strictEqual((await ptc.runTool({ id: '2', name: 'p' }, executors, 50)).content, 'Error: stringa');
  assert.strictEqual((await ptc.runTool({ id: '3', name: 'n' }, executors, 50)).content, 'Error: null');
  assert.match((await ptc.runTool({ id: '4', name: 'slow' }, executors, 10)).content, /^Error: timeout dopo 10 ms in slow/);
});
