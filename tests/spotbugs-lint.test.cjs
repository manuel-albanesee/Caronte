const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { tmpDir } = require('./helpers/lint-fixture.cjs');
const lt = require('../tools/static-analysis/lint-tools.cjs');
const rules = require('../tools/static-analysis/spotbugs-rules.cjs');
const runner = require('../tools/static-analysis/spotbugs-runner.cjs');

const SHA = 'f8eb9cf4ac8e1b29b3e29567541eef3f30b3bf49ff3880670a7963092cd8a859';
// Copia di prova: un difetto del codice non deve poter cancellare lo zip dell'utente.
function copyOfZip(source) {
  if (!source || !fs.existsSync(source)) return undefined;
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'sb-zip-'));
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  const copy = path.join(dir, 'spotbugs.zip');
  fs.copyFileSync(source, copy);
  return copy;
}
const ZIP = copyOfZip(process.env.CARONTE_SPOTBUGS_ZIP);
const JAVA = spawnSync(process.platform === 'win32' ? 'java.exe' : 'java', ['-version']);
// Salto solo se manca java o lo zip di spotbugs.
const skipReal = (JAVA.error || JAVA.status !== 0 || !ZIP) ? 'java o spotbugs assenti' : false;
const HINT = 'esegui node tools/static-analysis/lint-tools.cjs install spotbugs';

function codes(severity) {
  return Object.keys(rules.RULES).filter(k => rules.RULES[k].severity === severity).map(k => k.slice(9));
}

function put(root, rel, text = '') {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}

function setTime(file, seconds) {
  fs.utimesSync(file, seconds, seconds);
}

// ---- regole ----

test('regole: 23 codici, 13 alta, 7 media, 3 bassa', () => {
  assert.equal(Object.keys(rules.RULES).length, 23);
  assert.equal(codes('alta').length, 13);
  assert.equal(codes('media').length, 7);
  assert.equal(codes('bassa').length, 3);
  assert.ok(codes('alta').includes('NP_ALWAYS_NULL'));
  assert.ok(codes('media').includes('REC_CATCH_EXCEPTION'));
  assert.ok(codes('bassa').includes('SE_BAD_FIELD'));
});

test('regole: OFF con motivo, disgiunto da RULES; impronta a 64 cifre', () => {
  assert.deepEqual(Object.keys(rules.OFF).sort(), ['spotbugs/CT_CONSTRUCTOR_THROW', 'spotbugs/EI_EXPOSE_REP', 'spotbugs/EI_EXPOSE_REP2']);
  for (const [k, v] of Object.entries(rules.OFF)) {
    assert.ok(String(v).length >= 10, k);
    assert.ok(!(k in rules.RULES), k);
  }
  assert.match(rules.rulesSha256(), /^[0-9a-f]{64}$/);
  assert.notEqual(rules.rulesSha256(rules.RULES, {}), rules.rulesSha256());
  assert.ok(rules.LINT_FILE.test('A.JAVA'));
  assert.ok(!rules.LINT_FILE.test('a.js'));
});

// ---- lint-tools ----

test('lint-tools: costanti e uso', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'static-analysis', 'lint-tools.cjs'), 'utf8');
  for (const s of [SHA, '4.10.5', 'spotbugs-f8eb9cf4', "'xf'", 'jar']) assert.ok(src.includes(s), s);
  assert.equal(lt.SPOTBUGS_VERSION, '4.10.5');
  assert.equal(typeof lt.installSpotbugs, 'function');
  assert.equal(typeof lt.checkSpotbugs, 'function');
  assert.ok(src.includes('[eslint|ruff|spotbugs]'));
});

test('lint-tools: java da JAVA_HOME se esiste, altrimenti java', () => {
  const home = tmpDir('sb-java-');
  const bin = put(home, 'bin/java');
  assert.equal(lt.javaBinary({ JAVA_HOME: home }, 'java', 'linux'), bin);
  assert.equal(lt.javaBinary({ JAVA_HOME: path.join(home, 'no') }), 'java');
  assert.equal(lt.javaBinary({}, 'jar'), 'jar');
  put(home, 'bin/jar.exe');
  assert.equal(lt.javaBinary({ JAVA_HOME: home }, 'jar', 'win32'), path.join(home, 'bin', 'jar.exe'));
});

test('lint-tools: assente, alterato e spotbugsLib', () => {
  const root = tmpDir('sb-tools-');
  const opts = { env: { CARONTE_LINT_TOOLS: root }, home: '/nonexistent' };
  const r = lt.checkSpotbugs(opts);
  assert.equal(r.ok, false);
  assert.equal(path.basename(r.dir), 'spotbugs-f8eb9cf4');
  assert.deepEqual(r.errors, [`analizzatore mancante: spotbugs; ${HINT}`]);
  assert.equal(lt.spotbugsLib(r.dir), path.join(r.dir, 'spotbugs-4.10.5', 'lib'));
});

function fakeInstallRun(calls, jarText = 'jar') {
  return (command, args, options) => {
    calls.push({ command, args, options });
    if (path.basename(command).startsWith('jar')) put(options.cwd, 'spotbugs-4.10.5/lib/a.jar', jarText);
    return { status: 0, stdout: '', stderr: '' };
  };
}

test('installazione: impronta dello zip diversa, nessuna cartella pubblicata', () => {
  const root = tmpDir('sb-bad-');
  const bad = put(root, 'bad.zip', 'non e lo zip');
  const calls = [];
  const opts = { env: { CARONTE_LINT_TOOLS: path.join(root, 't'), CARONTE_SPOTBUGS_ZIP: bad }, home: '/nonexistent', run: fakeInstallRun(calls) };
  assert.throws(() => lt.installSpotbugs(opts), /spotbugs: impronta dello zip diversa da quella attesa/);
  assert.equal(calls.length, 0);
  assert.ok(!fs.existsSync(path.join(root, 't', 'spotbugs-f8eb9cf4')));
});

test('installazione: download con curl senza shell quando manca CARONTE_SPOTBUGS_ZIP', () => {
  const root = tmpDir('sb-curl-');
  const calls = [];
  const run = (command, args, options) => {
    calls.push({ command, args, options });
    if (command === 'curl') put(path.dirname(args[args.indexOf('--output') + 1]), 'spotbugs.zip', 'finto');
    return { status: 0, stdout: '', stderr: '' };
  };
  assert.throws(() => lt.installSpotbugs({ env: { CARONTE_LINT_TOOLS: root }, home: '/nonexistent', run }), /impronta dello zip/);
  const curl = calls[0];
  assert.equal(curl.command, 'curl');
  assert.deepEqual(curl.args.slice(0, 5), ['--fail', '--location', '--silent', '--show-error', '--output']);
  assert.equal(curl.args.at(-1), 'https://github.com/spotbugs/spotbugs/releases/download/4.10.5/spotbugs-4.10.5.zip');
  assert.equal(curl.options.shell, false);
});

test('installazione: estrazione con jar xf, manifest, alterazione rilevata, zip non pubblicato', { skip: skipReal }, () => {
  const root = tmpDir('sb-inst-');
  const calls = [];
  const opts = { env: { CARONTE_LINT_TOOLS: root, CARONTE_SPOTBUGS_ZIP: ZIP }, home: '/nonexistent', run: fakeInstallRun(calls) };
  const done = lt.installSpotbugs(opts);
  assert.equal(path.basename(done.dir), 'spotbugs-f8eb9cf4');
  assert.equal(done.zipSha256, SHA);
  const jarCall = calls.find(c => path.basename(c.command).startsWith('jar'));
  assert.deepEqual(jarCall.args, ['xf', path.resolve(ZIP)]);
  assert.equal(jarCall.options.shell, false);
  const manifest = JSON.parse(fs.readFileSync(path.join(done.dir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, 1);
  assert.equal(manifest.zipSha256, SHA);
  assert.equal(manifest.spotbugs, '4.10.5');
  assert.match(manifest.libSha256, /^[0-9a-f]{64}$/);
  assert.equal(lt.checkSpotbugs(opts).ok, true);
  assert.ok(!fs.existsSync(path.join(done.dir, 'spotbugs.zip')));
  assert.equal(lt.installSpotbugs(opts).dir, done.dir);
  fs.writeFileSync(path.join(lt.spotbugsLib(done.dir), 'a.jar'), 'alterato');
  const r = lt.checkSpotbugs(opts);
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /^analizzatore alterato: spotbugs/);
});

test('installazione: uscita di jar diversa da zero è un errore', { skip: skipReal }, () => {
  const root = tmpDir('sb-fail-');
  const run = () => ({ status: 1, stdout: '', stderr: 'no' });
  const opts = { env: { CARONTE_LINT_TOOLS: root, CARONTE_SPOTBUGS_ZIP: ZIP }, home: '/nonexistent', run };
  assert.throws(() => lt.installSpotbugs(opts), /spotbugs: estrazione fallito \(1\)/);
  assert.ok(!fs.existsSync(path.join(root, 'spotbugs-f8eb9cf4')));
});

// ---- argomenti e moduli ----

test('spotbugsArgs: riga di comando esatta, senza textui', () => {
  const args = runner.spotbugsArgs({ lib: '/l', aux: ['/a', '/b'], output: '/o.xml', classDirs: ['x', 'y'] });
  assert.deepEqual(args, ['-cp', path.join('/l', '*'), 'edu.umd.cs.findbugs.FindBugs2', '-xml:withMessages', '-low',
    '-auxclasspath', ['/a', '/b'].join(path.delimiter), '-output', '/o.xml', 'x', 'y']);
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'static-analysis', 'spotbugs-runner.cjs'), 'utf8');
  assert.ok(!src.includes('-textui'));
  assert.equal(runner.needsBuild, true);
});

test('classDirs: solo main, relative, posix, senza doppioni, ordinate', () => {
  const files = [
    { path: 'b/src/main/java/p/B.java' }, { path: 'src/main/java/A.java' }, { path: 'src/main/java/C.java' },
    { path: 'a/src/test/java/T.java' }, 'b/src/main/java/D.java', { path: 'README.md' },
  ];
  assert.deepEqual(runner.classDirs('/r', files), ['b/target/classes', 'target/classes']);
  assert.deepEqual(runner.classDirs('/r', [{ path: 'src/test/java/T.java' }]), []);
});

test('aux: target/classes di tutti i moduli, saltando node_modules, .git e target, profondità 4', () => {
  const root = tmpDir('sb-aux-');
  put(root, 'src/main/java/A.java');
  put(root, 'b/target/classes/X.class');
  put(root, 'c/d/e/f/src/main/java/F.java');
  put(root, 'c/d/e/f/g/src/main/java/G.java');
  put(root, 'node_modules/m/src/main/java/N.java');
  put(root, 'target/classes/Y.class');
  put(root, '.git/x/src/main/java/Z.java');
  const rel = runner.auxClasses(root).map(p => path.relative(root, p).split(path.sep).join('/'));
  assert.deepEqual(rel, ['b/target/classes', 'c/d/e/f/target/classes', 'target/classes']);
});

// ---- XML ----

const bug = (type, inner) => `<BugInstance type="${type}" priority="1">${inner}</BugInstance>`;
const primaryClass = (src = 'b/B.java') => `<Class classname="b.B" primary="true"><SourceLine classname="b.B" sourcepath="${src}" start="1"/></Class>`;
const primaryMethod = (line = 9) => `<Method classname="b.B" name="m" primary="true"><SourceLine classname="b.B" start="${line}" end="${line}" sourcepath="b/B.java"/></Method>`;
const direct = (line, src = 'b/B.java') => `<SourceLine classname="b.B" primary="true" start="${line}" end="${line}" sourcepath="${src}"/>`;
const wrap = body => `<?xml version="1.0"?><BugCollection>${body}</BugCollection>`;

test('toFindings: SourceLine diretta, classe e metodo primari, messaggio', () => {
  const xml = wrap(bug('NP_ALWAYS_NULL', `<ShortMessage>s</ShortMessage><LongMessage>Null &lt;x&gt; &amp; &quot;q&quot; &apos;a&apos; &#65;&#x42;</LongMessage>${primaryClass()}${primaryMethod(3)}${direct(7)}`));
  assert.deepEqual(runner.toFindings(xml, 'b/src/main/java'), [{
    path: 'b/src/main/java/b/B.java', ruleId: 'spotbugs/NP_ALWAYS_NULL', line: 7, className: 'b.B', methodName: 'm',
    message: 'Null <x> & "q" \'a\' AB',
  }]);
});

test('toFindings: ripiego sul metodo, poi sulla classe; riga 1 e metodo vuoto', () => {
  const m = runner.toFindings(wrap(bug('A_B', `<LongMessage>x</LongMessage>${primaryClass()}${primaryMethod(9)}`)), 'r');
  assert.equal(m[0].line, 9);
  assert.equal(m[0].methodName, 'm');
  const c = runner.toFindings(wrap(bug('A_B', `<LongMessage>x</LongMessage>${primaryClass('b/C.java')}`)), 'r');
  assert.equal(c[0].path, 'r/b/C.java');
  assert.equal(c[0].line, 1);
  assert.equal(c[0].methodName, '');
});

test('toFindings: ignora SourceLine non primaria, senza sourcepath e commenti', () => {
  const inner = `<LongMessage><![CDATA[a<b]]></LongMessage><Class classname="b.B" primary="true"/><SourceLine start="4"/>`;
  const xml = wrap(`<!-- <BugInstance type="X"/> -->${bug('A_B', inner)}`);
  assert.deepEqual(runner.toFindings(xml, 'r'), []);
  const ok = runner.toFindings(wrap(bug('A_B', `<LongMessage><![CDATA[a<b]]></LongMessage>${primaryClass()}`)), 'r');
  assert.equal(ok[0].message, 'a<b');
  assert.equal(runner.toFindings('', 'r').length, 0);
});

test('toFindings: attributi con / e > tra virgolette e tag che si chiudono da soli', () => {
  const cls = `<Class classname="b.B" primary="true" note='x/>y' ><SourceLine classname="b.B" sourcepath="b/B.java" start="1" /></Class>`;
  const found = runner.toFindings(wrap(bug('A_B', `<LongMessage>m</LongMessage>${cls}`)), 'r');
  assert.equal(found.length, 1);
  assert.equal(found[0].message, 'm');
});

// ---- analyze con spawn finto ----

function project(root, { stale = false, files } = {}) {
  const src = put(root, 'b/src/main/java/b/B.java', 'class B {}');
  put(root, 'src/test/java/T.java', 'class T {}');
  const cls = put(root, 'b/target/classes/b/B.class', 'x');
  setTime(src, stale ? 2000 : 1000);
  setTime(cls, 1500);
  return files || [{ path: 'b/src/main/java/b/B.java', text: '' }, { path: 'src/test/java/T.java', text: '' }];
}

function fakeSpawn(calls, body) {
  return (command, args, options) => {
    calls.push({ command, args, options });
    fs.writeFileSync(args[args.indexOf('-output') + 1], body);
    return { status: 0, stdout: '', stderr: '' };
  };
}

const sbInput = (root, files) => ({ toolsDir: path.join(root, 'tools'), root, files });
const fullBody = wrap([
  bug('NP_ALWAYS_NULL', `<LongMessage>m1</LongMessage>${primaryClass()}${primaryMethod(5)}${direct(5)}`),
  bug('DM_STRING_CTOR', `<LongMessage>m2</LongMessage>${primaryClass()}${direct(6)}`),
  bug('SE_BAD_FIELD', `<LongMessage>m3</LongMessage>${primaryClass('b/Altro.java')}${direct(2, 'b/Altro.java')}`),
].join(''));

test('analyze: un lancio per modulo, regole e file inviati, colonna 1, senza shell', () => {
  const root = tmpDir('sb-an-');
  const files = project(root);
  const calls = [];
  const out = runner.analyze(sbInput(root, files), fakeSpawn(calls, fullBody));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.shell, false);
  assert.equal(calls[0].options.cwd, root);
  assert.deepEqual(out, [{
    path: 'b/src/main/java/b/B.java', ruleId: 'spotbugs/NP_ALWAYS_NULL', line: 5, className: 'b.B', methodName: 'm', message: 'm1', column: 1,
  }]);
  const args = calls[0].args;
  assert.ok(args.includes('-xml:withMessages') && args.includes('-low'));
  assert.equal(args.at(-1), path.join(root, 'b', 'target', 'classes'));
  const output = args[args.indexOf('-output') + 1];
  assert.ok(!fs.existsSync(output));
});

test('analyze: due moduli, due lanci; nessun main, nessun lancio', () => {
  const root = tmpDir('sb-two-');
  const files = project(root);
  put(root, 'src/main/java/A.java', 'class A {}');
  put(root, 'target/classes/A.class', 'x');
  setTime(path.join(root, 'src/main/java/A.java'), 1000);
  setTime(path.join(root, 'target/classes/A.class'), 1500);
  const calls = [];
  runner.analyze(sbInput(root, [...files, { path: 'src/main/java/A.java', text: '' }]), fakeSpawn(calls, wrap('')));
  assert.equal(calls.length, 2);
  const none = [];
  assert.deepEqual(runner.analyze(sbInput(root, [{ path: 'src/test/java/T.java', text: '' }]), fakeSpawn(none, fullBody)), []);
  assert.equal(none.length, 0);
});

test('analyze: classi vecchie o assenti sono un errore, package-info ignorato', () => {
  const root = tmpDir('sb-stale-');
  const files = project(root, { stale: true });
  const calls = [];
  assert.throws(() => runner.analyze(sbInput(root, files), fakeSpawn(calls, wrap(''))),
    /classi Java assenti o non aggiornate in b\/target\/classes: esegui mvn -B -o test-compile/);
  assert.equal(calls.length, 0);
  const empty = tmpDir('sb-none-');
  put(empty, 'src/main/java/A.java', 'x');
  assert.throws(() => runner.analyze(sbInput(empty, [{ path: 'src/main/java/A.java', text: '' }]), fakeSpawn(calls, wrap(''))),
    /assenti o non aggiornate in target\/classes: esegui mvn/);
  const info = put(root, 'b/src/main/java/b/package-info.java', 'x');
  setTime(info, 3000);
  setTime(path.join(root, 'b/src/main/java/b/B.java'), 1000);
  assert.equal(runner.analyze(sbInput(root, [{ path: 'b/src/main/java/b/B.java', text: '' }, { path: 'b/src/main/java/b/package-info.java', text: '' }]),
    fakeSpawn(calls, wrap(''))).length, 0);
});

test('analyze: uscita diversa da zero, errore di avvio e file mancante sono errori', () => {
  const root = tmpDir('sb-err-');
  const files = project(root);
  const input = sbInput(root, files);
  assert.throws(() => runner.analyze(input, () => ({ status: 2, stderr: 'boom' })), /spotbugs fallito \(uscita 2: boom\)/);
  assert.throws(() => runner.analyze(input, () => ({ error: new Error('ENOENT'), status: null })), /spotbugs fallito \(ENOENT\)/);
  assert.throws(() => runner.analyze(input, () => ({ status: 0 })), /file di uscita mancante/);
});

// ---- prova reale ----

test('reale: installazione e analisi di un piccolo progetto compilato con javac', { skip: skipReal }, () => {
  const tools = tmpDir('sb-real-tools-');
  const opts = { env: { ...process.env, CARONTE_LINT_TOOLS: tools, CARONTE_SPOTBUGS_ZIP: ZIP }, home: '/nonexistent' };
  const { dir } = lt.installSpotbugs(opts);
  const root = tmpDir('sb-real-');
  const javaSrc = 'package b;\npublic class B {\n  public boolean m(String p) {\n    return p == new String("k");\n  }\n}\n';
  put(root, 'b/src/main/java/b/B.java', javaSrc);
  const classes = path.join(root, 'b', 'target', 'classes');
  fs.mkdirSync(classes, { recursive: true });
  const javac = spawnSync('javac', ['-d', classes, path.join(root, 'b', 'src', 'main', 'java', 'b', 'B.java')]);
  assert.equal(javac.status, 0, String(javac.stderr));
  const now = Date.now() / 1000 + 5;
  setTime(path.join(classes, 'b', 'B.class'), now);
  const out = runner.analyze({ toolsDir: dir, root, files: [{ path: 'b/src/main/java/b/B.java', text: javaSrc }] });
  const hit = out.find(f => f.ruleId === 'spotbugs/ES_COMPARING_PARAMETER_STRING_WITH_EQ');
  assert.ok(hit, JSON.stringify(out));
  assert.equal(hit.path, 'b/src/main/java/b/B.java');
  assert.equal(hit.line, 4);
  assert.equal(hit.className, 'b.B');
  assert.equal(hit.methodName, 'm');
  assert.equal(hit.column, 1);
});

// ---- collegamento all'analisi statica ----

const crypto = require('node:crypto');
const lint = require('../tools/static-analysis/lint.cjs');
const lc = require('../tools/static-analysis/lint-compare.cjs');
const backlog = require('../tools/static-analysis/lint-backlog.cjs');
const { ANALYZERS, analyzerById, analyzerFor } = require('../tools/static-analysis/analyzers.cjs');
const lr = require('../.claude/routing/lint-receipt.cjs');
const { git: gitIn } = require('./helpers/lint-fixture.cjs');

const SB = analyzerById('spotbugs');
const ESL = analyzerById('eslint');
const RUF = analyzerById('ruff');
const jvSha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const BASE_REL = '.caronte/lint/spotbugs-baseline.json';
const JAVA_MISSING = 'elenco SpotBugs assente: esegui node tools/static-analysis/lint.cjs scan prima di modificare il codice';
const JAVA_INVALID = 'elenco SpotBugs non valido o di un\'altra versione: esegui node tools/static-analysis/lint.cjs scan';
const finding = (over = {}) => ({ path: 'src/A.java', ruleId: 'spotbugs/NP_ALWAYS_NULL', line: 3, column: 1, className: 'a.A', methodName: 'm', message: 'msg', ...over });
const idOf = (f, texts = {}) => lint.fingerprint([f], texts, SB)[0].id;
const entryOf = (id, over = {}) => ({ id, rule: 'spotbugs/NP_ALWAYS_NULL', severity: 'alta', path: 'src/A.java', line: 3, message: 'm', ...over });
const ioOf = () => {
  const o = { out: [], err: [] };
  o.io = { out: (s) => o.out.push(s), err: (s) => o.err.push(s) };
  return o;
};

test('analizzatore spotbugs: voce, build, identità per membro e timeout', () => {
  assert.equal(ANALYZERS.length, 3);
  assert.equal(SB.needsBuild, true);
  assert.equal(SB.identity, 'member');
  assert.equal(SB.timeoutMs, 600000);
  assert.equal(SB.toolId(), `spotbugs@${lt.SPOTBUGS_VERSION}`);
  assert.equal(SB.baseline, '.caronte/lint/spotbugs-baseline.json');
  assert.equal(SB.exceptions, '.caronte/lint/spotbugs-exceptions.json');
  assert.equal(analyzerFor('x/A.java'), SB);
  assert.equal(ESL.timeoutMs, 120000);
  assert.equal(RUF.timeoutMs, 120000);
  assert.ok(!ESL.needsBuild && !RUF.needsBuild);
  assert.ok(!ESL.identity && !RUF.identity);
});

// ---- B: impronta ----

test('impronta: formula per membro, senza riga né ordinale', () => {
  const f = finding();
  const expected = jvSha(['spotbugs', f.ruleId, f.path, f.className, f.methodName].join('\0')).slice(0, 16);
  assert.equal(idOf(f), expected);
  assert.match(idOf(f), /^[0-9a-f]{16}$/);
});

test('impronta: stesso id con riga diversa e testo diverso', () => {
  assert.equal(idOf(finding({ line: 3 }), { 'src/A.java': 'a\nb\nc' }), idOf(finding({ line: 40 }), { 'src/A.java': 'x' }));
});

test('impronta: id diverso con methodName, className, regola o percorso diversi', () => {
  const ids = [finding(), finding({ methodName: 'n' }), finding({ className: 'a.Altra' }), finding({ ruleId: 'spotbugs/DM_STRING_CTOR' }), finding({ path: 'src/B.java' })].map((f) => idOf(f));
  assert.equal(new Set(ids).size, 5);
});

test('impronta: due problemi uguali nello stesso metodo danno lo stesso id, senza ordinale', () => {
  const list = lint.fingerprint([finding({ line: 3 }), finding({ line: 8 })], {}, SB);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, list[1].id);
  assert.deepEqual(list.map((e) => e.line), [3, 8]);
});

test('impronta: fatal resta fatal:<percorso>, ESLint conserva la formula con testo e ordinale', () => {
  const fatal = lint.fingerprint([{ path: 'src/A.java', ruleId: 'fatal', line: 1, column: 1, message: 'boom' }], {}, SB);
  assert.equal(fatal[0].id, 'fatal:src/A.java');
  assert.equal(fatal[0].severity, 'alta');
  const f = { path: 'a.cjs', ruleId: 'no-undef', line: 1, column: 1, message: 'm', className: 'X', methodName: 'y' };
  const g = { ...f, line: 2 };
  const out = lint.fingerprint([f, g], { 'a.cjs': 'foo  bar\nfoo bar' });
  const expected = (k) => jvSha(['eslint', 'no-undef', 'a.cjs', 'foo bar', k].join('\0')).slice(0, 16);
  assert.deepEqual(out.map((e) => e.id), [expected(0), expected(1)]);
});

// ---- C: classify a multinsieme ----

test('classify: due problemi uguali con una sola voce in elenco, new 1 old 1 fixed 0', () => {
  const r = lc.classify([{ id: 'x', rule: 'R', path: 'p' }, { id: 'x', rule: 'R', path: 'p' }], [{ id: 'x' }]);
  assert.equal(r.old.length, 1);
  assert.equal(r.new.length, 1);
  assert.equal(r.fixed.length, 0);
  assert.equal(r.excepted.length, 0);
});

test('classify: una voce in più nella base finisce in fixed', () => {
  const base = [{ id: 'x', n: 1 }, { id: 'x', n: 2 }, { id: 'x', n: 3 }, { id: 'y' }];
  const r = lc.classify([{ id: 'x', rule: 'R', path: 'p' }, { id: 'y', rule: 'R', path: 'p' }], base);
  assert.equal(r.old.length, 2);
  assert.equal(r.new.length, 0);
  assert.deepEqual(r.fixed, [{ id: 'x', n: 2 }, { id: 'x', n: 3 }]);
});

test('classify: id sparito dal codice è fixed, id nuovo è new', () => {
  const r = lc.classify([{ id: 'n', rule: 'R', path: 'p' }], [{ id: 'g' }]);
  assert.deepEqual(r.new.map((e) => e.id), ['n']);
  assert.deepEqual(r.fixed, [{ id: 'g' }]);
});

test('classify: una voce con eccezione non consuma unità della base', () => {
  const current = [{ id: 'x', rule: 'R', path: 'p1' }, { id: 'x', rule: 'R', path: 'p2' }];
  const exceptions = [{ id: 'x', rule: 'R', path: 'p1', reason: 'motivo abbastanza lungo qui' }];
  const r = lc.classify(current, [{ id: 'x' }], exceptions);
  assert.deepEqual(r.excepted.map((e) => e.path), ['p1']);
  assert.equal(r.excepted[0].reason, 'motivo abbastanza lungo qui');
  assert.deepEqual(r.old.map((e) => e.path), ['p2']);
  assert.equal(r.new.length, 0);
  assert.equal(r.fixed.length, 0);
});

test('classify: una voce fatal è sempre new e non consuma', () => {
  const r = lc.classify([{ id: 'x', rule: 'fatal', path: 'p' }, { id: 'x', rule: 'R', path: 'p' }], [{ id: 'x' }]);
  assert.deepEqual(r.new.map((e) => e.rule), ['fatal']);
  assert.deepEqual(r.old.map((e) => e.rule), ['R']);
});

test('classify: con id unici (ESLint, Ruff) il risultato è quello di sempre', () => {
  const cur = [{ id: 'a', rule: 'R', path: 'p' }, { id: 'b', rule: 'R', path: 'p' }];
  const r = lc.classify(cur, [{ id: 'a' }, { id: 'c' }]);
  assert.deepEqual(r.old.map((e) => e.id), ['a']);
  assert.deepEqual(r.new.map((e) => e.id), ['b']);
  assert.deepEqual(r.fixed.map((e) => e.id), ['c']);
});

// ---- D: compare senza ricompilare la base ----

function jvRepo({ entries = [], header = {}, commitList = true } = {}) {
  const root = tmpDir('sb-cmp-');
  gitIn(root, 'init', '-q');
  put(root, 'src/A.java', 'class A {}');
  put(root, 'src/B.java', 'class B {}');
  put(root, 'src/a.js', 'var a;');
  if (commitList) put(root, BASE_REL, JSON.stringify({ version: 1, tool: SB.toolId(), rulesSha256: SB.rules.rulesSha256(), files: 2, entries, ...header }));
  gitIn(root, 'add', '-A');
  gitIn(root, 'commit', '-q', '-m', 'base');
  return { root, base: gitIn(root, 'rev-parse', 'HEAD') };
}

function jvCompare(root, base, files, findings, over = {}) {
  const calls = [];
  const opts = {
    analyzer: SB,
    exceptions: SB.exceptions,
    readFiles: lint.readFiles,
    analyzeSent: (dir, sent, o) => {
      calls.push({ sent, fatal: o.fatal });
      return { status: 'ok', findings };
    },
    ...over,
  };
  return { calls, r: lc.compare(root, files, base, opts) };
}

test('compare: la base non si ricompila, le voci vecchie vengono dall\'elenco', () => {
  const { root, base } = jvRepo({ entries: [entryOf('i1'), entryOf('i2', { path: 'src/B.java' })] });
  const cur = [entryOf('i1', { line: 99 }), entryOf('nuovo')];
  const { calls, r } = jvCompare(root, base, ['src/A.java'], cur);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].sent.map((s) => s.path), ['src/A.java']);
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.result.old.map((e) => e.id), ['i1']);
  assert.deepEqual(r.result.new.map((e) => e.id), ['nuovo']);
  assert.deepEqual(r.result.fixed, []);
  assert.deepEqual(r.result.files, ['src/A.java']);
  assert.equal(r.result.texts['src/A.java'], jvSha('class A {}'));
});

test('compare: le voci della base sono limitate ai file richiesti, le altre non sono fixed', () => {
  const { root, base } = jvRepo({ entries: [entryOf('i1'), entryOf('i1', { line: 5 }), entryOf('i2', { path: 'src/B.java' })] });
  const { r } = jvCompare(root, base, ['src/A.java'], [entryOf('i1')]);
  assert.deepEqual(r.result.old.map((e) => e.id), ['i1']);
  assert.deepEqual(r.result.fixed.map((e) => e.id), ['i1']);
  assert.equal(r.result.new.length, 0);
});

test('compare: due problemi uguali con una sola voce in elenco, new 1 old 1 fixed 0', () => {
  const { root, base } = jvRepo({ entries: [entryOf('i1')] });
  const { r } = jvCompare(root, base, ['src/A.java'], [entryOf('i1'), entryOf('i1', { line: 20 })]);
  assert.equal(r.result.old.length, 1);
  assert.equal(r.result.new.length, 1);
  assert.equal(r.result.fixed.length, 0);
});

test('compare: l\'elenco si legge dalla revisione base, non dal worktree', () => {
  const { root, base } = jvRepo({ entries: [entryOf('i1')] });
  put(root, BASE_REL, JSON.stringify({ version: 1, tool: SB.toolId(), rulesSha256: SB.rules.rulesSha256(), entries: [entryOf('altro')] }));
  const { r } = jvCompare(root, base, ['src/A.java'], [entryOf('i1')]);
  assert.deepEqual(r.result.old.map((e) => e.id), ['i1']);
  assert.equal(r.result.new.length, 0);
});

test('compare: l\'elenco della base rovinato dal worktree non conta, uno non valido nella base sì', () => {
  const { root, base } = jvRepo({ entries: [entryOf('i1')] });
  put(root, BASE_REL, 'non json');
  assert.equal(jvCompare(root, base, ['src/A.java'], [entryOf('i1')]).r.status, 'ok');
  const bad = jvRepo({ header: { tool: 'spotbugs@0.0.1' } });
  put(bad.root, BASE_REL, JSON.stringify({ version: 1, tool: SB.toolId(), rulesSha256: SB.rules.rulesSha256(), entries: [] }));
  const r = jvCompare(bad.root, bad.base, ['src/A.java'], []).r;
  assert.deepEqual(r, { status: 'non eseguito', reason: JAVA_INVALID });
});

test('compare: ripiego sul worktree se la base non ha l\'elenco', () => {
  const { root, base } = jvRepo({ commitList: false });
  put(root, BASE_REL, JSON.stringify({ version: 1, tool: SB.toolId(), rulesSha256: SB.rules.rulesSha256(), entries: [entryOf('i1')] }));
  const { calls, r } = jvCompare(root, base, ['src/A.java'], [entryOf('i1')]);
  assert.equal(calls.length, 1);
  assert.deepEqual(r.result.old.map((e) => e.id), ['i1']);
});

test('compare: elenco assente ovunque, non eseguito con il motivo', () => {
  const { root, base } = jvRepo({ commitList: false });
  const { calls, r } = jvCompare(root, base, ['src/A.java'], []);
  assert.deepEqual(r, { status: 'non eseguito', reason: JAVA_MISSING });
  assert.equal(calls.length, 0);
});

test('compare: elenco non JSON, di un altro tool o di altre regole, non eseguito', () => {
  const garbage = jvRepo({ commitList: false });
  put(garbage.root, BASE_REL, '{rotto');
  gitIn(garbage.root, 'add', '-A');
  gitIn(garbage.root, 'commit', '-q', '-m', 'elenco');
  const cases = [
    jvRepo({ header: { tool: 'eslint@9' } }),
    jvRepo({ header: { rulesSha256: 'diverso' } }),
    jvRepo({ header: { entries: 'non un elenco' } }),
    garbage,
  ];
  for (const c of cases) {
    const { calls, r } = jvCompare(c.root, c.base, ['src/A.java'], []);
    assert.deepEqual(r, { status: 'non eseguito', reason: JAVA_INVALID });
    assert.equal(calls.length, 0);
  }
});

test('compare: elenco di un altro tool nel worktree (ripiego) non è valido', () => {
  const { root, base } = jvRepo({ commitList: false });
  put(root, BASE_REL, JSON.stringify({ version: 1, tool: 'spotbugs@1.0.0', rulesSha256: SB.rules.rulesSha256(), entries: [] }));
  assert.deepEqual(jvCompare(root, base, ['src/A.java'], []).r, { status: 'non eseguito', reason: JAVA_INVALID });
});

test('compare: base git inesistente resta l\'errore di oggi', () => {
  const { root } = jvRepo();
  const { calls, r } = jvCompare(root, '0'.repeat(40), ['src/A.java'], []);
  assert.equal(r.status, 'non eseguito');
  assert.match(r.reason, /^base 0{40} non trovata nel repository; esegui git fetch$/);
  assert.equal(calls.length, 0);
});

test('compare: git non disponibile è un errore esplicito', () => {
  const { root, base } = jvRepo();
  const spawn = () => ({ error: { code: 'ENOENT' } });
  const { r } = jvCompare(root, base, ['src/A.java'], [], { spawn });
  assert.deepEqual(r, { status: 'non eseguito', reason: 'git non disponibile: ENOENT' });
});

test('compare: una rinomina conta come nuova, le voci del vecchio percorso non si portano dietro', () => {
  const { root, base } = jvRepo({ entries: [entryOf('i1', { path: 'src/Old.java' })] });
  put(root, 'src/Old.java', 'class Old {}');
  gitIn(root, 'add', '-A');
  gitIn(root, 'commit', '-q', '-m', 'old');
  const { r } = jvCompare(root, base, ['src/A.java'], [entryOf('i9')]);
  assert.deepEqual(r.result.new.map((e) => e.id), ['i9']);
  assert.equal(r.result.old.length, 0);
  assert.equal(r.result.fixed.length, 0);
});

test('compare: un\'eccezione non consuma unità della base', () => {
  const { root, base } = jvRepo({ entries: [entryOf('i1')] });
  const exc = { id: 'i1', rule: 'spotbugs/NP_ALWAYS_NULL', path: 'src/A.java', reason: 'motivo abbastanza lungo per passare' };
  put(root, SB.exceptions, JSON.stringify([exc]));
  const { r } = jvCompare(root, base, ['src/A.java'], [entryOf('i1'), entryOf('i1', { path: 'src/A.java', rule: 'spotbugs/ALTRA' })]);
  assert.equal(r.result.excepted.length, 1);
  assert.equal(r.result.old.length, 1);
  assert.equal(r.result.new.length, 0);
});

test('compare: per ESLint la base si analizza ancora, due volte in tutto', () => {
  const { root, base } = jvRepo();
  const { calls, r } = jvCompare(root, base, ['src/a.js'], [], { analyzer: ESL, exceptions: ESL.exceptions });
  assert.equal(r.status, 'ok');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].sent, [{ path: 'src/a.js', text: 'var a;' }]);
});

test('compare: lint-compare non richiede lint.cjs', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', 'static-analysis', 'lint-compare.cjs'), 'utf8');
  assert.ok(!/require\([^)]*lint\.cjs[^)]*\)/.test(src));
});

// ---- E: check senza --base ----

function checkRoot(entries) {
  const root = tmpDir('sb-chk-');
  put(root, 'src/A.java', 'class A {}');
  put(root, BASE_REL, JSON.stringify({ version: 1, entries }));
  return root;
}

test('check senza base: conteggio a multinsieme per SpotBugs', () => {
  const f = finding();
  const id = idOf(f);
  const root = checkRoot([entryOf(id)]);
  const calls = [];
  const spawn = (cmd, args, options) => {
    calls.push(options);
    return { status: 0, stdout: JSON.stringify([f, { ...f, line: 30 }]), stderr: '' };
  };
  const r = lint.checkFiles(root, ['src/A.java'], { spawn, check: () => ({ ok: true, dir: root }) });
  assert.equal(r.status, 'ok');
  assert.equal(r.findings.length, 2);
  assert.equal(r.old.length, 1);
  assert.equal(r.new.length, 1);
  assert.equal(calls[0].timeout, 600000);
});

test('check senza base: ESLint stesso risultato e stesso ordine', () => {
  const root = tmpDir('sb-chk-js-');
  put(root, 'a.cjs', 'x\ny\nz');
  const f = (line) => ({ path: 'a.cjs', ruleId: 'no-undef', line, column: 1, message: 'm' });
  const ids = lint.fingerprint([f(1), f(2), f(3)], { 'a.cjs': 'x\ny\nz' }).map((e) => e.id);
  put(root, '.caronte/lint/eslint-baseline.json', JSON.stringify({ version: 1, entries: [{ id: ids[2] }, { id: ids[0] }] }));
  const spawn = () => ({ status: 0, stdout: JSON.stringify([f(3), f(1), f(2)]), stderr: '' });
  const r = lint.checkFiles(root, ['a.cjs'], { spawn, check: () => ({ ok: true, dir: root }) });
  assert.deepEqual(r.old.map((e) => e.line), [1, 3]);
  assert.deepEqual(r.new.map((e) => e.line), [2]);
});

// ---- F: elenco dei file, uso, messaggi ----

test('scansione: target/ escluso per SpotBugs e non per gli altri', () => {
  const names = ['a/B.java', 'target/X.java', 'm/target/Y.java', 'm/src/C.java', 'mytarget/Z.java', 'target/x.py', 'x.py'];
  const spawn = () => ({ status: 0, stdout: names.join('\0') + '\0' });
  assert.deepEqual(lint.listFiles('/r', spawn, SB), ['a/B.java', 'm/src/C.java', 'mytarget/Z.java']);
  assert.deepEqual(lint.listFiles('/r', spawn, RUF), ['target/x.py', 'x.py']);
});

test('uso: expected spotbugs stampa la testata, altro è un errore d\'uso', () => {
  const o = ioOf();
  assert.equal(lint.cli(['expected', 'spotbugs'], o.io, { root: '/' }), 0);
  const header = JSON.parse(o.out[0]);
  assert.equal(header.tool, SB.toolId());
  assert.equal(header.rulesSha256, SB.rules.rulesSha256());
  const bad = ioOf();
  assert.equal(lint.cli(['expected', 'java'], bad.io, { root: '/' }), 2);
  assert.match(bad.err[0], /expected \[eslint\|ruff\|spotbugs\]/);
  const none = ioOf();
  assert.equal(lint.cli([], none.io, { root: '/' }), 2);
  assert.ok(none.err[0].includes('expected [eslint|ruff|spotbugs]'));
});

test('MIXED: .java con .py o con .js, un analizzatore per volta', () => {
  const msg = 'un analizzatore per volta: separa i file JS/TS, Python e Java';
  for (const files of [['A.java', 'b.py'], ['A.java', 'a.js']]) {
    const o = ioOf();
    const code = lint.cli(['check', '--base', 'a'.repeat(40), '--json', ...files], o.io, { root: '/' });
    assert.equal(code, 2);
    assert.deepEqual(o.err, [msg]);
  }
});

test('check --base con .java: strumento mancante prima di tutto (uscita 3)', () => {
  const o = ioOf();
  const code = lint.cli(['check', '--base', 'a'.repeat(40), '--json', 'src/A.java'], o.io, { root: '/', check: () => ({ ok: false, errors: [`manca ${HINT}`] }) });
  assert.equal(code, 3);
  assert.deepEqual(o.err, [`manca ${HINT}`]);
});

// ---- G: timeout e motivo di stderr ----

const okCheck = () => ({ ok: true, dir: '/t' });

test('runner: timeout 600000 per spotbugs, 120000 per gli altri, esplicito vince', () => {
  const seen = [];
  const spawn = (cmd, args, options) => {
    seen.push(options.timeout);
    return { status: 0, stdout: '[]', stderr: '' };
  };
  lint.analyzeSent('/r', [], { analyzer: SB, check: okCheck, spawn });
  lint.analyzeSent('/r', [], { analyzer: ESL, check: okCheck, spawn });
  lint.analyzeSent('/r', [], { analyzer: RUF, check: okCheck, spawn });
  lint.analyzeSent('/r', [], { analyzer: SB, check: okCheck, spawn, timeoutMs: 5 });
  assert.deepEqual(seen, [600000, 120000, 120000, 5]);
});

test('runner: stderr nel motivo per spotbugs e non per eslint', () => {
  const spawn = () => ({ status: 1, stdout: '', stderr: '\r\n   classi Java assenti o non aggiornate  \nseconda riga' });
  const sb = lint.analyzeSent('/r', [], { analyzer: SB, check: okCheck, spawn });
  assert.equal(sb.status, 'non eseguito');
  assert.equal(sb.reason, 'runner terminato con uscita 1: classi Java assenti o non aggiornate');
  assert.equal(lint.analyzeSent('/r', [], { analyzer: ESL, check: okCheck, spawn }).reason, 'runner terminato con uscita 1');
  assert.equal(lint.analyzeSent('/r', [], { analyzer: RUF, check: okCheck, spawn }).reason, 'runner terminato con uscita 1');
});

test('runner: spotbugs senza stderr utile o con errore di avvio', () => {
  const quiet = () => ({ status: 2, stdout: '', stderr: ' \n\n' });
  assert.equal(lint.analyzeSent('/r', [], { analyzer: SB, check: okCheck, spawn: quiet }).reason, 'runner terminato con uscita 2');
  const absent = () => ({ status: null, error: { code: 'ETIMEDOUT' }, stderr: 'ignorata' });
  assert.equal(lint.analyzeSent('/r', [], { analyzer: SB, check: okCheck, spawn: absent }).reason, 'runner non completato: ETIMEDOUT');
});

// ---- I: prune a multinsieme ----

function pruneRoot(file, entries) {
  const root = tmpDir('sb-prune-');
  put(root, 'src/A.java', 'class A {}');
  put(root, 'a.cjs', 'x');
  put(root, file, JSON.stringify({ version: 1, tool: 't', rulesSha256: 'r', entries }));
  return root;
}

test('prune: voci doppie tenute tante quante le occorrenze di oggi', () => {
  const entries = [entryOf('a', { line: 1 }), entryOf('a', { line: 2 }), entryOf('a', { line: 3 }), entryOf('b'), entryOf('c')];
  const root = pruneRoot(BASE_REL, entries);
  const analyze = () => ({ status: 'ok', findings: [{ id: 'a' }, { id: 'a' }, { id: 'c' }] });
  const r = backlog.prune(root, { analyze });
  assert.equal(r.status, 'ok');
  assert.equal(r.removed, 2);
  const saved = JSON.parse(fs.readFileSync(path.join(root, BASE_REL), 'utf8'));
  assert.deepEqual(saved.entries.map((e) => `${e.id}${e.line || ''}`), ['a1', 'a2', 'c3']);
  assert.equal(saved.tool, 't');
});

test('prune: nulla da togliere non riscrive l\'elenco; occorrenza in più non aggiunge voci', () => {
  const root = pruneRoot(BASE_REL, [entryOf('a')]);
  const file = path.join(root, BASE_REL);
  const before = fs.readFileSync(file, 'utf8');
  const r = backlog.prune(root, { analyze: () => ({ status: 'ok', findings: [{ id: 'a' }, { id: 'a' }, { id: 'a' }] }) });
  assert.equal(r.removed, 0);
  assert.equal(r.entries.length, 1);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('prune: con id unici (ESLint) stesso risultato di sempre', () => {
  const root = pruneRoot('.caronte/lint/eslint-baseline.json', [{ id: 'e1', path: 'a.cjs' }, { id: 'e2', path: 'a.cjs' }]);
  const r = backlog.prune(root, { analyze: () => ({ status: 'ok', findings: [{ id: 'e1' }, { id: 'e3' }] }) });
  assert.equal(r.removed, 1);
  assert.deepEqual(r.entries.map((e) => e.id), ['e1']);
});

// ---- H: ricevuta lintJava ----

const JEXC = '.caronte/lint/spotbugs-exceptions.json';
const JEXP = { tool: 'spotbugs@4.10.5', rulesSha256: 'j1', since: '2020-01-01' };
const jvReadOpt = (p) => {
  try {
    return fs.readFileSync(p);
  } catch {
    return null;
  }
};
const jvLogReason = (label, buf, expected) => (buf !== null && jvSha(buf) === expected ? [] : ['log alterato']);
const jvDeps = (extra = {}) => ({ logReason: jvLogReason, readOpt: jvReadOpt, expected: JEXP, expectedJava: JEXP, ...extra });
const JREV = { lintRequired: true, baseCommit: 'b', reviewedAt: '2024-01-01' };
const JLOG = (over = {}) => ({ analyzer: 'spotbugs', tool: JEXP.tool, rulesSha256: 'j1', base: 'b', files: ['src/A.java'], new: [], old: [], fixed: [], excepted: [], texts: { 'src/A.java': jvSha('uno') }, ...over });

function javaCase(over = {}, files = {}) {
  const root = tmpDir('sb-rc-');
  const text = JSON.stringify(JLOG(over));
  put(root, 'out/sb.log', text);
  put(root, 'src/A.java', 'uno');
  for (const [rel, content] of Object.entries(files)) put(root, rel, content);
  const { texts, fixed, ...rest } = JSON.parse(text);
  const lintJava = { ...rest, log: 'out/sb.log', logSha256: jvSha(text), command: 'c', exit: 0 };
  const ctx = (o = {}) => ({ root, quality: { version: 2, lintJava }, review: JREV, outputs: ['src/A.java'], ...o });
  return { root, lintJava, ctx };
}

test('ricevuta lintJava: valida', () => {
  assert.deepEqual(lr.lintReasons(javaCase().ctx(), jvDeps()), []);
});

test('ricevuta lintJava: mancante con file .java, ignorata senza', () => {
  const { ctx } = javaCase();
  const q = { version: 2 };
  assert.deepEqual(lr.lintReasons(ctx({ quality: q }), jvDeps()), ['lintJava mancante: rigenera la ricevuta']);
  assert.deepEqual(lr.lintReasons(ctx({ quality: q, outputs: ['src/A.JAVA'] }), jvDeps()), ['lintJava mancante: rigenera la ricevuta']);
  assert.deepEqual(lr.lintReasons(ctx({ quality: q, outputs: ['README.md'] }), jvDeps()), []);
  assert.deepEqual(lr.lintReasons(ctx({ quality: q, review: {} }), jvDeps()), []);
});

test('ricevuta lintJava: saltata con «nessun file Java», con file Java nel piano, strumento mancante', () => {
  const { ctx } = javaCase();
  const skip = (skipped, outputs) => lr.lintReasons(ctx({ quality: { version: 2, lintJava: { skipped } }, outputs }), jvDeps());
  assert.deepEqual(skip('nessun file Java', ['a.md']), []);
  assert.deepEqual(skip('nessun file Java', ['src/A.java']), ['lintJava saltato ma il piano contiene file Java: rigenera la ricevuta']);
  assert.deepEqual(skip('nessun file JS/TS', ['a.md']), ['lintJava.skipped non valido: nessun file JS/TS']);
  assert.deepEqual(skip('strumento mancante', ['src/A.java']), [`lintJava non eseguito: strumento mancante; ${HINT}`]);
});

test('ricevuta lintJava: analizzatore sbagliato', () => {
  const { ctx, lintJava } = javaCase();
  assert.equal(lr.lintReasons(ctx({ quality: { version: 2, lintJava: { ...lintJava, analyzer: 'ruff' } } }), jvDeps())[0], 'lintJava: analizzatore diverso da spotbugs');
});

test('ricevuta lintJava: problema nuovo e fatal', () => {
  const n = { rule: 'spotbugs/NP_ALWAYS_NULL', path: 'src/A.java', line: 2, id: 'j1id' };
  assert.deepEqual(lr.lintReasons(javaCase({ new: [n] }).ctx(), jvDeps()), ['lintJava: nuovo spotbugs/NP_ALWAYS_NULL in src/A.java:2 (j1id)']);
  const fatal = javaCase({ new: [{ rule: 'fatal', path: 'src/A.java', message: 'boom', id: 'f' }] });
  assert.deepEqual(lr.lintReasons(fatal.ctx(), jvDeps()), ['lintJava non eseguito su src/A.java: boom']);
});

test('ricevuta lintJava: voce vecchia doppia non citata dà un solo motivo', () => {
  const dup = { old: [{ id: 'j-old' }, { id: 'j-old' }] };
  const reason = ["lintJava: problema vecchio non corretto né citato nell'handoff: j-old"];
  assert.deepEqual(lr.lintReasons(javaCase(dup, { 'h.md': 'niente' }).ctx({ handoff: () => 'h.md' }), jvDeps()), reason);
  assert.deepEqual(lr.lintReasons(javaCase(dup, { 'h.md': 'cita j-old' }).ctx({ handoff: () => 'h.md' }), jvDeps()), []);
  const two = { old: [{ id: 'j-a' }, { id: 'j-b' }, { id: 'j-a' }] };
  assert.equal(lr.lintReasons(javaCase(two, { 'h.md': 'niente' }).ctx({ handoff: () => 'h.md' }), jvDeps()).length, 2);
  assert.deepEqual(lr.lintReasons(javaCase(dup).ctx({ handoff: () => null }), jvDeps()), []);
});

test('ricevuta lintJava: eccezione letta da spotbugs-exceptions.json', () => {
  const ex = { id: 'j1id', rule: 'spotbugs/NP_ALWAYS_NULL', path: 'src/A.java', reason: 'motivo lungo abbastanza qui' };
  assert.deepEqual(lr.lintReasons(javaCase({ excepted: [ex] }, { [JEXC]: JSON.stringify([ex]) }).ctx(), jvDeps()), []);
  const other = javaCase({ excepted: [ex] }, { '.caronte/lint/ruff-exceptions.json': JSON.stringify([ex]) });
  assert.deepEqual(lr.lintReasons(other.ctx(), jvDeps()), [`lintJava: eccezione assente da ${JEXC}: j1id`]);
});

test('ricevuta lintJava: regole attese e file non coperto', () => {
  const { ctx } = javaCase();
  const bad = { ...JEXP, rulesSha256: 'zz' };
  assert.deepEqual(lr.lintReasons(ctx(), jvDeps({ expectedJava: bad })), ['lintJava: regole o versione diverse da quelle attese: rigenera la ricevuta']);
  assert.ok(lr.lintReasons(ctx({ outputs: ['src/A.java', 'src/B.java'] }), jvDeps()).includes('lintJava: file del piano non analizzato: src/B.java'));
});

// ---- valori limite del runner ----

const srcFiles = [{ path: 'src/main/java/A.java', text: '' }];
const staleCheck = (root, files = srcFiles) => runner.analyze(sbInput(root, files), fakeSpawn([], wrap('')));

test('toFindings: entità numeriche ai limiti del codice massimo e del minimo', () => {
  const msg = '&#0;|&#x0;|&#x10ffff;|&#1114111;|&#x110000;|&#1114112;';
  const out = runner.toFindings(wrap(bug('A_B', `<LongMessage>${msg}</LongMessage>${primaryClass()}`)), 'r');
  assert.equal(out[0].message, '\u0000|\u0000|\u{10ffff}|\u{10ffff}|&#x110000;|&#1114112;');
});

test('toFindings: linea 0, negativa, frazionaria, infinita, assente o non numerica', () => {
  const lineOf = start => runner.toFindings(wrap(bug('A_B', `<LongMessage>x</LongMessage>${primaryClass()}${direct(start)}`)), 'r')[0].line;
  assert.equal(lineOf('0'), 1);
  assert.equal(lineOf('1'), 1);
  assert.equal(lineOf('0.5'), 0.5);
  assert.equal(lineOf('2'), 2);
  assert.equal(lineOf('-5'), 1);
  assert.equal(lineOf('Infinity'), 1);
  assert.equal(lineOf('abc'), 1);
  const noStart = '<SourceLine classname="b.B" primary="true" sourcepath="b/B.java"/>';
  assert.equal(runner.toFindings(wrap(bug('A_B', `<LongMessage>x</LongMessage>${primaryClass()}${noStart}`)), 'r')[0].line, 1);
});

test('toFindings: tag di chiusura senza apertura non svuota la pila', () => {
  const inner = bug('A_B', `<LongMessage>x</LongMessage>${primaryClass()}${direct(4)}`);
  const xml = wrap(`</x></y>${inner}`);
  assert.equal(runner.toFindings(`</z>${xml}</BugCollection></BugCollection>`, 'r')[0].line, 4);
});

test('analyze: cartella classi assente, senza sorgenti su disco (data 0), è un errore', () => {
  const root = tmpDir('sb-lim-miss-');
  assert.throws(() => staleCheck(root), /assenti o non aggiornate in target\/classes/);
});

test('analyze: cartella classi vuota, con soli altri file o non leggibile, è un errore', () => {
  const empty = tmpDir('sb-lim-empty-');
  fs.mkdirSync(path.join(empty, 'target', 'classes'), { recursive: true });
  assert.throws(() => staleCheck(empty), /assenti o non aggiornate/);
  const other = tmpDir('sb-lim-other-');
  put(other, 'target/classes/readme.txt', 'x');
  fs.mkdirSync(path.join(other, 'target', 'classes', 'vuota'));
  assert.throws(() => staleCheck(other), /assenti o non aggiornate/);
  const file = tmpDir('sb-lim-file-');
  put(file, 'target/classes', 'non una cartella');
  assert.throws(() => staleCheck(file), /assenti o non aggiornate/);
});

test('analyze: classe con la stessa data del sorgente o data minima è aggiornata', () => {
  const same = tmpDir('sb-lim-same-');
  setTime(put(same, 'src/main/java/A.java', 'x'), 1000);
  setTime(put(same, 'target/classes/A.class', 'x'), 1000);
  assert.deepEqual(staleCheck(same), []);
  const tiny = tmpDir('sb-lim-tiny-');
  setTime(put(tiny, 'target/classes/A.class', 'x'), 0.0005);
  assert.deepEqual(staleCheck(tiny), []);
});

test('analyze: la cartella temporanea sparita durante il lancio non copre l\'errore, e viene rimossa', () => {
  const root = tmpDir('sb-lim-tmp-');
  setTime(put(root, 'target/classes/A.class', 'x'), 1000);
  let tmp = '';
  const gone = (command, args) => {
    tmp = path.dirname(args[args.indexOf('-output') + 1]);
    fs.rmSync(tmp, { recursive: true, force: true });
    return { status: 1, stdout: '', stderr: 'boom' };
  };
  assert.throws(() => runner.analyze(sbInput(root, srcFiles), gone), /spotbugs fallito \(uscita 1: boom\)/);
  const kept = [];
  runner.analyze(sbInput(root, srcFiles), (command, args) => {
    kept.push(path.dirname(args[args.indexOf('-output') + 1]));
    fs.writeFileSync(args[args.indexOf('-output') + 1], wrap(''));
    return { status: 0, stdout: '', stderr: '' };
  });
  assert.ok(!fs.existsSync(kept[0]));
  assert.notEqual(kept[0], tmp);
});

test('toFindings: senza classe, metodo e messaggio, o con nomi mancanti, i campi sono vuoti', () => {
  const bare = runner.toFindings(wrap(bug('A_B', direct(3))), 'r');
  assert.deepEqual(bare, [{ path: 'r/b/B.java', ruleId: 'spotbugs/A_B', line: 3, className: '', methodName: '', message: '' }]);
  const noNames = '<Class primary="true"/><Method primary="true"/>';
  const out = runner.toFindings(wrap(bug('A_B', `${noNames}${direct(2)}`)), 'r');
  assert.equal(out[0].className, '');
  assert.equal(out[0].methodName, '');
});

// ---- uccisione mutanti: lint-tools, backlog, compare, lint ----

const sha256Hex = (data) => crypto.createHash('sha256').update(data).digest('hex');

function manifestRoot(manifestOver, withLib = true) {
  const root = fs.realpathSync.native(tmpDir('sb-man-'));
  const dir = path.join(root, 'spotbugs-f8eb9cf4');
  const libSha = sha256Hex(`a.jar\0${sha256Hex('jar')}\n`);
  if (withLib) put(dir, 'spotbugs-4.10.5/lib/a.jar', 'jar');
  const manifest = { version: 1, zipSha256: SHA, spotbugs: '4.10.5', libSha256: libSha, ...manifestOver };
  put(dir, 'manifest.json', JSON.stringify(manifest));
  return { opts: { env: { CARONTE_LINT_TOOLS: root }, home: '/nonexistent' } };
}

test('lint-tools: manifest valido con lib integra è ok', () => {
  assert.deepEqual(lt.checkSpotbugs(manifestRoot({}).opts).errors, []);
});

test('lint-tools: ogni campo del manifest sbagliato dà strumento mancante', () => {
  const bad = [{ version: 0 }, { version: 2 }, { zipSha256: 'x' }, { spotbugs: '4.0.0' }, { libSha256: 5 }, { libSha256: null }];
  for (const over of bad) {
    const r = lt.checkSpotbugs(manifestRoot(over).opts);
    assert.deepEqual(r.errors, [`analizzatore mancante: spotbugs; ${HINT}`], JSON.stringify(over));
  }
  assert.equal(lt.checkSpotbugs(manifestRoot({}, false).opts).ok, false);
  assert.deepEqual(lt.checkSpotbugs(manifestRoot({}, false).opts).errors, [`analizzatore mancante: spotbugs; ${HINT}`]);
});

test('lint-tools: impronta della lib diversa dal manifest è alterato', () => {
  const r = lt.checkSpotbugs(manifestRoot({ libSha256: 'altra' }).opts);
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors, [`analizzatore alterato: spotbugs (atteso 4.10.5, trovato binario diverso); ${HINT}`]);
});

test('installazione: errore o uscita non zero del download sono entrambi un errore', () => {
  const cases = [[{ error: { code: 'ENOENT' }, status: 0 }, /download fallito \(ENOENT\)/], [{ status: 22 }, /download fallito \(22\)/], [{ error: { message: 'boom' }, status: null }, /download fallito \(boom\)/]];
  for (const [result, pattern] of cases) {
    const root = fs.realpathSync.native(tmpDir('sb-dl-'));
    const run = () => result;
    assert.throws(() => lt.installSpotbugs({ env: { CARONTE_LINT_TOOLS: root }, home: '/nonexistent', run }), pattern);
  }
});

test('installazione: lo zip locale indicato non viene cancellato', { skip: skipReal }, () => {
  const root = fs.realpathSync.native(tmpDir('sb-keep-'));
  const zip = path.join(fs.realpathSync.native(tmpDir('sb-keep-zip-')), 'locale.zip');
  fs.copyFileSync(ZIP, zip);
  const opts = { env: { CARONTE_LINT_TOOLS: root, CARONTE_SPOTBUGS_ZIP: zip }, home: '/nonexistent', run: fakeInstallRun([]) };
  lt.installSpotbugs(opts);
  assert.ok(fs.existsSync(zip));
});

test('installazione: lo zip scaricato è temporaneo e non resta nella cartella pubblicata', { skip: skipReal }, () => {
  const root = fs.realpathSync.native(tmpDir('sb-tmpzip-'));
  const inner = fakeInstallRun([]);
  const run = (command, args, options) => {
    if (command === 'curl') fs.copyFileSync(ZIP, args[args.indexOf('--output') + 1]);
    return inner(command, args, options);
  };
  const done = lt.installSpotbugs({ env: { CARONTE_LINT_TOOLS: root }, home: '/nonexistent', run });
  assert.ok(!fs.existsSync(path.join(done.dir, 'spotbugs.zip')));
});

test('prune: analisi non eseguita restituisce removed 0 e le voci intatte', () => {
  const root = pruneRoot(BASE_REL, [entryOf('a'), entryOf('b')]);
  const r = backlog.prune(root, { analyze: () => ({ status: 'non eseguito', reason: 'motivo' }) });
  assert.equal(r.status, 'non eseguito');
  assert.equal(r.reason, 'motivo');
  assert.equal(r.removed, 0);
  assert.equal(r.entries.length, 2);
  assert.deepEqual(r.unused, []);
});

test('prune: una sola voce tolta riscrive l\'elenco', () => {
  const root = pruneRoot(BASE_REL, [entryOf('a'), entryOf('b')]);
  const r = backlog.prune(root, { analyze: () => ({ status: 'ok', findings: [{ id: 'a' }] }) });
  assert.equal(r.removed, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(root, BASE_REL), 'utf8'));
  assert.deepEqual(saved.entries.map((e) => e.id), ['a']);
});

test('compare: per ESLint git non disponibile usa lo spawn indicato', () => {
  const { root, base } = jvRepo();
  const spawn = () => ({ error: { code: 'ENOENT' } });
  const { r } = jvCompare(root, base, ['src/a.js'], [], { analyzer: ESL, exceptions: ESL.exceptions, spawn });
  assert.deepEqual(r, { status: 'non eseguito', reason: 'git non disponibile: ENOENT' });
});

test('analyzeSent: analyzed somma file inviati e file non leggibili', () => {
  const root = fs.realpathSync.native(tmpDir('sb-anz-'));
  put(root, 'a.cjs', 'x');
  const spawn = () => ({ status: 0, stdout: '[]' });
  const r = lint.runAnalyzer(root, ['a.cjs', 'manca.cjs'], { analyzer: ESL, check: () => ({ ok: true, dir: 'd' }), spawn });
  assert.equal(r.status, 'ok');
  assert.equal(r.analyzed, 2);
});

test('checkFiles: senza elenco base o con entries non un array, nessuna voce vecchia', () => {
  const spawn = () => ({ status: 0, stdout: '[]' });
  const check = () => ({ ok: true, dir: 'd' });
  for (const baseline of [null, '{}', '{"entries":"x"}']) {
    const root = fs.realpathSync.native(tmpDir('sb-chk-'));
    put(root, 'a.cjs', 'x');
    if (baseline !== null) put(root, ESL.baseline, baseline);
    const r = lint.checkFiles(root, ['a.cjs'], { spawn, check });
    assert.equal(r.status, 'ok', String(baseline));
    assert.deepEqual([r.findings, r.old, r.new], [[], [], []], String(baseline));
  }
});
