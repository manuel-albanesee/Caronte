'use strict';
// Profilo Windows Sandbox: solo cartelle temporanee, nessun avvio della VM.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sb = require('../isolation-sandbox.cjs');
const cli = require('../isolate-cli.cjs');

function tmp() { return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-wsb-test-'))); }
function layout() {
  const base = tmp();
  const d = { base, input: path.join(base, 'in'), output: path.join(base, 'out'), outDir: path.join(base, 'prof'), repo: path.join(base, 'repo') };
  for (const k of ['input', 'output', 'outDir', 'repo']) fs.mkdirSync(d[k]);
  d.done = () => fs.rmSync(base, { recursive: true, force: true });
  return d;
}
const present = { env: { SystemRoot: 'C:\\Windows' }, platform: 'win32', exists: () => true };
const absent = { env: { SystemRoot: 'C:\\Windows' }, platform: 'win32', exists: () => false };

test('XML: impostazioni sicure e input in sola lettura', () => {
  const d = layout();
  try {
    const r = sb.generateProfile({ input: d.input, output: d.output, outDir: d.outDir, repoRoot: d.repo, ...present });
    const xml = fs.readFileSync(r.file, 'utf8');
    for (const t of ['Networking', 'ClipboardRedirection', 'vGPU', 'PrinterRedirection', 'AudioInput', 'VideoInput']) assert.match(xml, new RegExp(`<${t}>Disable</${t}>`));
    assert.match(xml, /<ProtectedClient>Enable<\/ProtectedClient>/);
    assert.doesNotMatch(xml, /LogonCommand/);
    const folders = xml.match(/<MappedFolder>[\s\S]*?<\/MappedFolder>/g);
    assert.equal(folders.length, 2);
    assert.match(folders[0], /<ReadOnly>true<\/ReadOnly>/);
    assert.match(folders[1], /<ReadOnly>false<\/ReadOnly>/);
    assert.ok(folders[0].includes(d.input));
  } finally { d.done(); }
});

test('XML: escape di & < > " \'', () => {
  assert.equal(sb.xmlEscape('a&b<c>d"e\'f'), 'a&amp;b&lt;c&gt;d&quot;e&apos;f');
  const d = layout();
  try {
    const odd = path.join(d.base, 'a&b\'c');
    fs.mkdirSync(odd);
    const r = sb.generateProfile({ input: odd, output: d.output, outDir: d.outDir, repoRoot: d.repo, ...present });
    const xml = fs.readFileSync(r.file, 'utf8');
    assert.ok(xml.includes('a&amp;b&apos;c'));
    assert.ok(!xml.includes('a&b'));
  } finally { d.done(); }
});

test('NON_VERIFICATO sempre, con motivo se Windows Sandbox assente', () => {
  const d = layout();
  try {
    const r = sb.generateProfile({ input: d.input, output: d.output, outDir: d.outDir, repoRoot: d.repo, ...absent });
    assert.equal(r.status, 'NON_VERIFICATO');
    assert.equal(r.sandboxPresent, false);
    assert.match(r.reason, /assente/);
    assert.equal(sb.detectWindowsSandbox({}, 'linux').present, false);
  } finally { d.done(); }
});

test('NON_VERIFICATO anche con Sandbox presente (VM mai avviata)', () => {
  const d = layout();
  try {
    const r = sb.generateProfile({ input: d.input, output: d.output, outDir: d.outDir, repoRoot: d.repo, ...present });
    assert.equal(r.status, 'NON_VERIFICATO');
    assert.match(r.reason, /non e stata avviata/);
  } finally { d.done(); }
});

function rejects(d, over, category) {
  assert.throws(() => sb.generateProfile({ input: d.input, output: d.output, outDir: d.outDir, repoRoot: d.repo, ...present, ...over }), (e) => e.category === category, category);
}

test('rifiuti: relativi, uguali, annidati, repo, .git', () => {
  const d = layout();
  try {
    rejects(d, { input: 'relativo' }, 'percorso-relativo');
    rejects(d, { output: d.input }, 'input-uguale-output');
    const inner = path.join(d.input, 'sub'); fs.mkdirSync(inner);
    rejects(d, { output: inner }, 'output-dentro-input');
    rejects(d, { input: inner, output: d.input }, 'input-dentro-output');
    rejects(d, { input: d.repo }, 'radice-repo-rifiutata');
    rejects(d, { input: d.base }, 'radice-repo-rifiutata');
    fs.mkdirSync(path.join(d.repo, '.git'));
    rejects(d, { input: path.join(d.repo, '.git') }, 'git-rifiutato');
    rejects(d, { input: d.repo, repoRoot: null }, 'git-rifiutato');
    rejects(d, { outDir: d.input }, 'out-sovrapposto');
    rejects(d, { input: path.join(d.base, 'manca') }, 'percorso-inesistente');
    assert.equal(fs.existsSync(path.join(d.outDir, sb.PROFILE_NAME)), false);
  } finally { d.done(); }
});

test('rifiuta link simbolici/giunzioni e non sovrascrive', () => {
  const d = layout();
  try {
    const link = path.join(d.base, 'link');
    try { fs.symlinkSync(d.input, link, 'junction'); } catch { return; }
    rejects(d, { input: link }, 'link-rifiutato');
    sb.generateProfile({ input: d.input, output: d.output, outDir: d.outDir, repoRoot: d.repo, ...present });
    rejects(d, {}, 'profilo-esistente');
  } finally { d.done(); }
});

test('CLI sandbox-profile: esito NON_VERIFICATO, rifiuti BLOCCATO, uso errato', () => {
  const d = layout();
  const log = { out: [], err: [] };
  const deps = { cwd: d.repo, out: (s) => log.out.push(s), err: (s) => log.err.push(s), hostEnv: { SystemRoot: 'C:\\nessuno' } };
  try {
    assert.equal(cli.main(['sandbox-profile', d.input, d.output, '--out', d.outDir], deps), cli.EXIT.OK);
    assert.match(log.out.join('\n'), /NON_VERIFICATO/);
    assert.ok(fs.existsSync(path.join(d.outDir, sb.PROFILE_NAME)));
    assert.equal(cli.main(['sandbox-profile', d.input, d.input, '--out', d.base], deps), cli.EXIT.BLOCKED);
    assert.equal(cli.main(['sandbox-profile', d.input], deps), cli.EXIT.USAGE);
    assert.equal(fs.existsSync(path.join(d.repo, '.claude')), false);
  } finally { d.done(); }
});
