'use strict';
// Processo figlio: legge { toolsDir, root, files } da stdin e scrive su stdout i problemi di SpotBugs.
// SpotBugs legge le classi compilate in root, non i testi inviati.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { RULES } = require('./spotbugs-rules.cjs');
const { spotbugsLib, javaBinary } = require('./lint-tools.cjs');

const needsBuild = true;
const MAX_BUFFER = 256 * 1024 * 1024;
const MAX_DEPTH = 4;
const SKIPPED_DIRS = new Set(['node_modules', '.git', 'target']);
const MAIN_FILE = /^(?:(.+?)\/)?src\/main\/java\/.+\.java$/i;
const IGNORED_FILE = /(^|\/)(package-info|module-info)\.java$/;
const SOURCE_DIR = 'src/main/java';
const CLASS_DIR = 'target/classes';
const BUILD_HINT = 'esegui mvn -B -o test-compile';
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/)?([A-Za-z_][\w.:-]*)(\s(?:[^"'<>/]|"[^"]*"|'[^']*'|\/(?!>))*)?(\/)?>|([^<]+)/g;
const ATTRIBUTE = /(?<![\w.:-])([\w.:-]+)[ \t\r\n]*=[ \t\r\n]*(?:"([^"]*)"|'([^']*)')/g;

const toPosix = p => String(p).replace(/\\/g, '/');
const nativeJoin = (root, rel) => path.join(root, ...(rel ? rel.split('/') : []));

// ---- argomenti ----

function spotbugsArgs({ lib, aux, output, classDirs: dirs }) {
  return ['-cp', path.join(lib, '*'), 'edu.umd.cs.findbugs.FindBugs2', '-xml:withMessages', '-low',
    '-auxclasspath', aux.join(path.delimiter), '-output', output, ...dirs];
}

// ---- file e moduli ----

function pathOf(entry) {
  return toPosix(typeof entry === 'string' ? entry : entry.path);
}

function mainPaths(sources) {
  return sources.map(pathOf).filter(p => MAIN_FILE.test(p));
}

function moduleOf(p) {
  return (MAIN_FILE.exec(p) || [])[1] || '';
}

function moduleList(sources) {
  return [...new Set(mainPaths(sources).map(moduleOf))].sort();
}

const classDirOf = module => (module ? `${module}/${CLASS_DIR}` : CLASS_DIR);

// Cartelle target/classes, relative e posix, dei moduli dei sorgenti main.
function classDirs(root, sources) {
  return moduleList(sources).map(classDirOf).sort();
}

// ---- classi aggiornate ----

function mtimeOf(file) {
  try { return fs.statSync(file).mtimeMs; } catch { return 0; }
}

function newestClass(dir) {
  let newest = 0;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    const time = e.isDirectory() ? newestClass(full) : e.name.endsWith('.class') && mtimeOf(full);
    newest = Math.max(newest, time || 0);
  }
  return newest;
}

function newestSource(root, sources, module) {
  const own = mainPaths(sources).filter(p => moduleOf(p) === module && !IGNORED_FILE.test(p));
  return Math.max(0, ...own.map(p => mtimeOf(nativeJoin(root, p))));
}

function staleMessage(module) {
  return `classi Java assenti o non aggiornate in ${classDirOf(module)}: ${BUILD_HINT}`;
}

function checkFresh(root, sources, module) {
  const dir = nativeJoin(root, classDirOf(module));
  const classTime = fs.existsSync(dir) ? newestClass(dir) : 0;
  if (classTime === 0 || classTime < newestSource(root, sources, module)) throw new Error(staleMessage(module));
}

// ---- classpath ausiliario ----

function isModule(dir) {
  return fs.existsSync(path.join(dir, ...SOURCE_DIR.split('/'))) || fs.existsSync(path.join(dir, ...CLASS_DIR.split('/')));
}

function subDirs(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && !SKIPPED_DIRS.has(e.name)).map(e => path.join(dir, e.name));
  } catch {
    return [];
  }
}

function walkModules(dir, depth, out) {
  if (isModule(dir)) out.push(dir);
  if (depth < MAX_DEPTH) for (const d of subDirs(dir)) walkModules(d, depth + 1, out);
  return out;
}

// target/classes assolute di tutti i moduli della radice.
function auxClasses(root) {
  return walkModules(path.resolve(root), 0, []).map(d => path.join(d, ...CLASS_DIR.split('/'))).sort();
}

// ---- XML ----

function entity(whole, name) {
  if (Object.hasOwn(ENTITIES, name)) return ENTITIES[name];
  const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
}

const decode = text => String(text).replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, entity);

function parseAttributes(text) {
  const attrs = {};
  for (const m of text.matchAll(ATTRIBUTE)) attrs[m[1]] = decode(m[2] === undefined ? m[3] : m[2]);
  return attrs;
}

const newNode = (name, attrs) => ({ name, attrs, children: [], text: '' });

function tagToken(stack, m) {
  if (m[2]) {
    if (stack.length > 1) stack.pop();
    return;
  }
  const node = newNode(m[3], parseAttributes(m[4] || ''));
  stack[stack.length - 1].children.push(node);
  if (!m[5]) stack.push(node);
}

function applyToken(stack, m) {
  const top = stack[stack.length - 1];
  if (m[1] !== undefined) top.text += m[1];
  else if (m[6] !== undefined) top.text += decode(m[6]);
  else if (m[3]) tagToken(stack, m);
}

function parseXml(xml) {
  const root = newNode('#root', {});
  const stack = [root];
  for (const m of String(xml).matchAll(TOKEN)) applyToken(stack, m);
  return root;
}

function collect(node, name, out = []) {
  for (const c of node.children) {
    if (c.name === name) out.push(c);
    collect(c, name, out);
  }
  return out;
}

const childrenOf = (node, name) => (node ? node.children.filter(c => c.name === name) : []);
const isPrimary = node => node.attrs.primary === 'true';
const primaryChild = (node, name) => childrenOf(node, name).find(isPrimary) || null;

function sourceLineOf(bug, cls, method) {
  const direct = primaryChild(bug, 'SourceLine');
  return direct || childrenOf(method, 'SourceLine')[0] || childrenOf(cls, 'SourceLine')[0] || null;
}

function lineNumber(sourceLine) {
  const n = Number(sourceLine.attrs.start);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function bugFinding(bug, sourceRoot) {
  const cls = primaryChild(bug, 'Class');
  const method = primaryChild(bug, 'Method');
  const where = sourceLineOf(bug, cls, method);
  if (!where || !where.attrs.sourcepath) return null;
  const message = childrenOf(bug, 'LongMessage')[0];
  return {
    path: path.posix.join(sourceRoot, toPosix(where.attrs.sourcepath)),
    ruleId: `spotbugs/${bug.attrs.type}`,
    line: lineNumber(where),
    className: cls ? cls.attrs.classname || '' : '',
    methodName: method ? method.attrs.name || '' : '',
    message: message ? message.text.trim() : '',
  };
}

function toFindings(xml, sourceRoot) {
  return collect(parseXml(xml), 'BugInstance').map(b => bugFinding(b, sourceRoot)).filter(Boolean);
}

// ---- lancio ----

function failure(why) {
  return new Error(`spotbugs fallito (${why})`);
}

function runJava(spawn, java, cwd, args, output) {
  const r = spawn(java, args, { cwd, encoding: 'utf8', shell: false, maxBuffer: MAX_BUFFER });
  if (r.error) throw failure(r.error.message);
  if (r.status !== 0) throw failure(`uscita ${r.status}: ${String(r.stderr || '').trim()}`);
  if (!fs.existsSync(output)) throw failure('file di uscita mancante');
  return fs.readFileSync(output, 'utf8');
}

function analyzeModule(ctx, module, index) {
  const output = path.join(ctx.tmp, `out-${index}.xml`);
  const dirs = [nativeJoin(ctx.root, classDirOf(module))];
  const args = spotbugsArgs({ lib: ctx.lib, aux: ctx.aux, output, classDirs: dirs });
  const xml = runJava(ctx.spawn, ctx.java, ctx.root, args, output);
  return toFindings(xml, module ? `${module}/${SOURCE_DIR}` : SOURCE_DIR);
}

function keepSent(findings, sent) {
  return findings.filter(f => sent.has(f.path) && Object.hasOwn(RULES, f.ruleId)).map(f => ({ ...f, column: 1 }));
}

function makeTmp() {
  const base = fs.realpathSync.native(os.tmpdir());
  return fs.realpathSync.native(fs.mkdtempSync(path.join(base, 'spotbugs-run-')));
}

// `spawn` è iniettabile per i test.
function analyze(input, spawn = spawnSync) {
  const sent = new Set(mainPaths(input.files));
  if (sent.size === 0) return [];
  const root = path.resolve(input.root);
  const modules = moduleList(input.files);
  for (const m of modules) checkFresh(root, input.files, m);
  const tmp = makeTmp();
  try {
    const ctx = { root, tmp, spawn, lib: spotbugsLib(input.toolsDir), java: javaBinary(process.env), aux: auxClasses(root) };
    return keepSent(modules.flatMap((m, i) => analyzeModule(ctx, m, i)), sent);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on('data', c => chunks.push(c));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', reject);
  });
}

async function main() {
  const input = JSON.parse(await readStdin());
  process.stdout.write(JSON.stringify(analyze(input)), () => {});
}

module.exports = { needsBuild, spotbugsArgs, classDirs, auxClasses, toFindings, analyze };

if (require.main === module) {
  main().catch(e => {
    process.stderr.write(String(e && e.stack || e) + '\n');
    process.exitCode = 1;
  });
}
