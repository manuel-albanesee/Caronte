'use strict';
// PoC opzionale del programmatic tool calling (opzione B). Fuori dal percorso di default di Caronte.
const fs = require('node:fs');
const path = require('node:path');

const CODE_EXEC = 'code_execution_20260120';
const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';
const DEFAULT_TOOL_TIMEOUT_MS = 270000;
const DOCS_DIR = path.join(__dirname, '..', '..', 'docs');

// Haiku 4.5 non supporta la funzione. Per gli altri modelli non decidiamo qui:
// verificare capabilities.code_execution.supported dalla Models API.
function assertModelSupported(model) {
  const id = String(model || '');
  if (id.includes('haiku-4-5') || id.includes('claude-haiku-4')) {
    throw new Error('Modello non supportato dal programmatic tool calling (haiku 4.5): ' + id);
  }
}

function buildTools(tools) {
  const local = (tools || []).map((t) => Object.assign({}, t, { allowed_callers: [CODE_EXEC] }));
  return [{ type: CODE_EXEC, name: 'code_execution' }, ...local];
}

function buildRequest({ model, system, prompt, tools, maxTokens }) {
  const req = {
    model,
    max_tokens: maxTokens || 4096,
    tools: buildTools(tools),
    messages: [{ role: 'user', content: prompt }],
  };
  if (system) req.system = system;
  return req;
}

function withTimeout(promise, ms, name) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout dopo ' + ms + ' ms in ' + name)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function toContent(out) {
  return typeof out === 'string' ? out : JSON.stringify(out);
}

function errorContent(err) {
  return 'Error: ' + (err && err.message ? err.message : String(err));
}

async function execute(block, executors, timeoutMs) {
  const exec = (executors || {})[block.name];
  if (!exec) throw new Error('tool sconosciuto: ' + block.name);
  const out = await withTimeout(Promise.resolve().then(() => exec(block.input || {})), timeoutMs, block.name);
  return toContent(out);
}

async function runTool(block, executors, timeoutMs) {
  const content = await execute(block, executors, timeoutMs).catch(errorContent);
  return { type: 'tool_result', tool_use_id: block.id, content };
}

function finalText(content) {
  return (content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
}

async function runPtc({ transport, model, system, prompt, tools, executors, maxTurns = 10, toolTimeoutMs = DEFAULT_TOOL_TIMEOUT_MS }) {
  assertModelSupported(model);
  const request = buildRequest({ model, system, prompt, tools });
  let turns = 0;
  for (;;) {
    const res = await transport(request);
    turns += 1;
    if (res.stop_reason !== 'tool_use') return { text: finalText(res.content), turns, response: res };
    if (turns >= maxTurns) throw new Error('maxTurns superato: ' + maxTurns);
    const pending = res.content.filter((b) => b.type === 'tool_use');
    const results = await Promise.all(pending.map((b) => runTool(b, executors, toolTimeoutMs)));
    request.messages = [...request.messages, { role: 'assistant', content: res.content }, { role: 'user', content: results }];
    if (res.container && res.container.id) request.container = res.container.id;
  }
}

function createFetchTransport({ apiKey }) {
  return async (request) => {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': API_VERSION },
      body: JSON.stringify(request),
    });
    if (!res.ok) throw new Error('API HTTP ' + res.status);
    return res.json();
  };
}

// Executor di esempio, sola lettura su docs/.
function docTitle(file) {
  const first = fs.readFileSync(path.join(DOCS_DIR, file), 'utf8').split('\n').find((l) => l.startsWith('# '));
  return first ? first.slice(2).trim() : file;
}

function listDocs() {
  const files = fs.readdirSync(DOCS_DIR).filter((f) => f.endsWith('.md')).sort();
  return JSON.stringify(files.map((name) => ({ name, title: docTitle(name) })));
}

function readDoc({ name }) {
  const ok = typeof name === 'string' && /^[\w.-]+\.md$/.test(name) && !name.includes('..');
  if (!ok) throw new Error('nome non consentito: ' + name);
  return JSON.stringify({ name, content: fs.readFileSync(path.join(DOCS_DIR, name), 'utf8') });
}

function createDocTools() {
  const tools = [
    {
      name: 'list_docs',
      description: 'Elenca i file docs/*.md. Output: stringa JSON, array di {"name": string, "title": string}.',
      input_schema: { type: 'object', properties: {} },
    },
    {
      name: 'read_doc',
      description: 'Legge un file di docs/. Output: stringa JSON {"name": string, "content": string}.',
      input_schema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    },
  ];
  return { tools, executors: { list_docs: listDocs, read_doc: readDoc } };
}

const DEFAULT_PROMPT = 'Usa list_docs e read_doc dentro il codice per riassumere in 5 righe i documenti sul programmatic tool calling.';

async function main(argv, env) {
  const { tools } = createDocTools();
  const params = { model: 'claude-sonnet-5-5', prompt: DEFAULT_PROMPT, tools };
  if (argv.includes('--dry-run')) {
    process.stdout.write(JSON.stringify(buildRequest(params), null, 2) + '\n');
    return 0;
  }
  if (argv.includes('--live')) {
    if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY mancante per --live');
    const out = await runPtc(Object.assign({}, params, {
      transport: createFetchTransport({ apiKey: env.ANTHROPIC_API_KEY }),
      executors: createDocTools().executors,
    }));
    process.stdout.write(out.text + '\n');
    return 0;
  }
  process.stderr.write('Uso: ptc-runner.cjs --dry-run | --live\n');
  return 2;
}

module.exports = { runPtc, runTool, buildRequest, createFetchTransport, createDocTools, assertModelSupported };

if (require.main === module) {
  main(process.argv.slice(2), process.env).then((c) => { process.exitCode = c; }, (e) => {
    process.stderr.write(String(e.message) + '\n');
    process.exitCode = 1;
  });
}
