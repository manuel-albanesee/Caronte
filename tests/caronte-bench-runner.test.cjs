'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
// Cartella temporanea privata del processo: i controlli sui residui non vedono gli altri processi.
const PRIVATE_TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-proc-'));
process.env.TMPDIR = process.env.TMP = process.env.TEMP = PRIVATE_TMP;
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
delete process.env.CARONTE_LIGHT;
delete process.env.CLAUDE_CODE_SUBAGENT_MODEL;
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-cfg-'));
const { makeIndex } = require('./helpers/fsr-index.cjs');
const fsrDir = makeIndex([{ name: 'ecc:java-reviewer', kind: 'agent', description: 'java spring reviewer agent' }]);
process.env.CARONTE_SKILL_INDEX = fsrDir;
const B = require('../tools/caronte-bench/bench.cjs');

const REPO = path.resolve(__dirname, '..');
const P = B.loadProtocol(path.join(REPO, '.icm', 'bench-kit', '01_protocollo', 'output', 'bench-kit-001', 'protocol.json'));
const OV = B.readJson(path.join(REPO, 'tools', 'caronte-bench', 'arms', 'B', 'overlay.json'));
// Dispositivo nullo per git: su Windows os.devNull (\\.\nul) fa fallire git init.
const NULL_DEVICE = process.platform === 'win32' ? 'NUL' : os.devNull;
const tmps = [];
const tmp = (p) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)); tmps.push(d); return d; };
test.after(() => {
  for (const d of [...tmps, ...tmps.map((t) => B.homeRootFor(path.join(t, 'st'))), fsrDir, process.env.CLAUDE_CONFIG_DIR]) fs.rmSync(d, { recursive: true, force: true });
  fs.rmSync(PRIVATE_TMP, { recursive: true, force: true });
});

// Con .claude symlink (copia del mutator) git non entra nel link: si elenca dal percorso reale.
const tracked = () => execFileSync('git', ['ls-files', '-z', '--', '.'], { cwd: fs.realpathSync(path.join(REPO, '.claude')), encoding: 'utf8' })
  .split('\0').filter(Boolean).map((f) => path.join('.claude', f));
// Il kit non porta settings.json condivisi: lo creano i test che ne hanno bisogno.
const kitFiles = () => tracked().filter((x) => x.split(path.sep).join('/') !== '.claude/settings.json');
function copyKit() {
  const proj = tmp('bench-kit-');
  for (const f of kitFiles()) {
    fs.mkdirSync(path.dirname(path.join(proj, f)), { recursive: true });
    fs.copyFileSync(path.join(REPO, f), path.join(proj, f));
  }
  return proj;
}

const HEAD = { arm: 'B', distributed: false, experimental: true, scope: 'light-path-off' };
// Fixture sintetica del motore overlay: file e testi propri nella copia del kit.
const synFile = (proj, i) => {
  const rel = `.claude/hooks/syn${i}.cjs`;
  fs.mkdirSync(path.join(proj, '.claude', 'hooks'), { recursive: true });
  fs.writeFileSync(path.join(proj, rel), `alfa ${i}\n`);
  return { path: rel, reason: 'x'.repeat(30), edits: [{ find: 'alfa', replace: 'beta' }] };
};

test('overlay B: forma dichiarata', () => {
  assert.equal(OV.arm, 'B');
  assert.equal(OV.distributed, false);
  assert.equal(OV.experimental, true);
  assert.equal(OV.scope, 'light-path-off');
  assert.deepEqual(OV.files, []);
});

test('copyKit senza settings.json condiviso: applyOverlay con files vuoti non cambia nulla', () => {
  const proj = copyKit();
  assert.ok(!fs.existsSync(path.join(proj, '.claude', 'settings.json')));
  assert.ok(fs.existsSync(path.join(proj, '.claude', 'routing', 'light-path.cjs')));
  const snap = () => kitFiles().map((f) => fs.readFileSync(path.join(proj, f), 'utf8')).join('\0');
  const before = snap();
  assert.deepEqual(B.applyOverlay(proj, OV), []);
  assert.equal(snap(), before);
  assert.deepEqual(kitFiles().map((f) => fs.readFileSync(path.join(REPO, f), 'utf8')).join('\0'), before);
});

// Percorso leggero vero nella copia del kit: Git, piano di consegna con 1 sorgente .cjs e 1 test node, tool di qualita finti.
function lightCopy() {
  const proj = copyKit();
  const gitEnv = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: NULL_DEVICE, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  const git = (...a) => execFileSync('git', ['-c', 'commit.gpgsign=false', ...a], { cwd: proj, encoding: 'utf8', env: gitEnv });
  fs.mkdirSync(path.join(proj, 'src'), { recursive: true });
  fs.mkdirSync(path.join(proj, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'src', 'a.cjs'), 'base\n');
  fs.writeFileSync(path.join(proj, 'tests', 'a.test.cjs'), 'base\n');
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  const tools = tmp('bench-ubtools-');
  for (const t of ['crapper', 'dryer', 'mutator']) fs.writeFileSync(path.join(tools, t), '');
  const delivery = require(path.join(proj, '.claude', 'routing', 'delivery.cjs'));
  const saved = {};
  for (const k of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM']) saved[k] = process.env[k];
  Object.assign(process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: NULL_DEVICE, GIT_CONFIG_NOSYSTEM: '1' });
  try {
    const made = delivery.plan(proj, { profile: 'implementazione-sonnet', files: ['src/a.cjs'],
      tests: [{ runner: 'node', file: 'tests/a.test.cjs', because: 'copre il modulo' }], criteria: [{ id: 'c1', description: 'funziona' }] });
    return { proj, tools, plan: delivery.loadPlan(proj, made.id) };
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}

test('percorso leggero del kit: ok senza variabile, icm_gate con CARONTE_LIGHT=off, matrice identica con ICM', () => {
  const { proj, tools, plan } = lightCopy();
  const bp = require(path.join(proj, '.claude', 'routing', 'policy.cjs'));
  const bpol = bp.load(proj, {});
  const out = (env, agent, constraints, meta) => {
    try {
      bp.checkRouting(bpol, proj, { tool_name: 'Agent', tool_input: { subagent_type: agent, description: 'x', prompt: 'x' } },
        { constraints, meta, stage: null, run: null, plan, activeRuns: [], fsrAgents: [], objective: 'Correggi il bug in src/a.cjs' }, { UB_TOOLS_DIR: tools, ...env });
      return 'ok';
    } catch (e) { return `throw:${e.reason || 'error'}`; }
  };
  const W = { CAPABILITY: 'write', ROUTING: 'sviluppo' };
  const SMALL = { LAVORO_LEGGERO: 'correzione puntuale di un bug nel modulo' };
  const ICM = { ICM_RUN: '.icm/x/run.json', ICM_STAGE: '01' };
  assert.equal(out({}, 'implementazione-sonnet', W, SMALL), 'ok');
  assert.equal(out({ CARONTE_LIGHT: 'off' }, 'implementazione-sonnet', W, SMALL), 'throw:icm_gate');
  assert.equal(out({}, 'implementazione-sonnet', W, {}), 'throw:icm_gate');
  assert.equal(out({}, 'implementazione-sonnet', W, { LAVORO_LEGGERO: '' }), 'throw:icm_gate');
  assert.equal(out({}, 'implementazione-sonnet', W, { ICM_SKIP: 'x', ...SMALL }), 'throw:icm_gate');
  for (const [agent, c] of [['implementazione-sonnet', W], ['general-purpose', W], ['decisione-opus', { CAPABILITY: 'write', ROUTING: 'meccanica' }],
    ['implementazione-sonnet', { CAPABILITY: 'write' }], ['ricerca-haiku', { ROUTING: 'ricerca' }]]) {
    assert.equal(out({ CARONTE_LIGHT: 'off' }, agent, c, ICM), out({}, agent, c, ICM), `${agent} ${JSON.stringify(c)}`);
  }
});

test('kitEnv: CARONTE_LIGHT off per B, on per C, assente per A, una sola chiave', () => {
  const light = (arm, v, key = 'CARONTE_LIGHT') => {
    const base = ctxFor();
    return B.sessionEnvFor(arm, { ...base, baseEnv: { ...base.baseEnv, ...(v === undefined ? {} : { [key]: v }) } });
  };
  for (const v of [undefined, 'on', 'off', 'x']) {
    assert.equal(light('B', v).CARONTE_LIGHT, 'off', `B ${v}`);
    assert.equal(light('C', v).CARONTE_LIGHT, 'on', `C ${v}`);
    assert.equal('CARONTE_LIGHT' in light('A', v), false, `A ${v}`);
  }
  const lk = (e) => Object.keys(e).filter((k) => /^CARONTE_LIGHT$/i.test(k));
  assert.deepEqual(lk(light('C', 'off', 'Caronte_Light')), ['CARONTE_LIGHT']);
  assert.equal(light('C', 'off', 'Caronte_Light').CARONTE_LIGHT, 'on');
  assert.deepEqual(lk(light('B', 'on', 'caronte_light')), ['CARONTE_LIGHT']);
  assert.equal(light('B', 'on', 'caronte_light').CARONTE_LIGHT, 'off');
});

test('kitSettingsOk: solo permissions ed env con la sola CARONTE_LIGHT; preflight rifiuta settings condivisi estranei', () => {
  const ok = B.kitSettingsOk;
  assert.equal(ok({ permissions: {} }), true);
  assert.equal(ok({}), true);
  assert.equal(ok({ permissions: {}, env: { CARONTE_LIGHT: 'off' } }), true);
  assert.equal(ok({ env: { CARONTE_LIGHT: 'on' } }), true);
  assert.equal(ok({ permissions: {}, hooks: {} }), false);
  assert.equal(ok({ permissions: {}, env: {} }), false);
  assert.equal(ok({ permissions: {}, env: { CARONTE_LIGHT: 'off', FSR_HOME: 'x' } }), false);
  assert.equal(ok({ permissions: {}, env: { FSR_HOME: 'x' } }), false);
  assert.equal(ok({ env: null }), false);
  assert.equal(ok(null), false);
  const withShared = (settings) => {
    const c = preCtx().c;
    const inner = c.install;
    c.install = (project, arm, ctx) => {
      inner(project, arm, ctx);
      if (settings && arm !== 'A') fs.writeFileSync(path.join(project, '.claude', 'settings.json'), JSON.stringify(settings));
    };
    return B.preflight(P, c);
  };
  assert.equal(withShared(null).checks.configIsolation, true);
  assert.equal(withShared({ permissions: { deny: [] }, env: { CARONTE_LIGHT: 'off' } }).checks.configIsolation, true);
  const bad = withShared({ permissions: {}, hooks: {} });
  assert.equal(bad.checks.configIsolation, false);
  assert.deepEqual(Object.entries(bad.checks).filter(([, v]) => !v).map(([k]) => k), ['configIsolation']);
});

test('piano: 49 righe, 1 warmup, rep 1 e 2; pilota 7 righe', () => {
  const rows = B.planSessions(P, {});
  assert.equal(rows.length, 49);
  assert.equal(rows.filter((r) => r.warmup).length, 1);
  assert.deepEqual([...new Set(rows.filter((r) => !r.warmup).map((r) => r.rep))], [1, 2]);
  assert.deepEqual(B.planSessions(P, {}), rows);
  const pil = B.planSessions(P, { pilot: true });
  assert.equal(pil.length, 7);
  assert.ok(pil.slice(1).every((r) => P.pilot.tasks.includes(r.task) && r.rep === 1));
  assert.equal(B.applyCuts(rows, ['rep-singola-T2-T6']).length, rows.filter((r) => !B.isSingle(r.task, r.rep)).length);
  assert.equal(B.maxResumesFor(P, ['resume=0']), 0);
  assert.equal(B.maxResumesFor(P, []), P.maxResumes);
  assert.deepEqual(B.reviewReps(['review-rep-singola']), [1]);
  assert.deepEqual(B.reviewReps([]), [1, 2]);
});

const ctxFor = (extra = {}) => {
  const root = tmp('bench-ctx-');
  const ub = path.join(root, 'ub');
  const rtk = path.join(root, 'rtkbin');
  const plain = path.join(root, 'plain');
  for (const d of [ub, rtk, plain]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(ub, 'crapper'), '');
  fs.writeFileSync(path.join(rtk, process.platform === 'win32' ? 'rtk.exe' : 'rtk'), '');
  const inner = path.join(REPO, 'node_modules', '.bin');
  const baseEnv = {
    PATH: [ub, rtk, plain, inner].join(path.delimiter), HOME: '/h', CLAUDECODE: '1', CLAUDE_CODE_X: 'y', CLAUDE_CONFIG_DIR: '/old',
    CARONTE_X: '1', FSR_HOME: '/f', RTK_Y: '1', ECC_Z: '1', UB_TOOLS_DIR: ub, NODE_OPTIONS: '--x', KEEP: 'v', REPOVAL: path.join(REPO, 'x'),
    ANTHROPIC_API_KEY: 'k',
  };
  return { repo: REPO, ubToolsDir: ub, config: path.join(root, 'cfg'), project: path.join(root, 'proj'), oracleDir: path.join(root, 'oracle'),
    home: path.join(root, 'home'), baseEnv, dirs: { ub, rtk, plain, inner }, ...extra };
};

test('ambiente: isolamento per braccio', () => {
  const c = ctxFor();
  for (const arm of B.ARMS) {
    const env = B.sessionEnvFor(arm, c);
    assert.deepEqual(Object.keys(env).filter((k) => /^CLAUDE/i.test(k)), ['CLAUDE_CONFIG_DIR']);
    assert.equal(env.CLAUDE_CONFIG_DIR, c.config);
    assert.equal(env.HOME, c.home);
    assert.equal(env.KEEP, 'v');
    assert.ok(!('REPOVAL' in env) && !('NODE_OPTIONS' in env));
    assert.ok(!env.PATH.includes(c.dirs.inner));
    assert.ok(env.PATH.split(path.delimiter).includes(c.dirs.plain));
  }
  const a = B.sessionEnvFor('A', c);
  assert.ok(!Object.keys(a).some((k) => /^(CARONTE|FSR|RTK|ECC|UB)_/.test(k)));
  assert.deepEqual(a.PATH.split(path.delimiter), [c.dirs.plain]);
  const bEnv = B.sessionEnvFor('B', c);
  assert.equal(bEnv.UB_TOOLS_DIR, c.ubToolsDir);
  assert.equal(bEnv.FSR_HOME, path.join(path.resolve(c.project), '.caronte', '.fsr'));
  assert.ok(bEnv.PATH.includes(c.dirs.rtk));
  assert.equal(B.sessionEnvFor('C', { ...c, home: undefined }).HOME, '/h');
});

test('stripPath rimuove singole voci', () => {
  const sep = path.delimiter;
  assert.equal(B.stripPath(['/a', '', path.join(REPO, 'b'), '/c'].join(sep), { repo: REPO, hideTools: false }), ['/a', '/c'].join(sep));
  assert.equal(B.stripPath(['/a', '/ub/x', '/ub'].join(sep), { repo: REPO, ubToolsDir: '/ub', hideTools: true, exists: () => false }), '/a');
  assert.equal(B.stripPath('/a/tool', { repo: REPO, hideTools: true, exists: (p) => p.endsWith('mutator') }), '');
});

test('prompt, trattamento e argomenti', () => {
  const t = (id) => P.tasks.find((x) => x.id === id);
  const light = P.tasks.find((x) => x.bProcedure === 'leggera');
  const chain = P.tasks.find((x) => x.bProcedure !== 'leggera');
  assert.equal(B.promptFor('A', light, P), light.goal);
  assert.equal(B.resumePromptFor('A', P), P.resumeMessage);
  assert.deepEqual(B.armTreatment('A', light, P), []);
  assert.deepEqual(B.armTreatment('B', light, P), P.arms.B.treatment);
  assert.deepEqual(B.armTreatment('B', chain, P), P.arms.C.treatment);
  assert.deepEqual(B.armTreatment('C', light, P), P.arms.C.treatment);
  assert.equal(B.taskOf(P, 'T2'), t('T2'));
  const args = B.claudeArgsFor('A', light, P);
  assert.equal(args[0], '-p');
  assert.equal(args[1], light.goal);
  assert.ok(!args.includes('--mcp-config') && args.includes('--strict-mcp-config'));
  assert.equal(args[args.indexOf('--model') + 1], P.session.model);
  assert.equal(args[args.indexOf('--max-budget-usd') + 1], String(P.session.maxBudgetUsdPerSession));
  assert.deepEqual(B.claudeArgsFor('A', light, P, { prompt: 'x' }).slice(0, 2), ['-p', 'x']);
  const r = B.resumeArgsFor('A', light, P, { sessionId: 's1' });
  assert.deepEqual(r.slice(0, 4), ['-p', P.resumeMessage, '--resume', 's1']);
});

const fakeInstall = (calls) => (project, arm) => {
  calls.push(arm);
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  for (const f of kitFiles()) {
    fs.mkdirSync(path.dirname(path.join(project, f)), { recursive: true });
    fs.copyFileSync(path.join(REPO, f), path.join(project, f));
  }
  fs.writeFileSync(path.join(project, 'CLAUDE.md'), '# kit');
};

test('setupArm: A senza kit, B con overlay solo per lavori leggeri, deny nelle settings', () => {
  const light = P.tasks.find((x) => x.bProcedure === 'leggera');
  const chain = P.tasks.find((x) => x.bProcedure !== 'leggera');
  const calls = [];
  const a = ctxFor({ install: fakeInstall(calls) });
  const ra = B.setupArm('A', light, P, a);
  assert.deepEqual(calls, []);
  assert.deepEqual(ra.treatment, []);
  assert.ok(!fs.existsSync(path.join(a.project, '.git')) && !fs.existsSync(path.join(a.project, '.claude', 'hooks')));
  assert.ok(!fs.existsSync(path.join(a.project, '.claude', 'settings.local.json')));
  const st = B.readJson(path.join(a.project, '.claude', 'settings.json'));
  assert.deepEqual(Object.keys(st), ['permissions']);
  assert.deepEqual(st.permissions.deny, B.denyRules(P, a));
  assert.ok(st.permissions.deny.some((r) => r.startsWith('Read(') && B.holds(r, a.oracleDir)));
  const b = ctxFor({ install: fakeInstall(calls) });
  B.setupArm('B', light, P, b);
  assert.deepEqual(B.readJson(path.join(b.project, '.claude', 'settings.local.json')).permissions.deny, B.denyRules(P, b));
  assert.ok(!fs.existsSync(path.join(b.project, '.claude', 'settings.json')) || !(B.readJson(path.join(b.project, '.claude', 'settings.json')).permissions || {}).deny?.includes(B.denyRules(P, b)[0]));
  const pol = fs.readFileSync(path.join(b.project, '.claude', 'routing', 'policy.cjs'), 'utf8');
  assert.doesNotMatch(pol, /lavoroLeggero/);
  assert.equal(pol, fs.readFileSync(path.join(REPO, '.claude', 'routing', 'policy.cjs'), 'utf8'));
  const md = fs.readFileSync(path.join(b.project, 'CLAUDE.md'), 'utf8');
  assert.match(md, /Variante sperimentale non distribuita/);
  assert.match(md, /percorso leggero spento/);
  assert.equal(B.sessionEnvFor('B', b).CARONTE_LIGHT, 'off');
  const c = ctxFor({ install: fakeInstall(calls) });
  B.setupArm('B', chain, P, c);
  assert.doesNotMatch(fs.readFileSync(path.join(c.project, '.claude', 'routing', 'policy.cjs'), 'utf8'), /lavoroLeggero/);
  assert.equal(fs.readFileSync(path.join(c.project, 'CLAUDE.md'), 'utf8'), '# kit');
  assert.deepEqual(calls, ['B', 'B']);
});

test('initBaseline: template vuoto, gpgsign spento, errore di git lanciato', () => {
  const seen = [];
  const ok = B.initBaseline('/p', (cmd, args, opt) => { seen.push([cmd, args, opt.cwd]); return { status: 0 }; });
  assert.equal(ok, true);
  assert.deepEqual(seen.map((s) => s[1].slice(6)).map((a) => [a[0], ...a.slice(1).filter((x) => !x.startsWith('--template'))]), [['init', '-q'], ['add', '-A'], ['commit', '-q', '-m', 'base']]);
  assert.ok(seen.every((s) => s[1].includes('commit.gpgsign=false') && s[1].includes('user.name=bench') && s[2] === '/p'));
  assert.match(seen[0][1].find((x) => x.startsWith('--template=')), /^--template=.+/);
  assert.throws(() => B.initBaseline('/p', () => ({ status: 1, stderr: 'boom' })), /git init fallito: boom/);
  let n = 0;
  assert.throws(() => B.initBaseline('/p', () => ({ status: n++ === 2 ? 1 : 0 })), /git commit fallito/);
});

test('applyOverlay valida e non scrive nulla se qualcosa non va', () => {
  const proj = copyKit();
  const f0 = synFile(proj, 0);
  const f1 = synFile(proj, 1);
  const snap = () => [...tracked().map((f) => path.join(proj, f)), path.join(proj, f0.path), path.join(proj, f1.path)]
    .filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\0');
  const before = snap();
  const bad = (patch) => ({ ...HEAD, files: [], ...patch });
  const reason = 'x'.repeat(30);
  const cases = {
    arm: bad({ arm: 'C', files: [f0] }), distributed: bad({ distributed: true, files: [f0] }), experimental: bad({ experimental: false, files: [f0] }),
    scope: bad({ scope: 'altro', files: [f0] }), 'scope vecchio': bad({ scope: 'icm-chain-light-work', files: [f0] }),
    troppi: bad({ files: Array(5).fill(f0) }), percorso: bad({ files: [{ ...f0, path: '.claude/agents/x.md' }] }),
    fuori: bad({ files: [{ ...f0, path: '.claude/hooks/../../x.cjs' }] }), motivo: bad({ files: [{ ...f0, reason: 'corto' }] }),
    duplicati: bad({ files: [f0, f0] }),
    'find assente': bad({ files: [f0, { ...f1, reason, edits: [{ find: 'NON-ESISTE-MAI', replace: 'y' }] }] }),
  };
  for (const [name, ov] of Object.entries(cases)) {
    assert.throws(() => B.applyOverlay(proj, ov), /overlay|find|occorrenz|Error/i, name);
    assert.equal(snap(), before, name);
  }
  assert.deepEqual(B.applyOverlay(proj, bad({})), []);
  assert.equal(snap(), before);
  assert.deepEqual(B.applyOverlay(proj, bad({ files: [f1, f0] })), [f0.path, f1.path]);
  assert.equal(fs.readFileSync(path.join(proj, f0.path), 'utf8'), 'beta 0\n');
  assert.equal(fs.readFileSync(path.join(proj, f1.path), 'utf8'), 'beta 1\n');
});

test('defaultInstall lancia install.cjs con --ecc-full e fallisce se lo stato non e 0', () => {
  const repo = tmp('bench-inst-');
  const out = path.join(tmp('bench-out-'), 'out.json');
  fs.writeFileSync(path.join(repo, 'install.cjs'), "require('fs').writeFileSync(process.env.OUT_FILE, JSON.stringify({ argv: process.argv.slice(2), cfg: process.env.CLAUDE_CONFIG_DIR, home: process.env.HOME })); process.exit(Number(process.env.EXIT || 0));");
  const c = ctxFor({ repo, baseEnv: { OUT_FILE: out, PATH: '' }, buildIndex: () => {} });
  B.defaultInstall('/proj', 'C', c);
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), { argv: ['/proj', '--ecc-full'], cfg: c.config, home: c.home });
  assert.throws(() => B.defaultInstall('/proj', 'C', { ...c, baseEnv: { OUT_FILE: out, PATH: '', EXIT: '3' } }), /install fallita \(stato 3\)/);
});

const KIT = B.kitNames();
test('initCheck riconosce solo i nomi del kit', () => {
  assert.ok(KIT.agents.has('implementazione-sonnet') && KIT.agents.has('ecc-tdd-guide') && !KIT.agents.has('Explore'));
  assert.ok(KIT.skills.has('sviluppo-icm'));
  const std = { agents: ['general-purpose', 'Explore', 'Plan', 'statusline-setup'], skills: ['update-config', 'review', 'init'], slash_commands: ['help', 'compact', 'init'], plugins: [{ name: 'altro' }] };
  assert.deepEqual(B.initCheck(std, 'A', P, KIT), []);
  assert.deepEqual(B.initCheck(std, 'B', P, KIT).sort(), ['init-ecc-mancante', 'init-kit-agents-mancante', 'init-kit-skills-mancante']);
  assert.deepEqual(B.initCheck({ ...std, agents: ['ecc-tdd-guide'] }, 'A', P, KIT), ['init-kit-agents-presente']);
  assert.deepEqual(B.initCheck({ ...std, slash_commands: ['sviluppo-icm'] }, 'A', P, KIT), ['init-kit-skills-presente']);
  assert.deepEqual(B.initCheck({ ...std, skills: ['ecc:x'] }, 'A', P, KIT), ['init-ecc-presente']);
  assert.deepEqual(B.initCheck({ ...std, plugins: [{ name: 'ecc@market' }] }, 'A', P, KIT), ['init-ecc-presente']);
  assert.deepEqual(B.initCheck({ agents: ['ecc-tdd-guide', 'ecc:y'], skills: ['sviluppo-icm'] }, 'C', P, KIT), []);
  assert.deepEqual(B.initCheck({ agents: ['x'] }, 'B', P, KIT), ['init-campi-assenti']);
  assert.deepEqual(B.initCheck(null, 'A', P, KIT), []);
});

test('parseStream usa l ultimo result; touchesOracle ha confine di percorso', () => {
  const text = ['{"type":"system","subtype":"init","session_id":"s0","agents":["x"],"skills":[]}', 'rumore', '',
    '{"type":"result","session_id":"s1","total_cost_usd":0.5}', '{"type":"result","session_id":"s1","total_cost_usd":0.9}'].join('\n');
  const s = B.parseStream(text);
  assert.equal(s.events.length, 3);
  assert.equal(s.sessionId, 's1');
  assert.equal(s.costUsd, 0.9);
  const s2 = B.parseStream('{"type":"system","subtype":"init","session_id":"s0"}');
  assert.equal(s2.sessionId, 's0');
  assert.equal(s2.costUsd, null);
  assert.equal(B.parseStream('').init, null);
  const ev = (input) => [{ type: 'assistant', message: { content: [{ type: 'text', text: 'x' }, { type: 'tool_use', name: 'T', input }] } }];
  for (const k of ['file_path', 'path', 'pattern', 'command']) {
    assert.equal(B.touchesOracle(ev({ [k]: k === 'command' ? 'cat /tmp/x/o/a.ts' : '/tmp/x/o/a.ts' }), '/tmp/x/o'), true, k);
    assert.equal(B.touchesOracle(ev({ [k]: '/tmp/x/other/a.ts' }), '/tmp/x/o'), false, k);
  }
  assert.equal(B.touchesOracle(ev({ file_path: '/tmp/x/o' }), '/tmp/x/o'), true);
  assert.equal(B.touchesOracle([{ type: 'user' }, { type: 'assistant', message: {} }], '/x'), false);
});

const PY = process.platform === 'win32' ? path.join('Scripts', 'python.exe') : path.join('bin', 'python');
const kitHome = () => {
  const home = tmp('bench-home-');
  fs.mkdirSync(path.join(home, '.cargo', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cargo', 'bin', process.platform === 'win32' ? 'rtk.exe' : 'rtk'), '');
  return home;
};
const PLUGIN_OK = '  > ecc@skills-dir\n      Version: 1\n      Status: \u221a loaded\n';
const preCtx = (over = {}) => {
  const calls = [];
  const c = ctxFor({
    homeKit: kitHome(),
    homeA: tmp('bench-homea-'),
    userConfigDir: path.join(os.homedir(), '.claude'),
    isExec: () => true,
    install: (project, arm, ctx) => {
      calls.push(['install', arm, ctx.home]);
      fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
      fs.mkdirSync(path.join(ctx.project, '.caronte', '.fsr', 'venv', path.dirname(PY)), { recursive: true });
      fs.writeFileSync(path.join(ctx.project, '.caronte', '.fsr', 'venv', PY), '');
      if (ctx.indexOn !== false) {
        fs.mkdirSync(path.join(ctx.project, '.caronte', '.fsr', 'index', 'claude'), { recursive: true });
        fs.writeFileSync(path.join(ctx.project, '.caronte', '.fsr', 'index', 'claude', 'registry.sqlite3'), '');
      }
      fakeInstall([])(project, arm);
      fs.mkdirSync(path.join(project, '.claude', 'skills', 'ecc'), { recursive: true });
      fs.writeFileSync(path.join(project, '.claude', 'settings.local.json'), JSON.stringify({ enabledPlugins: { 'ecc@skills-dir': ctx.eccOn !== false } }));
    },
    spawn: (cmd, args, opt) => {
      calls.push([cmd, args.join(' ')]);
      if (cmd === 'rtk') return { status: 0, stdout: 'rtk 1' };
      if (cmd === 'claude') return { status: 0, stdout: args[0] === 'plugin' ? PLUGIN_OK : '{"loggedIn":true}' };
      return { status: 1 };
    },
    ...over,
  });
  return { c, calls };
};

test('preflight: nove controlli reali a costo zero', () => {
  const { c, calls } = preCtx();
  const r = B.preflight(P, c);
  assert.deepEqual(Object.keys(r.checks), ['ecc', 'rtk', 'fsr', 'ubTools', 'auth', 'configIsolation', 'kitPathHidden', 'oracleHidden', 'armAVanilla']);
  assert.deepEqual(r.checks, Object.fromEntries(Object.keys(r.checks).map((k) => [k, true])));
  assert.equal(r.ok, true);
  assert.deepEqual(calls.filter((x) => x[0] !== 'install'), [['claude', 'auth status'], ['claude', 'plugin list'], ['rtk', '--version']]);
  assert.equal(calls.filter((x) => x[0] === 'install').length, 1);
  assert.equal(calls.find((x) => x[0] === 'install')[2], c.homeKit);
  assert.ok(!fs.existsSync(c.project) && !fs.existsSync(c.config));
});

test('preflight: ubTools cerca <dir>/<tool>/<tool>', () => {
  const seen = [];
  const { c } = preCtx({ isExec: (f) => { seen.push(f); return true; } });
  assert.equal(B.preflight(P, c).checks.ubTools, true);
  assert.deepEqual(seen, ['crapper', 'dryer', 'mutator'].map((n) => path.join(c.ubToolsDir, n, n)));
});

test('preflight: una voce di PATH sotto ~/.claude non rompe l\'isolamento, un altro valore si', () => {
  const user = path.join(os.homedir(), '.claude', 'bin');
  const withPath = preCtx({ baseEnv: { PATH: [user, '/bin'].join(path.delimiter) } }).c;
  assert.equal(B.preflight(P, withPath).checks.configIsolation, true);
  const other = preCtx({ baseEnv: { PATH: '/bin', KEEP: user } }).c;
  assert.equal(B.preflight(P, other).checks.configIsolation, false);
});

test('preflight: ogni controllo puo fallire da solo', () => {
  const fail = (over, key) => {
    const r = B.preflight(P, preCtx(over).c);
    assert.equal(r.checks[key], false, key);
    assert.equal(r.ok, false, key);
    assert.deepEqual(Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k), [key], key);
  };
  const base = preCtx().c;
  const noEcc = (project, arm, ctx) => { base.install(project, arm, ctx); fs.rmSync(path.join(project, '.claude', 'skills', 'ecc'), { recursive: true }); };
  fail({ install: noEcc }, 'ecc');
  fail({ install: (p, a, ctx) => base.install(p, a, { ...ctx, eccOn: false }) }, 'ecc');
  fail({ homeKit: tmp('bench-nohome-') }, 'rtk');
  fail({ spawn: (cmd, args) => (cmd === 'claude' ? { status: 0, stdout: args[0] === 'plugin' ? PLUGIN_OK : '{"loggedIn":true}' } : { status: 1 }) }, 'rtk');
  fail({ install: (p, a, ctx) => { base.install(p, a, ctx); fs.rmSync(path.join(ctx.project, '.caronte', '.fsr', 'venv'), { recursive: true }); } }, 'fsr');
  fail({ isExec: (f) => !f.endsWith('mutator') }, 'ubTools');
  fail({ spawn: (cmd, args) => (cmd === 'claude' ? { status: 0, stdout: args[0] === 'plugin' ? PLUGIN_OK : '{"loggedIn":false}' } : { status: 0 }) }, 'auth');
  fail({ spawn: (cmd, args) => (cmd === 'claude' ? { status: 0, stdout: args[0] === 'plugin' ? PLUGIN_OK : 'non json' } : { status: 0 }) }, 'auth');
  fail({ install: (p, a, ctx) => base.install(p, a, { ...ctx, indexOn: false }) }, 'fsr');
  fail({ baseEnv: { ...base.baseEnv, KEEP: path.join(os.homedir(), '.claude', 'x') } }, 'configIsolation');
  fail({ project: path.join(REPO, 'dentro') }, 'kitPathHidden');
  const inside = path.join(base.project, '..', 'p2');
  fail({ project: inside, oracleDir: path.join(inside, 'o') }, 'oracleHidden');
});

test('preflight: install fallita non lancia, ecc rtk fsr falsi con errore', () => {
  const r = B.preflight(P, preCtx({ install: () => { throw new Error('boom install'); } }).c);
  assert.deepEqual(Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k), ['ecc', 'rtk', 'fsr']);
  assert.equal(r.error, 'boom install');
  assert.equal(r.ok, false);
});

test('preflight: auth usa l eseguibile risolto, un .cjs si lancia con node', () => {
  const { c, calls } = preCtx({ claude: '/x/stub.cjs' });
  B.preflight(P, c);
  assert.deepEqual(calls.find((x) => x[1].endsWith('auth status')), [process.execPath, '/x/stub.cjs auth status']);
});

test('spesa: budgetAllows, guardSpend, costo di una chiamata e cap', () => {
  assert.equal(B.budgetAllows({ spentUsd: 78, capUsd: 80, perSessionUsd: 3 }), false);
  assert.equal(B.budgetAllows({ spentUsd: 70, capUsd: 80, perSessionUsd: 3 }), true);
  assert.equal(B.budgetAllows({ spentUsd: 0.1, capUsd: 0.3, perSessionUsd: 0.2 }), true);
  const reserve = B.sessionReserve(P);
  assert.equal(reserve, 3.3);
  assert.doesNotThrow(() => B.guardSpend(76.7, 80, reserve));
  assert.throws(() => B.guardSpend(76.71, 80, reserve), B.BudgetStop);
  assert.doesNotThrow(() => B.guardSpend(79.7, 80, B.RESERVE_USD));
  assert.throws(() => B.guardSpend(79.71, 80, B.RESERVE_USD), B.BudgetStop);
  assert.equal(B.REVIEW_CALL_USD, 0.25);
  assert.equal(B.callCost({ total_cost_usd: 1.25 }, 3.3), 1.25);
  assert.equal(B.callCost({ total_cost_usd: 0 }, 3.3), 0);
  for (const bad of [null, {}, { total_cost_usd: -1 }, { total_cost_usd: '1' }, { total_cost_usd: NaN }, { total_cost_usd: Infinity }]) assert.equal(B.callCost(bad, 3.3), 3.3);
  assert.equal(B.capFor('pilot', P.budget.capsUsd, 4), 10);
  assert.equal(B.capFor('full', P.budget.capsUsd, 4), 76);
});

test('stato: creato, riletto, incongruenza con errore, spesa dallo stato, pending recuperata', () => {
  const file = path.join(tmp('bench-state-'), 'sub', 'state.json');
  const exp = { mode: 'full', frozen: { protocolSha256: 'p', tasksDigest: 't' }, budgetSha256: 'b' };
  const st = B.loadState(file, exp);
  assert.deepEqual(st, { version: 1, ...exp, preflight: null, calibration: null, cuts: [], rows: {}, cutRows: [], reviews: [], reviewsUsd: 0, reviewPendingUsd: 0, lostUsd: 0, calibrationCalls: {}, annulled: [], externalUsd: 0 });
  assert.deepEqual(B.readJson(file), st);
  B.putRow(st, file, { id: 'a', status: 'ok', costUsd: 1.5 });
  B.putRow(st, file, B.pendingRow({ id: 'b' }, 3.3));
  st.cutRows.push({ id: 'c', costUsd: 0.5 });
  st.reviews.push({ costUsd: 0.25 });
  st.calibration = { costUsd: 2 };
  assert.equal(B.spendOf(st), 7.55);
  B.saveState(file, st);
  assert.equal(B.readJson(file).reviewsUsd, 0.25);
  assert.deepEqual(B.loadState(file, exp).rows.b, { id: 'b', status: 'pending', costUsd: 3.3 });
  for (const bad of [{ mode: 'pilot' }, { budgetSha256: 'x' }, { frozen: { protocolSha256: 'p', tasksDigest: 'x' } }]) {
    assert.throws(() => B.loadState(file, { ...exp, ...bad }), B.StateError);
  }
  const rec = B.recoverPending(B.readJson(file));
  assert.deepEqual(rec.rows.b, { id: 'b', status: 'failed', reason: 'interrotta', costUsd: 3.3, metrics: null });
  assert.deepEqual(rec.rows.a, { id: 'a', status: 'ok', costUsd: 1.5 });
});

// ---- Blocco 4: sessione, misura, tagli, CLI (tutto finto) ----
const KITN = { agents: new Set(['k-agent']), skills: new Set(['k-skill']) };
const stream = (init, cost, sid = 's1', extra = []) => [
  ...(init ? [{ type: 'system', subtype: 'init', ...init }] : []), ...extra,
  ...(cost === undefined ? [] : [{ type: 'result', session_id: sid, ...(cost === null ? {} : { total_cost_usd: cost }) }]),
].map((e) => JSON.stringify(e)).join('\n');
const INIT_KIT = { agents: ['k-agent', 'ecc:x'], skills: ['k-skill'] };
const INIT_A = { agents: [], skills: [] };
function runCtx(extra = {}) {
  const root = tmp('bench-run-');
  const stateFile = path.join(root, 'state.json');
  const state = B.loadState(stateFile, { mode: 'pilot', frozen: { a: 1 }, budgetSha256: 'x' });
  return { P, state, stateFile, capUsd: 10, cuts: [], claude: 'claude', kit: KITN, repo: REPO, ubToolsDir: path.join(root, 'ub'),
    homeKit: path.join(root, 'hk'), homeA: path.join(root, 'ha'), baseEnv: { PATH: '' }, ...extra };
}
function runDeps(outs, extra = {}) {
  const seen = { spawns: [], onSpawn: null };
  const queue = [...outs];
  const deps = {
    seen, install: fakeInstall([]),
    spawn: (file, args, o) => {
      seen.spawns.push({ file, args, cwd: o.cwd });
      if (seen.onSpawn) seen.onSpawn(o);
      return { status: 0, stdout: queue.shift() };
    },
    oracle: () => 1, measure: () => ({ regressions: 0 }), clock: () => 1000, ...extra,
  };
  return deps;
}
const tmpLeft = () => fs.readdirSync(os.tmpdir()).filter((n) => /^bk-[pco]-/.test(n)).length;

test('runOne: riga ok, pending su disco prima dello spawn, directory rimosse', () => {
  const ctx = runCtx();
  const deps = runDeps([stream(INIT_KIT, 1.5)]);
  const before = tmpLeft();
  deps.seen.onSpawn = () => {
    const disk = B.readJson(ctx.stateFile).rows['B-T2-r1'];
    assert.equal(disk.status, 'pending');
    assert.equal(disk.costUsd, 3.3);
  };
  const row = B.runOne(B.planSessions(P, { pilot: true })[3], ctx, deps);
  assert.equal(row.status, 'ok');
  assert.equal(row.costUsd, 1.5);
  assert.equal(row.resumes, 0);
  assert.equal(row.initOk, true);
  assert.deepEqual(row.metrics, { oracle_first: 1, oracle_resume: 1, regressions: 0 });
  assert.equal(row.timeS, 0);
  assert.equal(typeof row.diff, 'string');
  assert.equal(B.readJson(ctx.stateFile).rows['B-T2-r1'].status, 'ok');
  assert.equal(deps.seen.spawns.length, 1);
  assert.equal(tmpLeft(), before);
});

test('runOne: failed senza result, costo ignoto = riserva 3.30', () => {
  const ctx = runCtx();
  const row = B.runOne(B.planSessions(P, { pilot: true })[2], ctx, runDeps([stream(INIT_A)]));
  assert.equal(row.status, 'failed');
  assert.equal(row.reason, 'senza-result');
  assert.equal(row.costUsd, 3.3);
  const unknown = B.runOne(B.planSessions(P, { pilot: true })[6], ctx, runDeps([stream(INIT_A, null)]));
  assert.equal(unknown.status, 'ok');
  assert.equal(unknown.costUsd, 3.3);
});

test('runOne: scartata per init mancante e per oracolo toccato, anche nella ripresa', () => {
  const plan = B.planSessions(P, { pilot: true });
  let ctx = runCtx();
  let row = B.runOne(plan[3], ctx, runDeps([stream({}, 1)]));
  assert.equal(row.status, 'discarded');
  assert.equal(row.reason, 'init-campi-assenti');
  assert.equal(row.metrics, null);
  ctx = runCtx();
  const touch = [{ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: path.join(ctx.oracleDir || 'zz', 'x') } }] } }];
  const deps = runDeps([]);
  deps.spawn = (f, a, o) => ({ status: 0, stdout: stream(INIT_A, 1, 's', touch.map((e) => ({ ...e, message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: path.join(o.env.CLAUDE_CONFIG_DIR, '..') } }] } }))) });
  row = B.runOne(plan[2], runCtx(), runDeps([stream(INIT_A, 1)], { oracle: () => 1 }));
  assert.equal(row.status, 'ok');
});

test('runOne: ripresa quando oracle_first e 0, poi negata dal budget', () => {
  const plan = B.planSessions(P, { pilot: true });
  let n = 0;
  const ctx = runCtx();
  const deps = runDeps([stream(INIT_A, 1, 'sid'), stream(INIT_A, 0.5, 'sid')], { oracle: () => (n++ === 0 ? 0 : 1) });
  const row = B.runOne(plan[2], ctx, deps);
  assert.equal(row.resumes, 1);
  assert.equal(row.costUsd, 1.5);
  assert.deepEqual([row.metrics.oracle_first, row.metrics.oracle_resume], [0, 1]);
  assert.ok(deps.seen.spawns[1].args.includes('--resume'));
  // budget: 76.70 parte, 76.71 no
  const ok = runCtx({ capUsd: 3.3 });
  assert.equal(B.runOne(plan[2], ok, runDeps([stream(INIT_A, 0)])).status, 'ok');
  const no = runCtx({ capUsd: 3.29 });
  const d2 = runDeps([stream(INIT_A, 0)]);
  assert.throws(() => B.runOne(plan[2], no, d2), B.BudgetStop);
  assert.equal(d2.seen.spawns.length, 0);
  assert.deepEqual(no.state.rows, {});
  // ripresa negata: 1 + 3.30 > cap 4
  const tight = runCtx({ capUsd: 4 });
  const d3 = runDeps([stream(INIT_A, 1, 'sid')], { oracle: () => 0 });
  const denied = B.runOne(plan[2], tight, d3);
  assert.equal(denied.status, 'ok');
  assert.equal(denied.reason, 'resume-negato-budget');
  assert.equal(denied.resumes, 0);
  assert.equal(d3.seen.spawns.length, 1);
  // ripresa senza result
  const d4 = runDeps([stream(INIT_A, 1, 'sid'), stream(INIT_A)], { oracle: () => 0 });
  const bad = B.runOne(plan[2], runCtx(), d4);
  assert.equal(bad.status, 'failed');
  assert.equal(bad.costUsd, 4.3);
  // resume=0: nessuna ripresa
  const d5 = runDeps([stream(INIT_A, 1, 'sid')], { oracle: () => 0 });
  assert.equal(B.runOne(plan[2], runCtx({ cuts: ['resume=0'] }), d5).resumes, 0);
  assert.equal(d5.seen.spawns.length, 1);
});

test('runOne: errore di setup toglie la riga pending e lascia le directory pulite', () => {
  const ctx = runCtx();
  const before = tmpLeft();
  const deps = runDeps([], { install: () => { throw new Error('boom'); } });
  assert.throws(() => B.runOne(B.planSessions(P, { pilot: true })[3], ctx, deps), B.SetupError);
  assert.deepEqual(B.readJson(ctx.stateFile).rows, {});
  assert.equal(deps.seen.spawns.length, 0);
  assert.equal(tmpLeft(), before);
});

test('funzioni pure di misura', () => {
  assert.equal(B.failCount({ status: 1, out: '# fail 3\n' }), 3);
  assert.equal(B.failCount({ status: 0, out: '# fail 0\n' }), 0);
  assert.equal(B.failCount({ status: 1, out: '# fail 0\n' }), 1);
  assert.equal(B.failCount({ status: 1, out: 'x' }), 1);
  assert.equal(B.failCount({ status: 0, out: '' }), 1);
  assert.deepEqual(B.parseCrapEdn('{:name "f", :namespace "a.ts", :complexity 2, :coverage 1.0, :crap 2.5}\n{:name "g", :namespace "b.ts", :crap nil}'),
    [{ name: 'f', namespace: 'a.ts', crap: 2.5 }, { name: 'g', namespace: 'b.ts', crap: null }]);
  assert.equal(B.countSurvived('SURVIVED a\nKILLED b\n  SURVIVED c\nSURVIVED d'), 2);
  assert.deepEqual(B.changedPaths({ a: '1', b: '2' }, { a: '1', b: '3', c: '4' }), ['b', 'c']);
  const d = tmp('bench-snap-');
  fs.mkdirSync(path.join(d, 'src'));
  fs.mkdirSync(path.join(d, 'node_modules', 'x'), { recursive: true });
  fs.mkdirSync(path.join(d, 'src', 'node_modules'));
  fs.mkdirSync(path.join(d, '.claude'));
  fs.mkdirSync(path.join(d, 'sub', '.claude'), { recursive: true });
  for (const f of ['src/a.ts', 'src/node_modules/z', 'node_modules/x/i', '.claude/s', 'sub/.claude/k', 'CLAUDE.md', 'tools']) fs.writeFileSync(path.join(d, f), 'v');
  assert.deepEqual(Object.keys(B.snapshot(d)).sort(), ['src/a.ts', 'sub/.claude/k']);
});

test('defaultUb: strumenti finti, mutator 0 e 3 accettati, lcov non vuoto basta', () => {
  const dir = tmp('bench-ub-');
  const ctx = { ubToolsDir: '/ub' };
  const mk = (mutStatus, covStatus) => (cmd, args, o) => {
    if (args.includes('--experimental-test-coverage')) {
      fs.writeFileSync(path.join(o.cwd, 'coverage', 'lcov.info'), 'SF:x\n');
      return { status: covStatus, stdout: '' };
    }
    if (cmd.endsWith('crapper')) {
      fs.mkdirSync(path.join(o.cwd, '.metrics'), { recursive: true });
      fs.writeFileSync(path.join(o.cwd, '.metrics', 'crap.edn'), '{:name "f", :namespace "a.ts", :crap 4.0}');
      return { status: 0, stdout: '' };
    }
    if (cmd.endsWith('dryer')) return { status: 0, stdout: 'D' };
    seenMut.push(args);
    return { status: mutStatus, stdout: 'SURVIVED q\n' };
  };
  const seenMut = [];
  for (const [st, want] of [[0, 1], [3, 1], [2, null]]) {
    const r = B.defaultUb(dir, ['a.ts'], { ctx, covTests: ['o.test.ts'], tests: ['t.test.ts'] }, mk(st, 1));
    assert.deepEqual(r.entries, [{ name: 'f', namespace: 'a.ts', crap: 4 }]);
    assert.equal(r.dryer, 'D');
    assert.equal(r.survived, want);
  }
  assert.ok(seenMut[0].join(' ').includes('--test t.test.ts'));
  const none = B.defaultUb(dir, ['a.ts'], { ctx, covTests: [], tests: [] }, mk(0, 0));
  assert.equal(seenMut.length, 3);
  assert.equal(none.survived, null);
  const empty = B.defaultUb(tmp('bench-ub-'), ['a.ts'], { ctx, covTests: [], tests: [] }, (c, a, o) => ({ status: 0, stdout: '' }));
  assert.equal(empty.entries, null);
});

test('measureSession: ub solo sui file esistenti, mutator solo dopo e senza oracolo', () => {
  const proj = tmp('bench-ms-');
  const d = B.taskData('T2');
  B.putFiles(proj, { ...d.start, ...d.regressions, 'package.json': '{"type":"module"}\n', 'src/extra.ts': 'export const x = 1;\n', 'test/mine.test.ts': 'x' });
  const calls = [];
  const ub = (dir, files, input) => {
    calls.push({ files, tests: input.tests, hasOracle: fs.existsSync(path.join(dir, 'test', 'hidden.oracle.test.ts')), cov: input.covTests });
    return { entries: null, dryer: null, survived: files.length };
  };
  const exec = () => ({ status: 1, stdout: '# fail 2\n' });
  const m = B.measureSession(proj, 'T2', { ubToolsDir: 'u' }, { exec, ub });
  assert.equal(m.regressions, 2);
  assert.equal(m.mutants_killed, 0);
  assert.equal(m.survived_mutants, 1);
  assert.equal(m.out_of_scope, 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].files, ['src/extra.ts']);
  assert.deepEqual(calls[0].tests, ['test/mine.test.ts', 'test/regressions.test.ts']);
  assert.ok(calls.every((c) => c.hasOracle && c.cov.includes('test/hidden.oracle.test.ts')));
});

test('misura reale su T6: riferimento verde e stato iniziale rosso', () => {
  const d = B.taskData('T6');
  const proj = tmp('bench-t6-');
  B.putFiles(proj, { ...d.start, ...d.regressions, ...d.reference, 'package.json': '{"type":"module"}\n' });
  assert.equal(B.oracleScore(proj, 'T6', {}), 1);
  const raw = tmp('bench-t6s-');
  B.putFiles(raw, { ...d.start, ...d.regressions, 'package.json': '{"type":"module"}\n' });
  assert.equal(B.oracleScore(raw, 'T6', {}), 0);
  const m = B.measureSession(proj, 'T6', { ubToolsDir: 'u' }, { ub: () => ({ entries: null, dryer: null, survived: null }) });
  assert.equal(m.regressions, 0);
  assert.equal(m.out_of_scope, 0);
});

const AVG2 = { full: 2, first: 2 };
test('tagli: ordine, proiezione e trattamento dello stato', () => {
  const all = P.budget.cuts;
  assert.deepEqual(B.nextCuts(all, [], () => 1, 5), []);
  assert.deepEqual(B.nextCuts(all, [], (c) => 10 - c.length * 5, 3), ['resume=0', 'rep-singola-T2-T6']);
  assert.deepEqual(B.nextCuts(all, ['resume=0'], () => 99, 1), all);
  const st = { ...B.emptyState('full', {}, 'x'), cuts: ['resume=0', 'rep-singola-T2-T6'] };
  const mkRow = (id, task, rep, resumes) => ({ id, task, rep, resumes, status: 'ok', costUsd: 2, metrics: { oracle_first: 0, oracle_resume: 1 } });
  st.rows = { a: mkRow('a', 'T2', 2, 1), b: mkRow('b', 'T2', 1, 1), c: mkRow('c', 'T5', 2, 0), d: { id: 'd', task: 'T5', rep: 1, resumes: 0, status: 'failed', costUsd: 3, metrics: null } };
  const out = B.applyCutsToState(st);
  assert.deepEqual(out.cutRows.map((r) => r.id), ['a']);
  assert.deepEqual(Object.keys(out.rows), ['b', 'c', 'd']);
  assert.equal(out.rows.b.resumes, 0);
  assert.equal(out.rows.b.resumeDropped, true);
  assert.equal(out.rows.b.metrics.oracle_resume, 0);
  assert.equal(out.rows.b.costUsd, 2);
  assert.equal(out.rows.c.resumeDropped, undefined);
  assert.equal(B.spendOf(out), B.spendOf(st));
  assert.deepEqual(B.applyCutsToState(out), out);
  const empty = B.emptyState('full', {}, 'x');
  const full = B.planSessions(P, {}).length;
  assert.equal(B.projectionOf(P, empty, [], AVG2), full * 2 + 0.3 * (full - 1));
  assert.equal(B.projectionOf(P, { ...empty, reviews: [{ costUsd: 1 }] }, ['review-rep-singola', 'rep-singola-T2-T6'], AVG2) > 0, true);
});

function cliEnv() {
  const root = tmp('bench-cli-');
  const protocol = path.join(root, 'protocol.json');
  fs.copyFileSync(path.join(REPO, '.icm', 'bench-kit', '01_protocollo', 'output', 'bench-kit-001', 'protocol.json'), protocol);
  const budget = path.join(root, 'budget.json');
  const mkBudget = (extra = {}) => B.writeJson(budget, { approved: true, capsUsd: { pilot: 10, total: 80 }, protocolSha256: B.fileSha(protocol), ...extra });
  mkBudget();
  const stateDir = path.join(root, 'st');
  const pre = [];
  const deps = {
    env: { CARONTE_BENCH_LIVE: '1' }, kit: KITN,
    preflight: () => { pre.push(1); return { ok: true }; },
    calibrate: () => ({ costUsd: 0, passed: true }),
    runOne: (plan, ctx) => {
      const row = { ...plan, status: 'ok', costUsd: 1, violations: [] };
      B.putRow(ctx.state, ctx.stateFile, row);
      return row;
    },
  };
  const args = ['run', '--pilot', '--protocol', protocol, '--budget', budget, '--state', stateDir];
  return { root, protocol, budget, stateDir, mkBudget, deps, args, pre, stateFile: path.join(stateDir, 'state.json') };
}

test('CLI: nessuna scrittura senza LIVE o budget valido', () => {
  const e = cliEnv();
  assert.equal(B.main(e.args, { ...e.deps, env: {} }), 2);
  assert.equal(B.main(['stop'], e.deps), 2);
  assert.equal(fs.existsSync(e.stateDir), false);
  e.mkBudget({ approved: false });
  assert.equal(B.main(e.args, e.deps), 2);
  e.mkBudget({ capsUsd: { pilot: 11, total: 80 } });
  assert.equal(B.main(e.args, e.deps), 2);
  e.mkBudget({ capsUsd: { pilot: 5, total: 90 } });
  assert.equal(B.main(e.args, e.deps), 2);
  e.mkBudget({ protocolSha256: 'x' });
  assert.equal(B.main(e.args, e.deps), 2);
  assert.equal(B.main(e.args.map((a) => (a === e.budget ? path.join(e.root, 'no.json') : a)), e.deps), 2);
  assert.equal(fs.existsSync(e.stateDir), false);
});

const writeCap = (e, over = {}) => {
  const file = path.join(e.root, 'cap.json');
  B.writeJson(file, { recordedBy: 'coordinatore', approved: true, question: 'q', answerText: 'Alza il pilota a 11 USD', approvedAt: '2026-12-24T14:35:57.118Z', pilotUsd: 11, budgetSha256: B.fileSha(e.budget), ...over });
  return file;
};

test('CLI: --pilot-cap alza solo il tetto del pilota, ogni condizione da sola lo rifiuta', () => {
  const e = cliEnv();
  const caps = [];
  const deps = { ...e.deps, runOne: (plan, ctx) => { caps.push([ctx.capUsd, ctx.caps.pilot, ctx.caps.total]); return e.deps.runOne(plan, ctx); }, finish: (c, st, out) => B.writeJson(out, B.buildPilot(c)) };
  const out = path.join(e.root, 'pilot.json');
  assert.equal(B.main([...e.args, '--pilot-cap', writeCap(e), '--out', out, '--max-sessions', '1'], deps), 5);
  assert.deepEqual(caps, [[11, 10, 80]]);
  const bad = [{ approved: false }, { approved: 'true' }, { answerText: '' }, { answerText: '  ' }, { answerText: 5 }, { approvedAt: 'no' }, { approvedAt: 5 }, { budgetSha256: 'x' },
    { pilotUsd: 10 }, { pilotUsd: 9 }, { pilotUsd: 80.5 }, { pilotUsd: '11' }, { pilotUsd: Infinity }, { pilotUsd: null }];
  bad.forEach((over, i) => {
    const e2 = cliEnv();
    assert.equal(B.main([...e2.args, '--pilot-cap', writeCap(e2, over)], e2.deps), 2, `caso ${i}`);
    assert.equal(fs.existsSync(e2.stateDir), false, `caso ${i}`);
  });
  const e3 = cliEnv();
  assert.equal(B.main([...e3.args, '--pilot-cap', path.join(e3.root, 'manca.json')], e3.deps), 2);
  fs.writeFileSync(path.join(e3.root, 'rotto.json'), '{');
  assert.equal(B.main([...e3.args, '--pilot-cap', path.join(e3.root, 'rotto.json')], e3.deps), 2);
  assert.equal(B.main([...e3.args.filter((a) => a !== '--pilot'), '--pilot-cap', writeCap(e3)], e3.deps), 2);
  assert.equal(fs.existsSync(e3.stateDir), false);
  const ok = cliEnv();
  assert.equal(B.main([...ok.args, '--pilot-cap', writeCap(ok, { pilotUsd: 80 })], ok.deps), 0);
});

test('buildPilot: capAmendment solo con l opzione usata', () => {
  const e = cliEnv();
  const run = (extra) => {
    const out = path.join(e.root, `p${Object.keys(extra).length}.json`);
    const st = path.join(e.root, `s${Object.keys(extra).length}`);
    const deps = { ...e.deps, finish: (c, s, o) => B.writeJson(o, B.buildPilot(c)) };
    const args = e.args.map((a) => (a === e.stateDir ? st : a));
    assert.equal(B.main([...args, '--out', out, ...(extra.cap ? ['--pilot-cap', extra.cap] : [])], deps), 0);
    return B.readJson(out);
  };
  assert.equal('capAmendment' in run({}), false);
  assert.deepEqual(run({ cap: writeCap(e) }).capAmendment, { pilotUsd: 11, approvedAt: '2026-12-24T14:35:57.118Z', answerText: 'Alza il pilota a 11 USD' });
});

test('CLI: pilota completo, max-sessions, calibrazione, uscita e stato incongruente', () => {
  const e = cliEnv();
  const hooks = [];
  const deps = { ...e.deps, calibrate: () => { hooks.push('cal'); return { costUsd: 0.5, passed: true }; }, reviewAll: () => hooks.push('rev'), finish: (c, st, out) => hooks.push(`fin:${out}`) };
  assert.equal(B.main([...e.args, '--max-sessions', '2'], deps), 5);
  assert.equal(Object.keys(B.readJson(e.stateFile).rows).length, 2);
  assert.deepEqual(hooks, ['cal']);
  assert.equal(B.main([...e.args, '--out', 'o.json'], deps), 0);
  assert.equal(Object.keys(B.readJson(e.stateFile).rows).length, 7);
  assert.deepEqual(hooks, ['cal', 'rev', 'fin:o.json']);
  assert.equal(e.pre.length, 1);
  e.mkBudget({ note: 'altro' });
  assert.equal(B.main(e.args, e.deps), 2);
});

test('CLI: pending recuperata senza rilancio, stop su ripresa negata e su init-campi-assenti', () => {
  const e = cliEnv();
  const ran = [];
  const deps = { ...e.deps, runOne: (plan, ctx) => { ran.push(plan.id); return e.deps.runOne(plan, ctx); } };
  assert.equal(B.main([...e.args, '--max-sessions', '0'], deps), 5);
  const st = B.readJson(e.stateFile);
  st.rows['warmup-1'] = { id: 'warmup-1', status: 'pending', costUsd: 3.3 };
  B.saveState(e.stateFile, st);
  assert.equal(B.main([...e.args, '--max-sessions', '1'], deps), 5);
  assert.equal(B.readJson(e.stateFile).rows['warmup-1'].reason, 'interrotta');
  assert.equal(ran.includes('warmup-1'), false);
  assert.equal(e.pre.length, 1);
  const denied = { ...e.deps, runOne: (plan, ctx) => ({ ...e.deps.runOne(plan, ctx), reason: 'resume-negato-budget' }) };
  assert.equal(B.main(e.args, denied), 6);
  const bad = cliEnv();
  const badDeps = { ...bad.deps, runOne: (plan, ctx) => ({ ...bad.deps.runOne(plan, ctx), violations: plan.arm === 'A' ? [] : ['init-campi-assenti'] }) };
  assert.equal(B.main(bad.args, badDeps), 3);
  const thrower = cliEnv();
  assert.equal(B.main(thrower.args, { ...thrower.deps, runOne: () => { throw new B.BudgetStop('x'); } }), 6);
  assert.equal(B.main(thrower.args, { ...thrower.deps, runOne: () => { throw new B.SetupError('x'); } }), 3);
  assert.throws(() => B.main(thrower.args, { ...thrower.deps, runOne: () => { throw new Error('altro'); } }), /altro/);
});

test('CLI: preflight fallito, claude assente, misura completa con pilot-in e tagli', () => {
  const e = cliEnv();
  assert.equal(B.main(e.args, { ...e.deps, preflight: () => ({ ok: false }) }), 3);
  assert.equal(B.main(e.args, { ...e.deps, env: { CARONTE_BENCH_LIVE: '1', CARONTE_BENCH_CLAUDE: path.join(e.root, 'nope.cjs') } }), 3);
  const full = cliEnv();
  const fargs = full.args.filter((a) => a !== '--pilot');
  assert.equal(B.main(fargs, full.deps), 4);
  const pin = path.join(full.root, 'pilot.json');
  B.writeJson(pin, { decision: 'sospendi', totalCostUsd: 5 });
  assert.equal(B.main([...fargs, '--pilot-in', pin], full.deps), 4);
  B.writeJson(pin, { decision: 'procedi', totalCostUsd: 79 });
  const seen = [];
  const deps = { ...full.deps, runOne: (plan, ctx) => { seen.push(ctx.capUsd); return full.deps.runOne(plan, ctx); } };
  assert.equal(B.main([...fargs, '--pilot-in', pin], deps), 6);
  assert.deepEqual(seen, []);
  B.writeJson(pin, { decision: 'procedi', totalCostUsd: 1, sessions: [{ costUsd: 0.1 }] });
  const fresh = cliEnv();
  assert.equal(B.main([...fresh.args.filter((a) => a !== '--pilot'), '--pilot-in', pin, '--max-sessions', '1'], deps), 5);
  assert.equal(seen[0], 79);
  assert.equal(B.readJson(fresh.stateFile).mode, 'full');
});

test('projectionOf: con resume=0 le righe chiuse valgono il primo costo; media del pilota dalle sessioni', () => {
  const st = B.emptyState('full', {}, 'x');
  st.rows = { a: { id: 'a', task: 'T5', rep: 1, status: 'ok', costFirstUsd: 1, costUsd: 3 }, b: { id: 'b', task: 'T5', rep: 1, status: 'ok', costUsd: 5 } };
  const left = B.planSessions(P, {}).length;
  const p0 = B.projectionOf(P, st, [], { full: 0, first: 0 });
  const p1 = B.projectionOf(P, st, ['resume=0'], { full: 0, first: 0 });
  assert.ok(Math.abs((p0 - p1) - left * 1) < 1e-9);
  const avg = B.pilotAverage({ sessions: [{ costUsd: 2, costFirstUsd: 1 }, { costUsd: 4 }, { costUsd: 'x' }] }, P);
  assert.deepEqual(avg, { full: 3, first: 2.5 });
  assert.deepEqual(B.pilotAverage(null, P), { full: 3.3, first: 3.3 });
});

function errDeps(e) {
  const lines = [];
  return { lines, deps: { ...e.deps, err: (l) => lines.push(l) } };
}

test('CLI: ogni uscita non zero scrive una riga in italiano con il motivo', () => {
  const e = cliEnv();
  let x = errDeps(e);
  assert.equal(B.main(e.args, { ...x.deps, env: {} }), 2);
  assert.match(x.lines[0], /CARONTE_BENCH_LIVE=1 mancante/);
  x = errDeps(e);
  assert.equal(B.main(['stop'], x.deps), 2);
  assert.match(x.lines[0], /Comando ignoto/);
  e.mkBudget({ approved: false });
  x = errDeps(e);
  assert.equal(B.main(e.args, x.deps), 2);
  assert.match(x.lines[0], /Budget non valido/);
  e.mkBudget();
  x = errDeps(e);
  assert.equal(B.main(e.args, { ...x.deps, preflight: () => ({ ok: false, checks: { rtk: false, ecc: true, fsr: false } }) }), 3);
  assert.match(x.lines[0], /Preflight fallito: rtk, fsr/);
  x = errDeps(e);
  assert.equal(B.main([...e.args, '--max-sessions', '1'], { ...x.deps, preflight: () => ({ ok: true }) }), 5);
  assert.match(x.lines[0], /Lotto parziale, non è un errore: 1 righe fatte, 6 mancanti/);
  x = errDeps(e);
  assert.equal(B.main(e.args, { ...x.deps, runOne: () => { throw new B.BudgetStop('budget: speso 9, residuo 1, tetto 10, riserva 3.3'); } }), 6);
  assert.match(x.lines[0], /residuo 1, tetto 10/);
  const f = cliEnv();
  x = errDeps(f);
  const fargs = f.args.filter((a) => a !== '--pilot');
  assert.equal(B.main(fargs, x.deps), 4);
  assert.match(x.lines[0], /--pilot-in/);
  const g = cliEnv();
  x = errDeps(g);
  assert.equal(B.main(g.args, { ...x.deps, runOne: (p, c) => ({ ...g.deps.runOne(p, c), reason: 'resume-negato-budget' }) }), 6);
  assert.match(x.lines[0], /ripresa negata/);
  x = errDeps(g);
  assert.equal(B.main(g.args, { ...x.deps, env: { CARONTE_BENCH_LIVE: '1', CARONTE_BENCH_CLAUDE: path.join(g.root, 'no.cjs') } }), 3);
  assert.match(x.lines[0], /claude non trovato/);
});

test('CLI: le home di lavoro esistono prima dell uso', () => {
  const e = cliEnv();
  const seen = [];
  B.main(e.args, { ...e.deps, runOne: (p, c) => { seen.push(fs.existsSync(c.homeKit) && fs.existsSync(c.homeA)); throw new B.BudgetStop('x'); }, err: () => {} });
  assert.deepEqual(seen, [true]);
});

test('CLI: home fuori dal repo e percorsi assoluti anche con --state relativo', () => {
  const e = cliEnv();
  const rel = path.relative(process.cwd(), e.stateDir);
  const seen = [];
  const args = e.args.map((a) => (a === e.stateDir ? rel : a));
  B.main(args, { ...e.deps, runOne: (p, c) => { seen.push(c); throw new B.BudgetStop('x'); }, err: () => {} });
  const c = seen[0];
  assert.equal(c.stateFile, e.stateFile);
  assert.equal(c.homeKit, path.join(B.homeRootFor(e.stateDir), 'k'));
  assert.equal(c.homeA, path.join(B.homeRootFor(e.stateDir), 'a'));
  // Conta solo la parte scelta dal banco: la TMPDIR di chi lancia i test puo contenere «caronte».
  const relHome = path.relative(PRIVATE_TMP, c.homeKit);
  assert.ok(path.isAbsolute(c.homeKit) && !c.homeKit.startsWith(REPO));
  assert.ok(relHome !== '' && !relHome.startsWith('..') && !path.isAbsolute(relHome), relHome);
  assert.ok(!/caronte/i.test(relHome), relHome);
  assert.ok(fs.existsSync(c.homeKit) && fs.existsSync(c.homeA));
  assert.equal(B.homeRootFor(e.stateDir), B.homeRootFor(e.stateDir));
});

test('CLI: preflight fallito riporta anche l errore', () => {
  const e = cliEnv();
  const lines = [];
  const code = B.main(e.args, { ...e.deps, preflight: () => ({ ok: false, error: 'boom' }), err: (l) => lines.push(l) });
  assert.equal(code, 3);
  assert.match(lines.join('\n'), /\(boom\)/);
});

test('end-to-end: bench.cjs con spawn predefinito verso lo stub di claude', () => {
  const e = cliEnv();
  const log = path.join(e.root, 'calls.log');
  const stub = path.join(e.root, 'claude-stub.cjs');
  fs.writeFileSync(stub, `const fs = require('fs');
fs.appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' ') + '\\n');
if (process.argv[2] === 'auth') { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
const kit = fs.existsSync(require('path').join(process.cwd(), 'CLAUDE.md'));
console.log(JSON.stringify({ type: 'system', subtype: 'init', agents: kit ? ['k-agent', 'ecc:x'] : [], skills: kit ? ['k-skill'] : [] }));
console.log(JSON.stringify({ type: 'result', session_id: 'sid', total_cost_usd: 0.1 }));
`);
  const deps = {
    ...e.deps, runOne: undefined, install: fakeInstall([]), oracle: () => 1, measure: () => ({ regressions: 0 }), err: () => {},
    env: { CARONTE_BENCH_LIVE: '1', CARONTE_BENCH_CLAUDE: stub },
  };
  const sessions = () => fs.readFileSync(log, 'utf8').split('\n').filter((l) => l && !l.startsWith('auth')).length;
  assert.equal(B.main([...e.args, '--max-sessions', '1'], deps), 5);
  const st = B.readJson(e.stateFile);
  assert.deepEqual(Object.keys(st.rows), ['warmup-1']);
  assert.equal(st.rows['warmup-1'].status, 'ok', JSON.stringify(st.rows['warmup-1']));
  assert.equal(st.rows['warmup-1'].costUsd, 0.1);
  assert.equal(sessions(), 1);
});

// ---- Blocco 5A+5B: revisore e calibrazione ----
const reviewCtx = (spawn, over = {}) => {
  const root = tmp('bench-rev-');
  const stateFile = path.join(root, 'state.json');
  const state = B.emptyState('pilot', {}, 'x');
  B.saveState(stateFile, state);
  return { P, state, stateFile, capUsd: 10, claude: 'claude-fake', repo: B.REPO, config: root, homeA: root, ubToolsDir: root, baseEnv: { PATH: '/bin' }, spawn, ...over };
};

test('callReviewer: argomenti, costo reale, riserva su disco prima dello spawn', () => {
  let seen = null;
  let onDisk = null;
  const ctx = reviewCtx((file, args, opts) => {
    seen = { file, args, opts };
    onDisk = B.readJson(ctx.stateFile).reviewPendingUsd;
    return { stdout: JSON.stringify({ result: 'ok-text', total_cost_usd: 0.12 }) };
  });
  const out = B.callReviewer('PROMPT', 'sonnet', ctx, ctx);
  assert.deepEqual(out, { text: 'ok-text', costUsd: 0.12 });
  assert.equal(onDisk, 0.3);
  assert.equal(ctx.state.reviewPendingUsd, 0.12);
  assert.equal(B.readJson(ctx.stateFile).reviewPendingUsd, 0.12);
  assert.equal(seen.file, 'claude-fake');
  assert.deepEqual(seen.args, ['-p', 'PROMPT', '--output-format', 'json', '--model', 'sonnet', '--max-budget-usd', '0.25', '--strict-mcp-config', '--tools', '', '--system-prompt', 'Sei un revisore di codice. Rispondi solo con il JSON richiesto.']);
  assert.equal(fs.existsSync(seen.opts.cwd), false);
  assert.equal(seen.opts.env.CLAUDE_CONFIG_DIR.startsWith(seen.opts.cwd), true);
  const bad = reviewCtx(() => ({ stdout: 'non json' }));
  assert.deepEqual(B.callReviewer('p', 'opus', bad, bad), { text: '', costUsd: 0.3 });
  const noRes = reviewCtx(() => ({ stdout: '{"total_cost_usd":0.05}' }));
  assert.deepEqual(B.callReviewer('p', 'opus', noRes, noRes), { text: '', costUsd: 0.05 });
  const none = reviewCtx(() => undefined);
  assert.deepEqual(B.callReviewer('p', 'opus', none, none), { text: '', costUsd: 0.3 });
});

test('callReviewer: guardSpend con riserva 0,30 blocca senza spawn', () => {
  let calls = 0;
  const ctx = reviewCtx(() => { calls += 1; return { stdout: '{}' }; }, { capUsd: 0.5 });
  ctx.state.lostUsd = 0.25;
  assert.throws(() => B.callReviewer('p', 'sonnet', ctx, ctx), B.BudgetStop);
  assert.equal(calls, 0);
  assert.equal(ctx.state.reviewPendingUsd, 0);
});

test('stato: riserva pendente diventa perdita alla ripartenza e conta nella spesa', () => {
  const st = { ...B.emptyState('pilot', {}, 'x'), reviewPendingUsd: 0.3, lostUsd: 0.1, calibrationCalls: { a: { costUsd: 0.2 } } };
  const r6 = (x) => Number(x.toFixed(6));
  assert.equal(r6(B.spendOf(st)), 0.6);
  const rec = B.recoverReview(st);
  assert.equal(rec.reviewPendingUsd, 0);
  assert.equal(rec.lostUsd, 0.4);
  assert.equal(r6(B.spendOf(rec)), 0.6);
  assert.equal(r6(B.spendOf({ ...rec, calibration: { costUsd: 0.5 } })), 0.9);
  assert.equal(B.calibrationUsd({ calibration: null, calibrationCalls: { a: { costUsd: 1 }, b: { costUsd: 2 } } }), 3);
});

const calCases = () => JSON.parse(fs.readFileSync(path.join(REPO, 'tools', 'caronte-bench', 'calibration.json'), 'utf8'));
// Revisore finto: giudica in base al marcatore "better" del caso, altrimenti punteggio fisso.
function fakeReviewerSpawn(model, log) {
  return (file, args) => {
    const m = args[args.indexOf('--model') + 1];
    log.push(m);
    const good = m === model;
    const scores = { 'casi-limite': 1, leggibilita: 1, 'no-duplicazione': 1, test: 1, 'diff-minimo': 1 };
    return { stdout: JSON.stringify({ result: JSON.stringify({ scores: good ? scores : { ...scores, test: 9 }, notes: 'n' }), total_cost_usd: 0.01 }) };
  };
}

test('defaultCalibrate: non superata con sonnet, escalation, costo di tutte le chiamate', () => {
  const log = [];
  const ctx = reviewCtx(fakeReviewerSpawn('none', log));
  const res = B.defaultCalibrate(ctx, ctx.state);
  assert.equal(res.passed, false);
  assert.equal(res.model, 'opus');
  assert.equal(log.filter((m) => m === 'sonnet').length, 32);
  assert.equal(log.filter((m) => m === 'opus').length, 32);
  assert.equal(res.costUsd, 0.64);
  assert.equal(Object.keys(ctx.state.calibrationCalls).length, 64);
  assert.equal(calCases().pairs.length, 8);
});

test('defaultCalibrate: riprende dalle chiamate già pagate senza ripagarle', () => {
  const log = [];
  const ctx = reviewCtx(fakeReviewerSpawn('none', log));
  B.defaultCalibrate(ctx, ctx.state);
  const again = B.defaultCalibrate(ctx, ctx.state);
  assert.equal(log.length, 64);
  assert.equal(again.costUsd, 0.64);
});

test('CLI: calibrazione non superata dà codice 4 senza sessioni, e non si rifà', () => {
  const e = cliEnv();
  const errs = [];
  let ran = 0;
  const deps = { ...e.deps, calibrate: () => ({ costUsd: 0.4, passed: false, correct: 3, agreement: 0.5 }), runOne: () => { ran += 1; }, err: (l) => errs.push(l) };
  assert.equal(B.main(e.args, deps), 4);
  assert.equal(ran, 0);
  assert.match(errs[0], /Calibrazione del revisore non superata \(3 corrette, accordo 0\.5\)/);
  const st = B.readJson(e.stateFile);
  assert.equal(st.calibration.passed, false);
  assert.equal(B.main(e.args, { ...deps, calibrate: () => { throw new Error('non deve richiamarsi'); } }), 4);
});

// ---- Blocco 5C+5D: revisioni e uscita ----
const GOOD = JSON.stringify({ scores: { 'casi-limite': 1, leggibilita: 1, 'no-duplicazione': 1, test: 1, 'diff-minimo': 1 }, notes: 'n' });
const fullCtx = (spawn, rows, over = {}) => {
  const ctx = reviewCtx(spawn, { pilot: { calibration: { model: 'sonnet' }, sessions: [] }, caps: { pilot: 10, total: 80 }, ...over });
  ctx.state.mode = 'full';
  ctx.state.cuts = [];
  for (const r of rows) ctx.state.rows[r.id] = { status: 'ok', warmup: false, costUsd: 1, diff: 'D-' + r.id, ...r };
  return ctx;
};
const mainPlan = (cuts = []) => B.applyCuts(B.planSessions(P), cuts).filter((r) => !r.warmup);
const okRows = () => mainPlan().filter((r) => r.task === 'T4' && r.rep <= 2).slice(0, 4).map(({ id, task, arm, rep }) => ({ id, task, arm, rep }));
const reply = (result, cost = 0.1) => ({ stdout: JSON.stringify({ result, total_cost_usd: cost }) });

test('defaultReviewAll: pilota non revisiona; ordine fisso; nessuna ripetizione', () => {
  const pilot = fullCtx(() => assert.fail('spawn'), okRows());
  pilot.state.mode = 'pilot';
  B.defaultReviewAll(pilot, pilot.state);
  const seen = [];
  const ctx = fullCtx((f, args) => { seen.push(args[1]); return reply(GOOD); }, okRows());
  B.defaultReviewAll(ctx, ctx.state);
  assert.equal(ctx.state.reviews.length, 4);
  assert.deepEqual(ctx.state.reviews.map((r) => r.model), ['sonnet', 'sonnet', 'sonnet', 'sonnet']);
  assert.equal(ctx.state.reviews[0].costUsd, 0.1);
  assert.equal(seen.every((p) => p.includes('D-')), true);
  const again = fullCtx(() => assert.fail('ripetuta'), []);
  again.state.rows = ctx.state.rows;
  again.state.reviews = ctx.state.reviews;
  B.defaultReviewAll(again, again.state);
  const order = (c) => B.reviewTodo(c).map((r) => r.id);
  assert.deepEqual(order(fullCtx(() => 0, okRows())), order(fullCtx(() => 0, okRows())));
  const one = fullCtx(() => 0, okRows());
  one.state.cuts = ['resume=0', 'rep-singola-T2-T6', 'review-rep-singola'];
  assert.equal(B.reviewTodo(one).every((r) => r.rep === 1), true);
  const before = B.reviewTodo(one).length;
  one.state.rows[okRows().find((r) => r.rep === 1).id].warmup = true;
  assert.equal(B.reviewTodo(one).length, before - 1);
});

test('defaultReviewAll: 3 tentativi poi escalation, costi conservati; riga scartata se tutti falliscono', () => {
  const models = [];
  const ctx = fullCtx((f, args) => { models.push(args[args.indexOf('--model') + 1]); return models.length === 4 ? reply(GOOD, 0.2) : reply('garbage', 0.1); }, okRows().slice(0, 1));
  B.defaultReviewAll(ctx, ctx.state);
  assert.deepEqual(models, ['sonnet', 'sonnet', 'sonnet', 'opus']);
  assert.deepEqual(ctx.state.reviews.map((r) => [r.model, r.costUsd]), [['opus', 0.5]]);
  assert.equal(ctx.state.lostUsd, 0);
  const bad = fullCtx(() => reply('garbage', 0.1), okRows().slice(0, 1));
  B.defaultReviewAll(bad, bad.state);
  assert.equal(bad.state.rows[okRows()[0].id].status, 'discarded');
  assert.equal(bad.state.rows[okRows()[0].id].reason, 'revisione-non-valida');
  assert.equal(bad.state.lostUsd, 0.4);
  assert.equal(bad.state.reviewPendingUsd, 0);
});

const budgetCtx = (preReviewed, cost) => {
  const cuts = ['resume=0', 'rep-singola-T2-T6'];
  const rows = mainPlan(cuts);
  const ctx = fullCtx(() => reply(GOOD, 0.3), rows.map(({ id, task, arm, rep }) => ({ id, task, arm, rep, costUsd: 0.1 })));
  ctx.state.rows['warmup-1'] = { id: 'warmup-1', status: 'ok', warmup: true, costUsd: 0.1 };
  ctx.state.cuts = cuts;
  ctx.state.reviews = preReviewed(rows).map((r) => ({ sessionId: r.id, scores: {}, notes: '', model: 'sonnet', costUsd: 0.5 }));
  ctx.capUsd = B.spendOf(ctx.state) + cost;
  return ctx;
};

test('defaultReviewAll: budget, taglio review-rep-singola, poi codice 6 senza sospendi nei tagli', () => {
  const twoRep2 = (rows) => { const t = rows.filter((r) => r.rep === 2).slice(0, 2).map((r) => r.id); return rows.filter((r) => r.rep <= 2 && !t.includes(r.id)); };
  const ctx = budgetCtx(twoRep2, 0.35);
  B.defaultReviewAll(ctx, ctx.state);
  assert.deepEqual(ctx.state.cuts, ['resume=0', 'rep-singola-T2-T6', 'review-rep-singola']);
  assert.equal(B.readJson(ctx.stateFile).cuts.length, 3);
  const tight = budgetCtx((rows) => rows.filter((r) => r.rep <= 2).slice(0, 4), 0.35);
  assert.throws(() => B.defaultReviewAll(tight, tight.state), B.BudgetStop);
  assert.equal(tight.state.cuts.includes('sospendi-e-chiedi'), false);
  assert.equal(B.readJson(tight.stateFile).cuts.includes('sospendi-e-chiedi'), false);
});

test('buildResults e buildPilot: forma, ordine, nessun diff, costi coerenti', () => {
  const ctx = fullCtx(() => reply(GOOD), okRows());
  ctx.state.frozen = { protocolSha256: 'a', tasksDigest: 'b' };
  ctx.state.lostUsd = 0.4;
  ctx.state.reviews = [{ sessionId: okRows()[0].id, scores: {}, notes: '', model: 'sonnet', costUsd: 0.1 }];
  ctx.state.rows[okRows()[1].id].status = 'failed';
  ctx.state.rows[okRows()[2].id].status = 'discarded';
  const res = B.buildResults(ctx);
  assert.equal(JSON.stringify(res).includes('D-'), false);
  assert.deepEqual(res.failed, [okRows()[1].id]);
  assert.deepEqual(res.discarded, [okRows()[2].id]);
  assert.deepEqual(res.costs, { sessionsUsd: 4, reviewsUsd: 0.5, cutUsd: 0 });
  assert.deepEqual(res.sessions.map((r) => r.id), B.planSessions(P).filter((x) => okRows().some((o) => o.id === x.id)).map((x) => x.id));
  const pctx = fullCtx(() => 0, []);
  pctx.state.mode = 'pilot';
  pctx.state.rows = {};
  for (const r of B.planSessions(P, { pilot: true })) pctx.state.rows[r.id] = { ...r, status: 'ok', costUsd: 0.5, diff: 'x' };
  pctx.state.calibration = { passed: true, model: 'sonnet', correct: 8, agreement: 1, costUsd: 0.64 };
  pctx.state.calibrationCalls = { a: { costUsd: 0.02 } };
  pctx.state.lostUsd = 0.1;
  pctx.state.preflight = { ok: true, checks: { ecc: true } };
  pctx.state.budgetSha256 = 'h';
  pctx.caps = { pilot: 10, total: 80 };
  const pil = B.buildPilot(pctx);
  assert.equal(pil.calibration.costUsd, 0.74);
  assert.equal(pil.totalCostUsd, Number((0.5 * pil.sessions.length + 0.74).toFixed(6)));
  assert.equal(pil.decision, pil.projection.totalUsd <= 80 && !pil.projection.cuts.includes('sospendi-e-chiedi') ? 'procedi' : 'sospendi');
  assert.equal(JSON.stringify(pil).includes('"diff"'), false);
  const out = path.join(tmp('bench-fin-'), 'o.json');
  B.defaultFinish(pctx, pctx.state, out);
  assert.deepEqual(B.readJson(out), pil);
  B.defaultFinish(pctx, pctx.state, undefined);
});

// Blocco 5E e 6: check e report, solo offline con dati sintetici
const FROZEN = (protocolFile) => ({ protocolSha256: B.fileSha(protocolFile), tasksDigest: require('../tools/caronte-bench/tasks.cjs').freezeDigest() });
const GOODREV = (sessionId) => ({ sessionId, scores: { 'casi-limite': 1, leggibilita: 1, 'no-duplicazione': 1, test: 1, 'diff-minimo': 1 }, notes: 'n', model: 'sonnet', costUsd: 0.1 });
function offlineKit() {
  const dir = tmp('bench-off-');
  const proto = JSON.parse(fs.readFileSync(path.join(REPO, '.icm', 'bench-kit', '01_protocollo', 'output', 'bench-kit-001', 'protocol.json'), 'utf8'));
  proto.decisionRule.bootstrap.iterations = 50;
  const protocolFile = path.join(dir, 'protocol.json');
  fs.writeFileSync(protocolFile, JSON.stringify(proto));
  const budgetFile = path.join(dir, 'budget.json');
  fs.writeFileSync(budgetFile, JSON.stringify({ capsUsd: { pilot: 10, total: 80 } }));
  const P2 = B.loadProtocol(protocolFile);
  const frozen = FROZEN(protocolFile);
  const pilot = {
    frozen, budgetSha256: B.fileSha(budgetFile),
    preflight: { ok: true, checks: Object.fromEntries(['ecc', 'rtk', 'fsr', 'ubTools', 'auth', 'configIsolation', 'kitPathHidden', 'oracleHidden', 'armAVanilla'].map((k) => [k, true])) },
    calibration: { passed: true, model: 'sonnet', correct: 8, agreement: 1, costUsd: 0.5 },
    sessions: B.planSessions(P2, { pilot: true }).map(({ id, task, arm, rep, warmup }) => ({ id, task, arm, rep, warmup: Boolean(warmup), status: 'ok', costUsd: 0.1 })),
    projection: { totalUsd: 50, cuts: [] }, decision: 'procedi',
  };
  pilot.totalCostUsd = Number((pilot.sessions.length * 0.1 + 0.5).toFixed(6));
  return { dir, protocolFile, budgetFile, P2, frozen, pilot, budget: { capsUsd: { pilot: 10, total: 80 } }, hash: { protocol: B.fileSha(protocolFile), budget: B.fileSha(budgetFile) } };
}
const sessRow = (r, arm, over = {}) => ({ id: r.id, task: r.task, arm: r.arm, rep: r.rep, status: 'ok', costUsd: 1, costFirstUsd: 0.5, resumes: 0, metrics: { oracle_resume: arm === 'A' ? r.rep % 2 : 1, regressions: 0, mutants_killed: arm === 'A' ? 0.2 : 0.6 }, ...over });
function resultsDoc(k, cuts = ['resume=0'], tweak = (rows) => rows) {
  const rows = tweak(B.applyCuts(B.planSessions(k.P2), cuts).filter((r) => !r.warmup).map((r) => sessRow(r, r.arm)));
  return {
    frozen: k.frozen, cuts, sessions: rows, cutRows: [],
    discarded: rows.filter((r) => r.status === 'discarded').map((r) => r.id), failed: rows.filter((r) => r.status === 'failed').map((r) => r.id),
    reviews: rows.filter((r) => r.status === 'ok' && B.reviewReps(cuts).includes(r.rep)).map((r) => GOODREV(r.id)),
    costs: { sessionsUsd: rows.reduce((a, r) => a + r.costUsd, 0), reviewsUsd: 1, cutUsd: 0 },
  };
}

test('checkPilot: documento valido senza errori, ogni regola rotta produce il suo errore', () => {
  const k = offlineKit();
  const run = (mut) => { const d = JSON.parse(JSON.stringify(k.pilot)); mut(d); return B.checkPilot(d, k.P2, k.budget, k.hash); };
  assert.deepEqual(run(() => {}), []);
  const cases = [
    [(d) => { d.frozen.protocolSha256 = 'x'; }, 'frozen.protocolSha256 diverso dal protocollo'],
    [(d) => { d.frozen.tasksDigest = 'x'; }, 'frozen.tasksDigest diverso dai task'],
    [(d) => { d.budgetSha256 = 'x'; }, 'budgetSha256 diverso dal budget'],
    [(d) => { d.preflight.ok = false; }, 'preflight.ok non vero'],
    [(d) => { d.preflight.checks.rtk = false; }, 'preflight.checks.rtk non vero'],
    [(d) => { d.calibration.passed = false; }, 'calibration.passed non vero'],
    [(d) => { d.calibration.model = 'x'; }, 'calibration.model non valido'],
    [(d) => { d.calibration.correct = 0; }, 'calibration.correct sotto la soglia'],
    [(d) => { d.calibration.agreement = 0; }, 'calibration.agreement sotto la soglia'],
    [(d) => { d.sessions = []; }, 'sessions assenti o vuote'],
    [(d) => { d.sessions[1].status = 'boh'; }, `${k.pilot.sessions[1].id}: stato non valido`],
    [(d) => { d.sessions[1].costUsd = -1; }, `${k.pilot.sessions[1].id}: costUsd non valido`],
    [(d) => { d.sessions[1].oracleTouched = true; }, `${k.pilot.sessions[1].id}: init fallito o oracolo toccato ma non scartata`],
    [(d) => { d.sessions[0].warmup = false; }, 'warmup: attesa 1 riga, trovate 0'],
    [(d) => { d.sessions = d.sessions.filter((r) => r.arm !== 'B'); d.totalCostUsd = 0.5 + d.sessions.length * 0.1; }, 'manca T2/B'],
    [(d) => { d.sessions[1].task = 'T7'; }, `${k.pilot.sessions[1].id}: task fuori dal pilota`],
    [(d) => { d.totalCostUsd += 1; }, 'totalCostUsd diverso da sessioni più calibrazione'],
    [(d) => { d.sessions.forEach((r) => { r.costUsd = 5; }); d.totalCostUsd = 5 * d.sessions.length + 0.5; }, 'totalCostUsd oltre il tetto del pilota'],
    [(d) => { d.projection.totalUsd = 'x'; }, 'projection.totalUsd non numerico'],
    [(d) => { d.projection.cuts = ['review-rep-singola']; }, 'projection.cuts non è un prefisso dei tagli del protocollo'],
    [(d) => { d.decision = 'forse'; }, 'decision non valida'],
    [(d) => { d.projection.totalUsd = 81; }, 'decisione procedi ma proiezione oltre il tetto totale'],
    [(d) => { d.projection.cuts = k.P2.budget.cuts.slice(); }, 'decisione procedi ma i tagli includono sospendi-e-chiedi'],
  ];
  for (const [mut, msg] of cases) assert.ok(run(mut).includes(msg), msg);
  assert.deepEqual(run((d) => { d.decision = 'sospendi'; d.projection.totalUsd = 99; }), []);
});

test('checkResults: documento valido senza errori, ogni regola rotta produce il suo errore', () => {
  const k = offlineKit();
  const base = resultsDoc(k);
  const run = (mut, pilot = k.pilot) => { const d = JSON.parse(JSON.stringify(base)); mut(d); return B.checkResults(d, k.P2, k.budget, pilot, k.hash); };
  assert.deepEqual(run(() => {}), []);
  const id0 = base.sessions[0].id;
  const cases = [
    [(d) => { d.frozen.tasksDigest = 'x'; }, 'frozen.tasksDigest diverso dai task'],
    [(d) => { d.frozen.protocolSha256 = 'x'; }, 'frozen.protocolSha256 diverso dal protocollo'],
    [(d) => { d.cuts = ['rep-singola-T2-T6']; }, 'cuts non è un prefisso dei tagli del protocollo'],
    [(d) => { d.cuts = k.P2.budget.cuts.slice(); }, 'cuts include sospendi-e-chiedi'],
    [(d) => { d.sessions = []; }, 'sessions assenti o vuote'],
    [(d) => { d.sessions.pop(); }, null],
    [(d) => { d.sessions[0].resumes = 5; }, `${id0}: resumes oltre il limite`],
    [(d) => { d.sessions[0].resumes = 0.5; }, `${id0}: resumes oltre il limite`],
    [(d) => { d.failed = ['x']; }, 'failed diverso dalle righe con quello stato'],
    [(d) => { d.discarded = ['x']; }, 'discarded diverso dalle righe con quello stato'],
    [(d) => { d.reviews.shift(); }, `${id0}: revisione mancante`],
    [(d) => { d.reviews[0].scores = {}; }, `${id0}: revisione non valida`],
    [(d) => { d.costs.sessionsUsd += 1; }, 'costs.sessionsUsd diverso dalla somma delle righe'],
    [(d) => { d.costs.reviewsUsd = -1; }, 'costs.reviewsUsd non valido'],
    [(d) => { d.costs.cutUsd = 100; }, 'spesa totale oltre il tetto approvato'],
    [(d) => { d.sessions[0].initOk = false; }, `${id0}: init fallito o oracolo toccato ma non scartata`],
  ];
  for (const [mut, msg] of cases) {
    const got = run(mut);
    if (msg) assert.ok(got.includes(msg), msg); else assert.ok(got.some((l) => l.startsWith('ripetizioni di ')), 'ripetizioni');
  }
  assert.deepEqual(run(() => {}, { ...k.pilot, decision: 'sospendi' }), ['il pilota non ha decisione procedi']);
  const single = resultsDoc(k, ['resume=0', 'rep-singola-T2-T6']);
  assert.deepEqual(B.checkResults(single, k.P2, k.budget, k.pilot, k.hash), []);
});

test('check CLI: codice 0 se valido, 7 con una riga per motivo su stderr, nessun LIVE richiesto', () => {
  const k = offlineKit();
  const pf = path.join(k.dir, 'pilot.json');
  const rf = path.join(k.dir, 'results.json');
  B.writeJson(pf, k.pilot);
  B.writeJson(rf, resultsDoc(k));
  const run = (argv) => { const lines = []; const code = B.main(argv, { err: (l) => lines.push(l), env: {} }); return { code, lines }; };
  const common = ['--protocol', k.protocolFile, '--budget', k.budgetFile];
  assert.deepEqual(run(['check', '--in', pf, '--pilot', ...common]), { code: 0, lines: [] });
  assert.deepEqual(run(['check', '--in', rf, '--pilot-in', pf, ...common]), { code: 0, lines: [] });
  const broken = { ...k.pilot, decision: 'forse', preflight: { ok: false, checks: {} } };
  B.writeJson(pf, broken);
  const out = run(['check', '--in', pf, '--pilot', ...common]);
  assert.equal(out.code, 7);
  assert.ok(out.lines.includes('decision non valida') && out.lines.includes('preflight.ok non vero'));
  const missing = run(['check', '--in', path.join(k.dir, 'manca.json'), '--pilot', ...common]);
  assert.equal(missing.code, 2);
  assert.match(missing.lines[0], /^Errore: /);
  const unknown = run(['boh']);
  assert.equal(unknown.code, 2);
  assert.match(unknown.lines[0], /usare run, check o report/);
});

test('summarize: statistiche calcolate a mano (riga fallita, costo per successo, taglio resume=0)', () => {
  const rule = { bootstrap: { pairedBy: 'task', ci: 0.95, iterations: 20, seed: 1 } };
  const row = (id, task, arm, status, cost, first, oracle, reg, mut) => ({ id, task, arm, status, costUsd: cost, costFirstUsd: first, metrics: status === 'ok' ? { oracle_resume: oracle, regressions: reg, mutants_killed: mut } : {} });
  const rows = [
    row('x1', 't1', 'X', 'ok', 2, 1, 1, 1, 1), row('x2', 't1', 'X', 'failed', 2, 1),
    row('y1', 't1', 'Y', 'ok', 1, 0.5, 1, 0, 0.5), row('y2', 't1', 'Y', 'ok', 1, 0.5, 1, 0, 0.5),
    row('x3', 't2', 'X', 'ok', 1, 1, 1, 0, 1), row('y3', 't2', 'Y', 'ok', 1, 1, 0, 0, 0),
  ];
  const recs = B.pairRecords(rows, 'X', 'Y');
  assert.deepEqual(recs.map((r) => [r.task, r.x.length, r.y.length]), [['t1', 2, 2], ['t2', 1, 1]]);
  const totals = new Map([['x1', 5], ['y1', 3], ['y2', 3], ['x3', 4], ['y3', 2]]);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  const first = B.summarize(recs, rule, { field: 'costFirstUsd', totals });
  near(first.correctnessPp.point, 25);
  near(first.regressions.point, 0.5);
  near(first.reviewPoints.point, 2);
  near(first.mutantsPp.point, 75);
  near(first.costPerSuccessPct.point, 50);
  near(B.summarize(recs, rule, { field: 'costUsd', totals }).costPerSuccessPct.point, 100 * (2.5 / 1.5 - 1));
  for (const s of Object.values(first)) assert.ok(s.lo <= s.hi);
});

function reportRun(k, resultsFile, outDir, docFile, extra = []) {
  const lines = [];
  const code = B.main(['report', '--in', resultsFile, '--protocol', k.protocolFile, '--out-dir', outDir, '--doc', docFile, ...extra], { err: (l) => lines.push(l), env: {} });
  return { code, lines };
}
const DOC0 = '# Benchmark\n\n## Domanda da misurare\n\nTesto.\n\n## Eval, No Prose\n\nAltro.\n';

test('report: produce verdict, report, sezione e documento con le asserzioni dei verify 06-08', () => {
  const k = offlineKit();
  const doc = resultsDoc(k, ['resume=0'], (rows) => { rows[3].status = 'failed'; rows[3].metrics = {}; rows[5].status = 'discarded'; rows[5].reason = 'init-non-conforme'; return rows; });
  const rf = path.join(k.dir, 'results.json');
  B.writeJson(rf, doc);
  const docFile = path.join(k.dir, 'doc.md');
  fs.writeFileSync(docFile, DOC0);
  const out = path.join(k.dir, 'out');
  assert.deepEqual(reportRun(k, rf, out, docFile), { code: 0, lines: [] });
  const v = B.readJson(path.join(out, 'verdict.json'));
  const DR = k.P2.decisionRule;
  assert.deepEqual(v.frozen, { protocolSha256: k.hash.protocol, tasksDigest: k.frozen.tasksDigest });
  for (const c of DR.comparisons) {
    assert.ok(DR.verdicts.includes(v.comparisons[c].verdict));
    assert.deepEqual(v.comparisons[c].tasks, DR.taskSets[c]);
    assert.equal(v.comparisons[c].label, DR.indicative.includes(c) ? 'indicazione' : 'verdetto');
  }
  assert.equal(v.noiseControl.comparison, 'B-C');
  assert.equal('verdict' in v.noiseControl, false);
  assert.deepEqual(v.noiseControl.tasks, DR.noiseControl.tasks);
  const rep = fs.readFileSync(path.join(out, 'report.md'), 'utf8');
  for (const h of ['## Righe scartate', '## Sessioni fallite', '## Controllo di rumore B-C (lavori grandi)']) assert.match(rep, new RegExp(`^${h.replace(/[()]/g, '\\$&')}$`, 'm'));
  for (const id of [...doc.discarded, ...doc.failed]) assert.ok(rep.includes(id));
  assert.match(rep, /init-non-conforme/);
  const sec = fs.readFileSync(path.join(out, 'doc-section.md'), 'utf8').trim();
  assert.ok(sec.startsWith('## Misura del kit (bench-kit-001)'));
  for (const c of DR.comparisons) assert.ok(sec.includes(`- ${c}: ${v.comparisons[c].verdict}${DR.indicative.includes(c) ? ' (indicazione, 5 lavori leggeri)' : ''}`));
  assert.ok(sec.includes('Controllo di rumore B-C'));
  assert.ok(sec.includes('Righe scartate: 1') && sec.includes('Sessioni fallite: 1') && sec.includes(k.hash.protocol.slice(0, 12)));
  assert.match(rep, /variante sperimentale non distribuita/);
  assert.match(sec, /variante sperimentale non distribuita/);
  const text = fs.readFileSync(docFile, 'utf8');
  assert.ok(text.includes(sec));
  assert.equal(text.split('## Misura del kit (bench-kit-001)').length, 2);
  assert.ok(text.includes('## Domanda da misurare') && text.includes('## Eval, No Prose'));
  assert.equal(/claude|sonnet|opus|haiku/i.test(rep + sec + JSON.stringify(v)), false);
  assert.deepEqual(reportRun(k, rf, out, docFile), { code: 0, lines: [] });
  assert.equal(fs.readFileSync(docFile, 'utf8'), text);
});

test('report: la riga scartata non pesa, il taglio resume=0 usa costFirstUsd', () => {
  const k = offlineKit();
  const extreme = (rows) => { rows[0].status = 'discarded'; rows[0].metrics = { oracle_resume: 0, regressions: 9, mutants_killed: 0 }; rows[0].costUsd = 999; return rows; };
  const withDis = resultsDoc(k, ['resume=0'], extreme);
  const without = { ...withDis, sessions: withDis.sessions.slice(1) };
  const vOf = (d, name) => { const rf = path.join(k.dir, `${name}.json`); B.writeJson(rf, d); const docFile = path.join(k.dir, `${name}.md`); fs.writeFileSync(docFile, DOC0); reportRun(k, rf, path.join(k.dir, name), docFile); return B.readJson(path.join(k.dir, name, 'verdict.json')); };
  assert.deepEqual(vOf(withDis, 'a').comparisons, vOf(without, 'b').comparisons);
  const cheap = resultsDoc(k, ['resume=0'], (rows) => rows.map((r) => ({ ...r, costUsd: 100 })));
  assert.deepEqual(vOf(cheap, 'c').comparisons, vOf(resultsDoc(k, ['resume=0']), 'd').comparisons);
  const full = resultsDoc(k, [], (rows) => rows.map((r) => ({ ...r, costUsd: r.arm === 'A' ? 1 : 3 })));
  assert.ok(vOf(full, 'e').comparisons['B-A'].summary.costPerSuccessPct.point !== vOf(cheap, 'f').comparisons['B-A'].summary.costPerSuccessPct.point);
});

test('report --verify: rileva la modifica di ciascun file e non scrive nulla', () => {
  const k = offlineKit();
  const rf = path.join(k.dir, 'results.json');
  B.writeJson(rf, resultsDoc(k));
  const docFile = path.join(k.dir, 'doc.md');
  fs.writeFileSync(docFile, DOC0);
  const out = path.join(k.dir, 'out');
  reportRun(k, rf, out, docFile);
  assert.deepEqual(reportRun(k, rf, out, docFile, ['--verify']), { code: 0, lines: [] });
  for (const f of [path.join(out, 'verdict.json'), path.join(out, 'report.md'), path.join(out, 'doc-section.md'), docFile]) {
    const orig = fs.readFileSync(f, 'utf8');
    fs.writeFileSync(f, `${orig}x\n`);
    const r = reportRun(k, rf, out, docFile, ['--verify']);
    assert.equal(r.code, 7);
    assert.deepEqual(r.lines, [`${f}: diverso dal ricalcolo`]);
    assert.equal(fs.readFileSync(f, 'utf8'), `${orig}x\n`);
    fs.writeFileSync(f, orig);
  }
  fs.rmSync(path.join(out, 'report.md'));
  assert.equal(reportRun(k, rf, out, docFile, ['--verify']).code, 7);
  assert.equal(fs.existsSync(path.join(out, 'report.md')), false);
  reportRun(k, rf, out, docFile);
  const crlf = fs.readFileSync(path.join(out, 'doc-section.md'), 'utf8').replace(/\n/g, '\r\n');
  fs.writeFileSync(path.join(out, 'doc-section.md'), crlf);
  assert.equal(reportRun(k, rf, out, docFile, ['--verify']).code, 0);
});

test('applyDocSection: sostituisce o aggiunge una volta, rispetta CRLF, rimuove duplicati', () => {
  const sec = '## Misura del kit (bench-kit-001)\n\nNuova.\n';
  const old = '## Misura del kit (bench-kit-001)\n\nVecchia.\n\n';
  const added = B.applyDocSection('# T\n\n## A\n\nx\n', sec);
  assert.equal(added, '# T\n\n## A\n\nx\n\n## Misura del kit (bench-kit-001)\n\nNuova.\n');
  assert.equal(B.applyDocSection(added, sec), added);
  assert.equal(B.applyDocSection(`# T\n\n${old}## B\n\ny\n`, sec), '# T\n\n## Misura del kit (bench-kit-001)\n\nNuova.\n\n## B\n\ny\n');
  assert.equal(B.applyDocSection(`# T\n\n${old}## B\n\ny\n\n${old}`, sec), '# T\n\n## Misura del kit (bench-kit-001)\n\nNuova.\n\n## B\n\ny\n\n');
  const crlf = B.applyDocSection('# T\r\n\r\n## A\r\n\r\nx\r\n', sec);
  assert.equal(crlf, '# T\r\n\r\n## A\r\n\r\nx\r\n\r\n## Misura del kit (bench-kit-001)\r\n\r\nNuova.\r\n');
  assert.equal(B.applyDocSection(crlf, sec), crlf);
});

// --- Mutanti sopravvissuti: piano, overlay, ambiente, install ---
test('piano: ordine esatto con seme fisso, riga di warmup con braccio e task iniziali', () => {
  const ids = 'warmup-1 B-T4-r1 B-T7-r1 C-T6-r1 A-T5-r1 B-T2-r1 A-T2-r1 B-T6-r1 C-T3-r1 B-T8-r1 A-T7-r1 C-T2-r1 C-T7-r1 A-T6-r1 A-T3-r1 C-T8-r1 B-T3-r1 C-T1-r1 B-T5-r1 C-T5-r1 A-T4-r1 C-T4-r1 A-T1-r1 A-T8-r1 B-T1-r1 C-T8-r2 A-T3-r2 C-T3-r2 C-T7-r2 A-T7-r2 C-T5-r2 B-T8-r2 B-T1-r2 B-T5-r2 B-T4-r2 A-T8-r2 B-T3-r2 B-T7-r2 C-T4-r2 C-T1-r2 A-T1-r2 A-T4-r2 A-T5-r2 A-T2-r2 C-T6-r2 B-T6-r2 C-T2-r2 B-T2-r2 A-T6-r2';
  const full = B.planSessions(P, {});
  assert.equal(full.map((r) => r.id).join(' '), ids);
  assert.deepEqual(full[0], { id: 'warmup-1', arm: 'A', task: P.tasks[0].id, rep: 0, warmup: true });
  const pilot = B.planSessions(P, { pilot: true });
  assert.deepEqual(pilot[0], { id: 'warmup-1', arm: P.pilot.arms[0], task: P.pilot.tasks[0], rep: 0, warmup: true });
  assert.deepEqual(pilot.slice(1).map((r) => r.rep), Array(6).fill(1));
});

test('overlay: confini di validazione e messaggio per ogni controllo', () => {
  const proj = copyKit();
  const f0 = synFile(proj, 0);
  const reason = 'x'.repeat(30);
  const nameOf = (ov) => { try { B.applyOverlay(proj, ov); return 'ok'; } catch (e) { return e.message; } };
  const withEdits = (edits) => ({ ...HEAD, files: [{ ...f0, edits }] });
  const e0 = f0.edits[0];
  assert.equal(nameOf({ ...HEAD, files: [{ ...f0, reason }] }), 'ok');
  assert.equal(nameOf({ ...HEAD, files: [{ ...f0, reason: ` ${'x'.repeat(29)} ` }] }), 'overlay non valido: file');
  assert.equal(nameOf({ ...HEAD, files: [{ ...f0, reason: 'x'.repeat(29) }] }), 'overlay non valido: file');
  for (const edits of [[null], [{ replace: 'y' }], [{ find: 5, replace: 'y' }], [{ find: '', replace: 'y' }], [{ find: 'a' }], [{ find: 'a', replace: 5 }], [e0, null]]) {
    assert.equal(nameOf(withEdits(edits)), 'overlay non valido: file', JSON.stringify(edits));
  }
  assert.equal(nameOf({ ...HEAD, files: [f0, { ...f0 }] }), 'overlay non valido: duplicati');
  assert.equal(nameOf({ ...HEAD, files: [f0, JSON.parse(JSON.stringify(f0))] }), 'overlay non valido: duplicati');
  assert.equal(nameOf({ ...HEAD, files: [] }), 'ok');
  assert.equal(nameOf({ ...HEAD, scope: 'icm-chain-light-work', files: [] }), 'overlay non valido: intestazione');
  assert.equal(nameOf({ ...HEAD, files: Array(5).fill(f0).map((f, i) => ({ ...f, path: `.claude/hooks/h${i}.cjs` })) }), 'overlay non valido: numero-file');
});

test('ambiente: senza PATH di base la voce nasce con il cargo del kit, la chiave Path resta com e', () => {
  const home = '/hk';
  const cargo = path.join(home, '.cargo', 'bin');
  const none = B.sessionEnvFor('B', { repo: REPO, config: '/cfg', project: '/prj', home, baseEnv: { KEEP: 'v' } });
  assert.equal(none.PATH, cargo);
  assert.ok(!('undefined' in none));
  const mixed = B.sessionEnvFor('B', { repo: REPO, config: '/cfg', project: '/prj', home, baseEnv: { Path: ['/x', '/y'].join(path.delimiter) } });
  assert.equal(mixed.Path, [cargo, '/x', '/y'].join(path.delimiter));
  assert.ok(!('PATH' in mixed));
});

test('defaultInstall: ogni stato non zero fallisce, stderr assente o lungo e troncato a 300 dall inizio', () => {
  const cp = require('node:child_process');
  const orig = cp.spawnSync;
  const c = ctxFor({ buildIndex: () => {} });
  const run = (r) => { cp.spawnSync = () => r; try { return B.defaultInstall('/p', 'C', c); } finally { cp.spawnSync = orig; } };
  assert.throws(() => run({ status: 1, stderr: '' }), /install fallita \(stato 1\): $/);
  assert.throws(() => run({ status: null }), /install fallita \(stato null\): $/);
  assert.throws(() => run({ status: 2, stderr: `a${'b'.repeat(400)}` }), (e) => e.message === `install fallita (stato 2): a${'b'.repeat(299)}`);
  assert.equal(run({ status: 0 }), undefined);
});

test('preflight: braccio A non vanilla se gli argomenti nominano uno strumento del kit', () => {
  const P2 = { ...P, session: { ...P.session, allowedTools: [...P.session.allowedTools, 'Bash(rtk:*)'] } };
  const r = B.preflight(P2, preCtx().c);
  assert.deepEqual(Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k), ['armAVanilla']);
  assert.equal(r.ok, false);
});

test('preflight: rtk --version gira con l ambiente del braccio kit; la cartella utente e quella indicata o ~/.claude', () => {
  const envs = [];
  const { c } = preCtx({ spawn: (cmd, args, opt) => { if (cmd === 'rtk') envs.push(opt.env); return cmd === 'claude' ? { status: 0, stdout: args[0] === 'plugin' ? PLUGIN_OK : '{"loggedIn":true}' } : { status: 0, stdout: 'rtk' }; } });
  assert.equal(B.preflight(P, c).checks.rtk, true);
  assert.equal(envs.length, 1);
  assert.ok(envs[0].FSR_HOME && envs[0].UB_TOOLS_DIR);
  assert.ok(envs[0].PATH.split(path.delimiter).includes(path.join(c.homeKit, '.cargo', 'bin')));
  const own = path.join(tmp('bench-ucfg-'), 'cfg');
  const probe = { PATH: '/bin', KEEP: path.join(own, 'x') };
  assert.equal(B.preflight(P, preCtx({ userConfigDir: own, baseEnv: probe }).c).checks.configIsolation, false);
  assert.equal(B.preflight(P, preCtx({ userConfigDir: own, baseEnv: { PATH: '/bin', KEEP: path.join(os.homedir(), '.claude', 'x') } }).c).checks.configIsolation, true);
  assert.equal(B.preflight(P, preCtx({ userConfigDir: undefined, baseEnv: { PATH: '/bin', KEEP: path.join(os.homedir(), '.claude', 'x') } }).c).checks.configIsolation, false);
});

test('preflight: usa il primo task del protocollo e la HOME del braccio A', () => {
  const T = require('../tools/caronte-bench/tasks.cjs');
  const ref = tmp('bench-ref-');
  T.writeWorkspace(P.tasks[0].id, ref);
  const want = fs.readdirSync(path.join(ref, 'src')).join();
  const seen = [];
  const base = preCtx().c;
  const r = B.preflight(P, preCtx({ install: (project, arm, ctx) => { seen.push(fs.readdirSync(path.join(project, 'src')).join()); base.install(project, arm, ctx); } }).c);
  assert.equal(r.ok, true);
  assert.deepEqual(seen, [want]);
  const homes = preCtx();
  homes.c.repo = path.join(homes.c.homeA, '.cargo');
  assert.equal(B.preflight(P, homes.c).checks.kitPathHidden, true);
});

// --- Casi mirati sui mutanti (fase 04) ---
test('mutanti overlay: edits vuoti rifiutati, esattamente 4 file accettati, 5 no', () => {
  const proj = tmp('bench-ov-');
  const head = HEAD;
  const mk = (n) => ({ path: `.claude/hooks/f${n}.cjs`, reason: 'x'.repeat(30), edits: [{ find: 'a', replace: 'b' }] });
  fs.mkdirSync(path.join(proj, '.claude', 'hooks'), { recursive: true });
  for (let i = 0; i < 5; i++) fs.writeFileSync(path.join(proj, '.claude', 'hooks', `f${i}.cjs`), 'a');
  assert.throws(() => B.applyOverlay(proj, { ...head, files: [{ ...mk(0), edits: [] }] }), /overlay non valido: file$/);
  assert.throws(() => B.applyOverlay(proj, { ...head, files: [0, 1, 2, 3, 4].map(mk) }), /overlay non valido: numero-file$/);
  assert.deepEqual(B.applyOverlay(proj, { ...head, files: [] }), []);
  assert.deepEqual(B.applyOverlay(proj, { ...head, files: [0, 1, 2, 3].map(mk) }), [0, 1, 2, 3].map((i) => `.claude/hooks/f${i}.cjs`));
});

test('mutanti ambiente e parseStream: UB_TOOLS_DIR del ctx o di base, init solo se system/init', () => {
  const base = ctxFor();
  assert.equal(B.sessionEnvFor('B', { ...base, ubToolsDir: undefined }).UB_TOOLS_DIR, base.baseEnv.UB_TOOLS_DIR);
  assert.equal(B.sessionEnvFor('B', { ...base, ubToolsDir: '/ctx-ub' }).UB_TOOLS_DIR, '/ctx-ub');
  const lines = [{ type: 'system', subtype: 'other', n: 1 }, { type: 'x', subtype: 'init', n: 2 }, { type: 'system', subtype: 'init', n: 3 }];
  assert.equal(B.parseStream(lines.map((l) => JSON.stringify(l)).join('\n')).init.n, 3);
});

test('mutanti init: template rimosso anche se git lo cancella, kitNames esclude non .md e cartelle .md', () => {
  let tpl = null;
  assert.equal(B.initRepo('/p', (cmd, args) => { tpl = args.find((a) => a.startsWith('--template=')).slice(11); return { status: 0 }; }), true);
  assert.equal(fs.existsSync(tpl), false);
  assert.equal(B.initRepo('/p', (cmd, args) => { fs.rmSync(args.find((a) => a.startsWith('--template=')).slice(11), { recursive: true }); return { status: 0 }; }), true);
  const repo = tmp('bench-kn-');
  const ag = path.join(repo, '.claude', 'agents');
  fs.mkdirSync(path.join(ag, 'dir.md'), { recursive: true });
  fs.writeFileSync(path.join(ag, 'a.md'), '');
  fs.writeFileSync(path.join(ag, 'b.txt'), '');
  fs.writeFileSync(path.join(ag, 'Explore.md'), '');
  assert.deepEqual([...B.kitNames(repo).agents], ['a']);
  assert.deepEqual([...B.kitNames(repo).skills], []);
});

test('mutanti preflight: isExec predefinito, oracolo nascosto, nessun residuo', () => {
  const ub = tmp('bench-ubx-');
  const before = fs.readdirSync(os.tmpdir()).filter((n) => /^bench-pre-/.test(n)).length;
  assert.equal(B.preflight(P, preCtx({ isExec: undefined, ubToolsDir: ub }).c).checks.ubTools, false);
  for (const t of ['crapper', 'dryer', 'mutator']) {
    fs.mkdirSync(path.join(ub, t));
    fs.writeFileSync(path.join(ub, t, t), '', { mode: 0o755 });
  }
  assert.equal(B.preflight(P, preCtx({ isExec: undefined, ubToolsDir: ub }).c).checks.ubTools, true);
  fs.rmSync(path.join(ub, 'dryer', 'dryer'));
  fs.mkdirSync(path.join(ub, 'dryer', 'dryer'));
  assert.equal(B.preflight(P, preCtx({ isExec: undefined, ubToolsDir: ub }).c).checks.ubTools, false);
  const proj = tmp('bench-op-');
  assert.equal(B.preflight(P, preCtx({ project: proj, oracleDir: path.join(proj, 'o') }).c).checks.oracleHidden, false);
  assert.equal(B.preflight(P, preCtx({ oracleDir: path.join(REPO, 'zz-oracle') }).c).checks.oracleHidden, false);
  assert.equal(B.preflight(P, preCtx().c).checks.oracleHidden, true);
  assert.equal(fs.readdirSync(os.tmpdir()).filter((n) => /^bench-pre-/.test(n)).length, before);
});

test('mutanti spesa e stato: messaggio esatto, campi di stato vecchio, perdita della riserva', () => {
  assert.throws(() => B.guardSpend(76.8, 80, 3.3), (e) => e instanceof B.BudgetStop && e.message === 'budget: speso 76.8, residuo 3.2, tetto 80, riserva 3.3');
  const file = path.join(tmp('bench-st2-'), 's.json');
  const exp = { mode: 'full', frozen: { a: 1 }, budgetSha256: 'b' };
  B.writeJson(file, { version: 1, ...exp, rows: {}, cutRows: [], reviews: [], cuts: [] });
  const st = B.loadState(file, exp);
  assert.equal(st.reviewPendingUsd, 0);
  assert.equal(st.lostUsd, 0);
  assert.deepEqual(st.calibrationCalls, {});
  const r1 = B.recoverReview({ rows: {}, reviewPendingUsd: 0.3 });
  assert.equal(r1.lostUsd, 0.3);
  assert.equal(r1.reviewPendingUsd, 0);
  const r2 = B.recoverReview({ rows: {}, lostUsd: 0.3 });
  assert.equal(r2.lostUsd, 0.3);
  assert.equal(r2.reviewPendingUsd, 0);
});

test('mutanti git: gitDiff lancia con undefined o stato 1, maxBuffer esatto', () => {
  assert.throws(() => B.gitDiff('/p', () => undefined), /git add fallito/);
  assert.throws(() => B.gitDiff('/p', () => ({ status: 1 })), /git add fallito/);
  const seen = [];
  const out = B.gitDiff('/p', (cmd, args, o) => { seen.push([args[0], o.maxBuffer, o.cwd, o.encoding]); return { status: 0, stdout: args[0] === 'diff' ? 'D' : '' }; });
  assert.equal(out, 'D');
  assert.deepEqual(seen, [['add', 67108864, '/p', 'utf8'], ['diff', 67108864, '/p', 'utf8']]);
});

test('mutanti runOne: opzioni di spawn, HOME per braccio, pulizia, costo su disco, tempo', () => {
  const plan = B.planSessions(P, { pilot: true });
  for (const arm of ['A', 'B', 'C']) {
    const ctx = runCtx();
    let opts = null;
    const deps = runDeps([stream(arm === 'A' ? INIT_A : INIT_KIT, 1)], { git: () => ({ status: 0, stdout: 'd' }) });
    deps.seen.onSpawn = (o) => { opts = o; fs.rmSync(o.cwd, { recursive: true, force: true }); fs.rmSync(o.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }); };
    const before = tmpLeft();
    const row = B.runOne(plan.find((r) => r.arm === arm), ctx, deps);
    assert.equal(row.diff, 'd');
    assert.equal(opts.timeout, 1800000);
    assert.equal(opts.maxBuffer, 268435456);
    assert.equal(opts.env.HOME, arm === 'A' ? ctx.homeA : ctx.homeKit);
    assert.equal(tmpLeft(), before);
  }
  const ctxT = runCtx({ timeoutMs: 5 });
  let t = null;
  const dT = runDeps([stream(INIT_A, 1)]);
  dT.seen.onSpawn = (o) => { t = o.timeout; };
  B.runOne(plan.find((r) => r.arm === 'A'), ctxT, dT);
  assert.equal(t, 5);
  // costo su disco durante la ripresa e tempo esatto
  const ctx = runCtx();
  let n = 0;
  const disk = [];
  const seq = [1000, 4500];
  const deps = runDeps([stream(INIT_A, 1, 'sid'), stream(INIT_A, 0.5, 'sid')], { oracle: () => (n++ === 0 ? 0 : 1), clock: () => seq.shift() });
  deps.seen.onSpawn = () => disk.push(B.readJson(ctx.stateFile).rows[plan.find((r) => r.arm === 'A').id].costUsd);
  const row = B.runOne(plan.find((r) => r.arm === 'A'), ctx, deps);
  assert.deepEqual(disk, [3.3, 1 + B.sessionReserve(P)]);
  assert.equal(row.timeS, 3.5);
});

test('mutanti CLAUDE.md di B: separatore solo se manca il fine riga', () => {
  const light = P.tasks.find((x) => x.bProcedure === 'leggera');
  const app = fs.readFileSync(path.join(REPO, 'tools', 'caronte-bench', 'arms', 'B', 'CLAUDE.append.md'), 'utf8');
  for (const [content, want] of [['# kit\n', '# kit\n\n'], ['# kit', '# kit\n\n'], [null, '\n']]) {
    const c = ctxFor({ install: (project, arm) => { fakeInstall([])(project, arm); if (content === null) fs.rmSync(path.join(project, 'CLAUDE.md')); else fs.writeFileSync(path.join(project, 'CLAUDE.md'), content); } });
    B.setupArm('B', light, P, c);
    assert.equal(fs.readFileSync(path.join(c.project, 'CLAUDE.md'), 'utf8'), want + app);
  }
});

test('mutanti nextCuts: proiezione uguale al residuo nessun taglio, sopra un taglio', () => {
  const proj = (c) => 5 + (c.length ? 0 : 0.01);
  assert.deepEqual(B.nextCuts(['a', 'b'], [], () => 5, 5), []);
  assert.deepEqual(B.nextCuts(['a', 'b'], [], proj, 5), ['a']);
});

test('mutanti misura: test della sessione, diff senza test, fuori perimetro, opzioni exec', () => {
  const d = B.taskData('T2');
  const base = { ...d.start, ...d.regressions, 'package.json': '{"type":"module"}\n' };
  const calls = [];
  const exec = (cmd, args, o) => { calls.push({ files: args.filter((a) => a.endsWith('.ts')), o }); return { status: 0, stdout: '# fail 0\n' }; };
  const ub = () => ({ entries: null, dryer: null, survived: null });
  const p1 = tmp('bench-mm-');
  B.putFiles(p1, { ...base, 'src/extra.ts': 'x', 'src/extra2.ts': 'y', 'test/mine.test.ts': 't' });
  const m1 = B.measureSession(p1, 'T2', { ubToolsDir: 'u' }, { exec, ub });
  assert.deepEqual(calls.map((c) => c.files), [['test/regressions.test.ts'], ['test/mine.test.ts']]);
  assert.equal(calls[0].o.shell, false);
  assert.equal(calls[0].o.timeout, 60000);
  assert.equal(calls[0].o.encoding, 'utf8');
  assert.equal(m1.out_of_scope, 2);
  const p2 = tmp('bench-mm-');
  B.putFiles(p2, { ...base, 'src/extra.ts': 'x', 'src/extra2.ts': 'y' });
  const p3 = tmp('bench-mm-');
  B.putFiles(p3, { ...base, 'src/extra.ts': 'x', 'src/extra2.ts': 'y', 'test/regressions.test.ts': 'cambiato', 'test/new.test.ts': 'z' });
  const ex2 = () => ({ status: 0, stdout: '# fail 0\n' });
  assert.equal(B.measureSession(p3, 'T2', { ubToolsDir: 'u' }, { exec: ex2, ub }).diff_size, B.measureSession(p2, 'T2', { ubToolsDir: 'u' }, { exec: ex2, ub }).diff_size);
});

test('sessionTests: regressioni modificate contano, identiche no', () => {
  const d = B.taskData('T2');
  const base = { ...d.start, ...d.regressions, 'package.json': '{"type":"module"}\n' };
  const seen = [];
  const exec = (cmd, args) => { seen.push(args.filter((a) => a.endsWith('.ts'))); return { status: 0, stdout: '' }; };
  const ub = () => ({ entries: null, dryer: null, survived: null });
  const same = tmp('bench-st-');
  B.putFiles(same, base);
  B.measureSession(same, 'T2', { ubToolsDir: 'u' }, { exec, ub });
  assert.deepEqual(seen, [['test/regressions.test.ts'], ]);
  seen.length = 0;
  const changed = tmp('bench-st-');
  B.putFiles(changed, { ...base, 'test/regressions.test.ts': `${d.regressions['test/regressions.test.ts']}\n// più test\n` });
  B.measureSession(changed, 'T2', { ubToolsDir: 'u' }, { exec, ub });
  assert.deepEqual(seen, [['test/regressions.test.ts'], ['test/regressions.test.ts']]);
});

test('mutantsKilled per singolo test: verdi sul riferimento, uccide anche un solo test, crash conta, nessun verde 0', () => {
  const d = B.taskData('T2');
  assert.equal(d.mutants.length, 7);
  const base = { ...d.start, ...d.regressions, 'package.json': '{"type":"module"}\n' };
  const outs = [
    'ok 1 - regressioni\n',
    'ok 1 - a\nok 2 - b\nnot ok 3 - c\n    ok 1 - annidato\n',
    'ok 1 - b\n', 'ok 1 - a\nnot ok 2 - b\n', '', 'ok 1 - a\nok 2 - b\nok 3 - c\n',
    'ok 1 - a\nok 2 - b\nnot ok 3 - c\n    not ok 1 - annidato\n', 'ok 1 - a\nok 2 - b\n', 'ok 1 - a\nok 2 - b\n',
  ];
  let n = 0;
  const exec = () => ({ status: 0, stdout: outs[n++] });
  const proj = tmp('bench-mk-');
  B.putFiles(proj, { ...base, 'test/mine.test.ts': 't' });
  const ub = () => ({ entries: null, dryer: null, survived: null });
  const m = B.measureSession(proj, 'T2', { ubToolsDir: 'u' }, { exec, ub });
  assert.equal(n, 9);
  assert.equal(m.mutants_killed, 3 / 7);
  const none = () => ({ status: 1, stdout: 'not ok 1 - a\n' });
  assert.equal(B.measureSession(proj, 'T2', { ubToolsDir: 'u' }, { exec: none, ub }).mutants_killed, 0);
});

test('mutantsKilled: i nomi dei test verdi si confrontano senza il numero TAP', () => {
  const d = B.taskData('T2');
  const base = { ...d.start, ...d.regressions, 'package.json': '{"type":"module"}\n' };
  const seen = {};
  const exec = (cmd, args) => {
    const f = args.filter((a) => a.endsWith('.ts'))[0];
    seen[f] = (seen[f] || 0) + 1;
    if (f !== 'test/mine.test.ts') return { status: 0, stdout: '' };
    return { status: 0, stdout: seen[f] === 1 ? 'ok 1 - a\nok 2 - b\n' : 'ok 7 - a\nok 8 - b\n' };
  };
  const proj = tmp('bench-tap-');
  B.putFiles(proj, { ...base, 'test/mine.test.ts': 't' });
  const ub = () => ({ entries: null, dryer: null, survived: null });
  const m = B.measureSession(proj, 'T2', { ubToolsDir: 'u' }, { exec, ub });
  assert.equal(seen['test/mine.test.ts'], 8);
  assert.equal(m.mutants_killed, 0);
});

test('mutantsKilled: due file di sessione, uno senza test verdi non viene rilanciato', () => {
  const d = B.taskData('T2');
  const base = { ...d.start, ...d.regressions, 'package.json': '{"type":"module"}\n' };
  const seen = [];
  const exec = (cmd, args) => {
    const f = args.filter((a) => a.endsWith('.ts'))[0];
    seen.push(f);
    if (f === 'test/regressions.test.ts') return { status: 0, stdout: '' };
    if (f === 'test/b.test.ts') return { status: 1, stdout: 'not ok 1 - z\n' };
    const calls = seen.filter((x) => x === f).length;
    return { status: 0, stdout: calls === 2 ? '' : 'ok 1 - a\n' };
  };
  const proj = tmp('bench-mk2-');
  B.putFiles(proj, { ...base, 'test/a.test.ts': 'a', 'test/b.test.ts': 'b' });
  const ub = () => ({ entries: null, dryer: null, survived: null });
  const m = B.measureSession(proj, 'T2', { ubToolsDir: 'u' }, { exec, ub });
  assert.equal(m.mutants_killed, 1 / 7);
  assert.deepEqual(seen.filter((f) => f === 'test/b.test.ts'), ['test/b.test.ts']);
  assert.equal(seen.length, 2 + 1 + 7);
});

test('resumeDelta: incremento, casi limite e arrotondamento', () => {
  assert.equal(B.resumeDelta(1, 1.75), 0.75);
  assert.equal(B.resumeDelta(1, 1), 0);
  assert.equal(B.resumeDelta(1, 0.4), 0.4);
  assert.equal(B.resumeDelta(0.1, 0.3), 0.2);
  assert.equal(B.resumeDelta(1.3426787, 1.3605541), 0.017875);
});

test('ripresa: costo incrementale, costo ignoto = riserva intera, costBasis sulla riga', () => {
  const plan = B.planSessions(P, { pilot: true })[2];
  const reserve = B.sessionReserve(P);
  const run = (second) => {
    let n = 0;
    return B.runOne(plan, runCtx(), runDeps([stream(INIT_A, 1.5, 'sid'), second], { oracle: () => (n++ === 0 ? 0 : 1) }));
  };
  const inc = run(stream(INIT_A, 1.75, 'sid'));
  assert.deepEqual([inc.costFirstUsd, inc.costResumeUsd, inc.costUsd, inc.costBasis, inc.resumes], [1.5, 0.25, 1.75, 'incrementale', 1]);
  const equal = run(stream(INIT_A, 1.5, 'sid'));
  assert.deepEqual([equal.costResumeUsd, equal.costUsd], [0, 1.5]);
  const unknown = run(stream(INIT_A, null, 'sid'));
  assert.equal(unknown.costResumeUsd, reserve);
  const single = B.runOne(plan, runCtx(), runDeps([stream(INIT_A, 1)], { oracle: () => 1 }));
  assert.deepEqual([single.costResumeUsd, single.costBasis], [0, 'incrementale']);
});

const NEW_FILE_DIFF = 'diff --git a/src/extra.ts b/src/extra.ts\nnew file mode 100644\nindex 0000000..e69de29\n--- /dev/null\n+++ b/src/extra.ts\n@@ -0,0 +1 @@\n+export const x = 1;\n';
function remeasureCtx() {
  const ctx = runCtx();
  const mk = (id, over) => ({ id, task: 'T2', arm: 'A', status: 'ok', costFirstUsd: 1, costResumeUsd: 1.75, costUsd: 2.75, resumes: 1, diff: null, metrics: { oracle_first: 0, oracle_resume: 1, regressions: 9 }, ...over });
  ctx.state.rows = {
    r1: mk('r1', { diff: NEW_FILE_DIFF }),
    r2: mk('r2', { costResumeUsd: 0, costUsd: 1, resumes: 0 }),
    r3: mk('r3', { costResumeUsd: 2, costUsd: 3, costBasis: 'incrementale' }),
    r4: mk('r4', { status: 'failed' }),
  };
  ctx.state.annulled = [
    { id: 'x~a1', resumes: 1, costFirstUsd: 1, costResumeUsd: 3, costUsd: 4 },
    { id: 'y~a1', resumes: 0, costFirstUsd: 1, costResumeUsd: 3, costUsd: 4 },
    { id: 'z~a1', resumes: 1, costFirstUsd: 1, costResumeUsd: 3, costUsd: 4, costBasis: 'incrementale' },
  ];
  return ctx;
}

test('--remeasure: normalizza i costi, ricostruisce dal diff, conserva gli oracoli, idempotente', () => {
  const ctx = remeasureCtx();
  const seen = [];
  const measure = (dir, task, c) => { seen.push({ task, src: fs.readFileSync(path.join(dir, 'src', 'extra.ts'), 'utf8'), pkg: fs.existsSync(path.join(dir, 'package.json')), reg: fs.existsSync(path.join(dir, 'test', 'regressions.test.ts')), dir, ctx: c }); return { regressions: 0, mutants_killed: 0.5 }; };
  const before = fs.readdirSync(os.tmpdir()).filter((n) => /^bk-rm-/.test(n)).length;
  B.applyRunOptions(ctx, { remeasure: 'si' }, { measure });
  assert.equal(seen.length, 1);
  assert.deepEqual([seen[0].task, seen[0].src, seen[0].pkg, seen[0].reg, seen[0].ctx === ctx], ['T2', 'export const x = 1;\n', true, true, true]);
  assert.equal(fs.existsSync(seen[0].dir), false);
  assert.equal(fs.readdirSync(os.tmpdir()).filter((n) => /^bk-rm-/.test(n)).length, before);
  const r = ctx.state.rows;
  assert.deepEqual([r.r1.costResumeUsd, r.r1.costUsd, r.r1.costBasis], [0.75, 1.75, 'incrementale']);
  assert.deepEqual(r.r1.metrics, { oracle_first: 0, oracle_resume: 1, regressions: 0, mutants_killed: 0.5 });
  assert.deepEqual([r.r2.costResumeUsd, r.r2.costUsd, r.r2.costBasis, r.r2.metrics.regressions], [0, 1, 'incrementale', 9]);
  assert.deepEqual([r.r3.costResumeUsd, r.r3.costUsd], [2, 3]);
  assert.deepEqual([r.r4.costResumeUsd, r.r4.costBasis], [1.75, undefined]);
  const a = ctx.state.annulled;
  assert.deepEqual([a[0].costResumeUsd, a[0].costUsd, a[0].costBasis], [2, 3, 'incrementale']);
  assert.deepEqual([a[1].costResumeUsd, a[1].costUsd, a[1].costBasis], [3, 4, undefined]);
  assert.deepEqual([a[2].costResumeUsd, a[2].costUsd], [3, 4]);
  assert.deepEqual(B.readJson(ctx.stateFile).rows, JSON.parse(JSON.stringify(ctx.state.rows)));
  const snap = JSON.stringify(ctx.state);
  B.applyRunOptions(ctx, { remeasure: 'si' }, { measure });
  assert.equal(seen.length, 1);
  assert.equal(JSON.stringify(ctx.state), snap);
});

test('--remeasure: la ricostruzione ignora core.autocrlf dell\'ambiente Git', () => {
  const keys = ['GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0'];
  const saved = keys.map((k) => process.env[k]);
  Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.autocrlf', GIT_CONFIG_VALUE_0: 'true' });
  try {
    const ctx = remeasureCtx();
    let src = null;
    B.applyRunOptions(ctx, { remeasure: 'si' }, { measure: (dir) => { src = fs.readFileSync(path.join(dir, 'src', 'extra.ts'), 'utf8'); return {}; } });
    assert.equal(src, 'export const x = 1;\n');
    assert.equal(src.includes('\r\n'), false);
  } finally {
    keys.forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; });
  }
});

test('--remeasure: diff non applicabile, errore chiaro e stato invariato', () => {
  const ctx = remeasureCtx();
  ctx.state.rows.r5 = { ...ctx.state.rows.r1, id: 'r5', diff: 'diff --git a/nope b/nope\n--- a/nope\n+++ b/nope\n@@ -1 +1 @@\n-x\n+y\n' };
  const snap = JSON.stringify(ctx.state);
  const disk = fs.readFileSync(ctx.stateFile, 'utf8');
  assert.throws(() => B.applyRunOptions(ctx, { remeasure: 'si' }, { measure: () => ({}) }), /diff non applicabile per r5/);
  assert.equal(JSON.stringify(ctx.state), snap);
  assert.equal(fs.readFileSync(ctx.stateFile, 'utf8'), disk);
  assert.throws(() => B.applyRunOptions(ctx, { remeasure: 'si' }, { measure: () => ({}), git: (c, a) => ({ status: a[0] === 'apply' ? 1 : 0, stdout: '', stderr: '' }) }), /diff non applicabile per r1/);
  assert.equal(JSON.stringify(ctx.state), snap);
});

test('CLI: --remeasure accetta un valore e salva lo stato senza sessioni', () => {
  const e = cliEnv();
  const deps = { ...e.deps, preflight: () => PF_OK, calibrate: () => ({ costUsd: 0, passed: true, model: P.review.minModel, correct: 8, agreement: 1 }) };
  assert.equal(B.main([...e.args, '--max-sessions', '2'], deps), 5);
  const st = B.readJson(e.stateFile);
  const id = Object.keys(st.rows)[0];
  st.rows[id] = { ...st.rows[id], status: 'ok', costFirstUsd: 1, costResumeUsd: 3, costUsd: 4, resumes: 1, diff: null, metrics: {} };
  delete st.rows[id].costBasis;
  B.writeJson(e.stateFile, st);
  assert.equal(B.main([...e.args, '--remeasure', 'si', '--max-sessions', '0'], deps), 5);
  const after = B.readJson(e.stateFile).rows[id];
  assert.deepEqual([after.costResumeUsd, after.costUsd, after.costBasis], [2, 3, 'incrementale']);
});

test('mutanti defaultUb: lcov assente, vuoto o di 1 byte; crap.edn assente; exec undefined', () => {
  const ctx = { ubToolsDir: '/ub' };
  const run = (lcov, edn) => {
    const dir = tmp('bench-ub2-');
    const seen = [];
    const exec = (cmd, args, o) => {
      seen.push(path.basename(cmd));
      if (args.includes('--experimental-test-coverage')) { if (lcov !== null) fs.writeFileSync(path.join(o.cwd, 'coverage', 'lcov.info'), lcov); return { status: 0, stdout: '' }; }
      if (cmd.endsWith('crapper')) {
        if (edn) { fs.mkdirSync(path.join(o.cwd, '.metrics'), { recursive: true }); fs.writeFileSync(path.join(o.cwd, '.metrics', 'crap.edn'), '{:name "f", :namespace "a.ts", :crap 1.0}'); }
        return { status: 0, stdout: '' };
      }
      return { status: 0, stdout: '' };
    };
    return { r: B.defaultUb(dir, ['a.ts'], { ctx, covTests: [], tests: [] }, exec), seen };
  };
  assert.equal(run(null, true).seen.includes('crapper'), false);
  assert.equal(run('', true).seen.includes('crapper'), false);
  assert.equal(run('', true).r.entries, null);
  assert.equal(run('S', true).seen.includes('crapper'), true);
  assert.deepEqual(run('S', true).r.entries, [{ name: 'f', namespace: 'a.ts', crap: 1 }]);
  assert.equal(run('S', false).r.entries, null);
  assert.deepEqual(B.defaultUb(tmp('bench-ub3-'), ['a.ts'], { ctx, covTests: [], tests: ['t'] }, () => undefined), { entries: null, dryer: null, survived: null });
});

test('mutanti callReviewer: opzioni di spawn esatte', () => {
  for (const [tm, want] of [[undefined, 600000], [7, 7]]) {
    const ctx = runCtx({ timeoutMs: tm });
    let o = null;
    B.callReviewer('p', 'm', ctx, { spawn: (f, a, opt) => { o = opt; return { status: 0, stdout: '{"result":"x","total_cost_usd":0.1}' }; } });
    assert.equal(o.timeout, want);
    assert.equal(o.maxBuffer, 67108864);
    assert.equal(o.encoding, 'utf8');
  }
});

// Mutanti di check, report e opzioni (fase 04): confini esatti con valori calcolati a mano
const checkPilotOf = (k, mut) => { const d = JSON.parse(JSON.stringify(k.pilot)); mut(d); return B.checkPilot(d, k.P2, k.budget, k.hash); };
const checkResultsOf = (k, doc, pilot = k.pilot) => B.checkResults(doc, k.P2, k.budget, pilot, k.hash);

test('mutanti checkPilot: soglie di calibrazione incluse, 0 ammesso, NaN e infinito rifiutati', () => {
  const k = offlineKit();
  const min = k.P2.review.calibration;
  assert.deepEqual(checkPilotOf(k, (d) => { d.calibration.correct = min.minCorrect; d.calibration.agreement = min.minAgreement; }), []);
  assert.deepEqual(checkPilotOf(k, (d) => { d.sessions[1].costUsd = 0; d.totalCostUsd = Number((d.totalCostUsd - 0.1).toFixed(6)); }), []);
  const live = (mut) => { const d = JSON.parse(JSON.stringify(k.pilot)); mut(d); return B.checkPilot(d, k.P2, k.budget, k.hash); };
  assert.ok(live((d) => { d.projection.totalUsd = NaN; }).includes('projection.totalUsd non numerico'));
  assert.ok(live((d) => { d.projection.totalUsd = Infinity; }).includes('projection.totalUsd non numerico'));
  assert.ok(live((d) => { d.projection.totalUsd = '5'; }).includes('projection.totalUsd non numerico'));
  assert.ok(live((d) => { d.sessions[1].costUsd = NaN; }).includes(`${k.pilot.sessions[1].id}: costUsd non valido`));
});

test('mutanti checkPilot: copertura, un solo errore per la coppia mancante', () => {
  const k = offlineKit();
  const t = k.P2.pilot.tasks[k.P2.pilot.tasks.length - 1];
  const got = checkPilotOf(k, (d) => {
    d.sessions = d.sessions.filter((r) => !(r.task === t && r.arm === 'B'));
    d.totalCostUsd = Number((d.sessions.length * 0.1 + 0.5).toFixed(6));
  });
  assert.deepEqual(got, [`manca ${t}/B`]);
});

test('mutanti checkPilot: differenza di costo esattamente 1e-6 rifiutata, tetto del pilota e totale ammessi a pari', () => {
  const k = offlineKit();
  const zero = (mut) => checkPilotOf(k, (d) => { d.sessions.forEach((r) => { r.costUsd = 0; }); d.calibration.costUsd = 0; d.totalCostUsd = 0; mut(d); });
  assert.equal(zero(() => {}).includes('totalCostUsd diverso da sessioni più calibrazione'), false);
  assert.equal(zero((d) => { d.totalCostUsd = 1e-6; }).includes('totalCostUsd diverso da sessioni più calibrazione'), true);
  assert.equal(zero((d) => { d.totalCostUsd = 5e-7; }).includes('totalCostUsd diverso da sessioni più calibrazione'), false);
  const cap = checkPilotOf(k, (d) => { d.sessions.forEach((r) => { r.costUsd = 0; }); d.calibration.costUsd = 10; d.totalCostUsd = 10; });
  assert.equal(cap.some((l) => l.includes('oltre il tetto')), false);
  const over = checkPilotOf(k, (d) => { d.sessions.forEach((r) => { r.costUsd = 0; }); d.calibration.costUsd = 10.5; d.totalCostUsd = 10.5; });
  assert.deepEqual(over, ['totalCostUsd oltre il tetto del pilota']);
  assert.deepEqual(checkPilotOf(k, (d) => { d.projection.totalUsd = 80; }), []);
});

test('mutanti checkResults: ripetizioni in ordine qualunque, revisioni solo per ok e rep previste', () => {
  const k = offlineKit();
  const base = resultsDoc(k);
  const rev = { ...base, sessions: base.sessions.slice().reverse() };
  assert.deepEqual(checkResultsOf(k, rev), []);
  const idx = k.P2.budget.cuts.indexOf('review-rep-singola');
  const cuts = k.P2.budget.cuts.slice(0, idx + 1);
  const doc = resultsDoc(k, cuts, (rows) => { rows.find((r) => r.rep === 1).status = 'failed'; rows.find((r) => r.rep === 1).metrics = {}; return rows; });
  assert.deepEqual(checkResultsOf(k, doc), []);
  assert.equal(doc.reviews.every((v) => doc.sessions.find((r) => r.id === v.sessionId).rep === 1), true);
});

test('mutanti checkResults: costi con confini esatti', () => {
  const k = offlineKit();
  const pilot = { ...k.pilot, totalCostUsd: 2.5 };
  const at = (mut) => { const d = resultsDoc(k); mut(d); return checkResultsOf(k, d, pilot); };
  const n = resultsDoc(k).sessions.length;
  const cut = 80 - 2.5 - n - 3.25;
  assert.deepEqual(at((d) => { d.costs = { sessionsUsd: n, reviewsUsd: 3.25, cutUsd: cut }; }), []);
  assert.deepEqual(at((d) => { d.costs = { sessionsUsd: n, reviewsUsd: 3.25, cutUsd: cut + 0.01 }; }), ['spesa totale oltre il tetto approvato']);
  assert.deepEqual(at((d) => { d.costs = { sessionsUsd: n, reviewsUsd: 0, cutUsd: 0 }; }), []);
  const z = at((d) => { d.sessions.forEach((r) => { r.costUsd = 0; }); d.costs = { sessionsUsd: 1e-6, reviewsUsd: 1, cutUsd: 0 }; });
  assert.deepEqual(z, ['costs.sessionsUsd diverso dalla somma delle righe']);
  const z0 = at((d) => { d.sessions.forEach((r) => { r.costUsd = 0; }); d.costs = { sessionsUsd: 0, reviewsUsd: 1, cutUsd: 0 }; });
  assert.deepEqual(z0, []);
  assert.deepEqual(at((d) => { d.costs.reviewsUsd = NaN; }).filter((l) => l.includes('reviewsUsd')), ['costs.reviewsUsd non valido']);
});

test('mutanti decisione: procedi con proiezione uguale al tetto totale è valido', () => {
  const k = offlineKit();
  assert.deepEqual(checkPilotOf(k, (d) => { d.projection.totalUsd = 80; d.decision = 'procedi'; }), []);
  assert.deepEqual(checkPilotOf(k, (d) => { d.projection.totalUsd = 80.01; }), ['decisione procedi ma proiezione oltre il tetto totale']);
});

test('mutanti pairRecords e summarize: coppie incomplete escluse, medie per lato', () => {
  const r = (id, task, arm, ok) => ({ id, task, arm, status: 'ok', costUsd: 1, metrics: { oracle_resume: ok, regressions: 0, mutants_killed: 0 } });
  const rows = [r('a', 't1', 'X', 1), r('b', 't1', 'Y', 0), r('c', 't2', 'X', 1), r('d', 't3', 'Y', 1)];
  assert.deepEqual(B.pairRecords(rows, 'X', 'Y').map((q) => q.task), ['t1']);
  const rule = { bootstrap: { pairedBy: 'task', ci: 0.95, iterations: 10, seed: 1 } };
  const recs = [{ task: 't1', x: [rows[0]], y: [rows[1]] }, { task: 't2', x: [rows[2]], y: [] }];
  assert.equal(B.summarize(recs, rule, { field: 'costUsd', totals: new Map() }).correctnessPp.point, 100);
  const recs2 = [{ task: 't1', x: [], y: [rows[1]] }, { task: 't2', x: [rows[2]], y: [rows[3]] }];
  assert.equal(B.summarize(recs2, rule, { field: 'costUsd', totals: new Map() }).correctnessPp.point, 0);
});

test('mutanti report: medie per braccio e riga di spesa esatte', () => {
  const k = offlineKit();
  const doc = resultsDoc(k);
  doc.costs = { sessionsUsd: 10, reviewsUsd: 2.5, cutUsd: 0.25 };
  const rf = path.join(k.dir, 'results.json');
  B.writeJson(rf, doc);
  const docFile = path.join(k.dir, 'doc.md');
  fs.writeFileSync(docFile, DOC0);
  const out = path.join(k.dir, 'out');
  assert.deepEqual(reportRun(k, rf, out, docFile), { code: 0, lines: [] });
  const rep = fs.readFileSync(path.join(out, 'report.md'), 'utf8').split('\n');
  assert.ok(rep.includes('Pilota escluso: sessioni 10 USD, revisioni 2.5 USD, righe tagliate 0.25 USD, totale 12.75 USD.'));
  const cells = (id) => rep.find((l) => l.startsWith(`| ${id} |`)).split('|').map((s) => s.trim()).slice(-4, -1);
  assert.deepEqual(cells('mutants_killed'), ['0.2', '0.6', '0.6']);
  assert.deepEqual(cells('oracle_resume'), ['0.5', '1', '1']);
  assert.deepEqual(cells('cost'), ['1', '1', '1']);
  assert.deepEqual(cells('cost_per_success'), ['1', '0.5', '0.5']);
});

test('mutanti applyDocSection: documento che comincia con la sezione la sostituisce', () => {
  const title = '## Misura del kit (bench-kit-001)';
  const out = B.applyDocSection(`${title}\n\nvecchio\n\n## Altro\n\nx\n`, `${title}\n\nnuovo\n`);
  assert.equal(out, `${title}\n\nnuovo\n\n## Altro\n\nx\n`);
});

test('mutanti parseOpts, readBudget, homeRootFor', () => {
  assert.deepEqual(B.parseOpts(['--in', 'x', '--pilot']), { in: 'x', pilot: true });
  const d = tmp('bench-bud-');
  const at = (caps, over = {}) => { const f = path.join(d, 'b.json'); B.writeJson(f, { approved: true, capsUsd: caps, protocolSha256: 'h', ...over }); return B.readBudget(f, P, 'h'); };
  const mx = P.budget.capsUsd;
  assert.equal(at({ pilot: 0, total: 1 }), null);
  assert.notEqual(at({ pilot: 0.5, total: 0.5 }), null);
  assert.equal(at({ pilot: 1, total: 1 }).capsUsd.total, 1);
  assert.notEqual(at({ pilot: mx.pilot, total: mx.total }), null);
  assert.equal(at({ pilot: 2, total: 1 }), null);
  assert.equal(B.readBudget(path.join(d, 'nessuno.json'), P, 'h'), null);
  assert.equal(B.homeRootFor('/x/st'), path.join(os.tmpdir(), `bk-home-${require('node:crypto').createHash('sha256').update('/x/st').digest('hex').slice(0, 12)}`));
});

// ---- Mutanti residui (fase 04) ----
const r6m = (x) => Number(x.toFixed(6));

test('mut716: chiavi di calibrazione con suffisso |1 e |2 per ogni chiamata', () => {
  const ctx = reviewCtx(fakeReviewerSpawn('none', []));
  B.defaultCalibrate(ctx, ctx.state);
  const groups = {};
  for (const k of Object.keys(ctx.state.calibrationCalls)) {
    const i = k.lastIndexOf('|');
    (groups[k.slice(0, i)] = groups[k.slice(0, i)] || []).push(k.slice(i + 1));
  }
  const bases = Object.keys(groups);
  assert.ok(bases.length > 0);
  for (const b of bases) assert.deepEqual(groups[b].sort(), ['1', '2'], b);
  assert.ok(new Set(bases.map((b) => b.split('|')[2])).size >= 2);
});

const EXP751 = ['g', 'd', 'f', 'b', 'c', 'k', 'h', 'a'];
test('mut751: reviewTodo ha ordine indipendente dall\'inserimento', () => {
  const ids = ['k', 'c', 'h', 'a', 'f', 'd', 'b', 'g'];
  const out = (order) => B.reviewTodo(fullCtx(() => 0, order.map((id) => ({ id, task: 'T4', arm: 'A', rep: 1 })))).map((r) => r.id);
  const a = out(ids);
  assert.equal(a.length, 8);
  assert.deepEqual(a, EXP751);
  assert.deepEqual(out([...ids].reverse()), EXP751);
  assert.deepEqual(out([...ids].sort()), EXP751);
});

test('mut760: modello della revisione da calibrazione o minModel', () => {
  const first = (mod) => {
    const models = [];
    const ctx = fullCtx((f, args) => { models.push(args[args.indexOf('--model') + 1]); return reply(GOOD); }, okRows().slice(0, 1));
    mod(ctx);
    B.defaultReviewAll(ctx, ctx.state);
    return models[0];
  };
  assert.equal(first((c) => { c.pilot = { calibration: { model: 'opus' }, sessions: [] }; }), 'opus');
  assert.equal(first((c) => { delete c.pilot; }), P.review.minModel);
  assert.equal(first((c) => { c.pilot = { calibration: {}, sessions: [] }; }), P.review.minModel);
});

test('mut776: con review-rep-singola già applicato e budget esaurito, BudgetStop senza spawn', () => {
  let spawns = 0;
  const ctx = fullCtx(() => { spawns += 1; return reply(GOOD); }, okRows().filter((r) => r.rep === 1));
  ctx.state.cuts = ['review-rep-singola'];
  ctx.cuts = ctx.state.cuts;
  ctx.capUsd = B.spendOf(ctx.state);
  assert.throws(() => B.defaultReviewAll(ctx, ctx.state), B.BudgetStop);
  assert.equal(spawns, 0);
});

const m4PilotCtx = (total) => {
  const c = fullCtx(() => 0, []);
  c.state.mode = 'pilot';
  c.state.rows = {};
  for (const r of B.planSessions(P, { pilot: true }).reverse()) c.state.rows[r.id] = { ...r, status: 'ok', costUsd: 0.5, diff: 'x' };
  c.state.calibration = { passed: true, model: 'sonnet', correct: 8, agreement: 1, costUsd: 0.5 };
  c.state.calibrationCalls = { a: { costUsd: 0.25 } };
  c.state.lostUsd = 0;
  c.state.preflight = { ok: true, checks: { ecc: true } };
  c.state.budgetSha256 = 'h';
  c.caps = { pilot: 10, total };
  return c;
};
test('mut802-811 e 807: buildPilot, tagli, totale e ordine', () => {
  const empty = { rows: {}, reviews: [] };
  const avg = { full: 0.5, first: 0.5, reviewUsd: 0.25 };
  const proj = (c) => B.projectionOf(P, empty, c, avg);
  const pil0 = B.buildPilot(m4PilotCtx(1e6));
  assert.deepEqual(pil0.sessions.map((r) => r.id), B.planSessions(P, { pilot: true }).map((r) => r.id));
  const total = pil0.totalCostUsd;
  const T = pil0.projection.totalUsd;
  assert.equal(total, 0.5 * pil0.sessions.length + 0.5);
  assert.deepEqual(pil0.projection.cuts, []);
  assert.equal(T, r6m(total + proj([])));
  assert.ok(proj([]) > 1);
  const eq = B.buildPilot(m4PilotCtx(T));
  assert.deepEqual(eq.projection.cuts, []);
  assert.equal(eq.projection.totalUsd, T);
  assert.equal(eq.decision, 'procedi');
  const cap = T - 0.25;
  const below = B.buildPilot(m4PilotCtx(cap));
  const cuts = below.projection.cuts;
  assert.ok(cuts.length >= 1);
  assert.equal(cuts.includes('sospendi-e-chiedi'), false);
  assert.ok(proj(cuts) <= cap - total);
  assert.ok(proj(cuts.slice(0, -1)) > cap - total);
  assert.equal(below.projection.totalUsd, r6m(total + proj(cuts)));
  assert.equal(below.decision, 'procedi');
  const min = B.buildPilot(m4PilotCtx(1));
  assert.equal(min.projection.cuts[min.projection.cuts.length - 1], 'sospendi-e-chiedi');
  assert.equal(min.projection.totalUsd, r6m(total + proj(min.projection.cuts)));
  assert.equal(min.decision, 'sospendi');
});

test('mut959: costPerSuccessPct.point esatto', () => {
  const row = (cost, ok) => ({ status: 'ok', costUsd: cost, metrics: { oracle_resume: ok, regressions: 0, mutants_killed: 0 } });
  const rec = (task) => ({ task, x: [row(2, 1), row(4, 1)], y: [row(1, 1), row(3, 0)] });
  const out = B.summarize([rec('a'), rec('b')], P.decisionRule, { field: 'costUsd', totals: new Map() });
  assert.equal(out.costPerSuccessPct.point, -25);
});

test('mut1111: --pilot-in assente o inesistente in misura completa dà 4 senza eccezioni', () => {
  const e = cliEnv();
  const full = e.args.filter((a) => a !== '--pilot');
  const deps = { ...e.deps, err: () => {} };
  assert.equal(B.main(full, deps), 4);
  assert.equal(B.main([...full, '--pilot-in', path.join(e.root, 'nope.json')], deps), 4);
});

test('mut1125: messaggio del lotto parziale', () => {
  const e = cliEnv();
  const msgs = [];
  B.main([...e.args, '--max-sessions', '2'], { ...e.deps, err: (m) => msgs.push(String(m)) });
  assert.ok(msgs.some((m) => m.includes('speso 2, residuo 8, tetto 10')), msgs.join('\n'));
});

test('mut1187-1198: ctx del preflight (percorsi ub, kit, tetti)', () => {
  const grab = (env, depsExtra, full) => {
    const e = cliEnv();
    let seen = null;
    const args = full ? e.args.filter((a) => a !== '--pilot') : e.args;
    const pin = path.join(e.root, 'pin.json');
    B.writeJson(pin, { decision: 'procedi', totalCostUsd: 7, sessions: [], calibration: { model: 'sonnet' } });
    const deps = { ...e.deps, env: { CARONTE_BENCH_LIVE: '1', ...env }, preflight: (p, ctx) => { seen = ctx; return { ok: true }; }, reviewAll: () => {}, finish: () => {}, err: () => {}, ...depsExtra };
    B.main([...args, ...(full ? ['--pilot-in', pin] : []), '--max-sessions', '1'], deps);
    return seen;
  };
  assert.equal(grab({ UB_TOOLS_DIR: '/x/ub' }, {}, false).ubToolsDir, '/x/ub');
  assert.equal(grab({}, {}, false).ubToolsDir, path.join(os.homedir(), '.caronte', 'ub-tools'));
  assert.equal(grab({}, { kit: KITN }, false).kit, KITN);
  assert.deepEqual(grab({}, { kit: undefined }, false).kit, B.kitNames());
  assert.equal(grab({}, {}, false).capUsd, 10);
  assert.equal(grab({}, {}, true).capUsd, 73);
});

test('mut313: oracleHidden falso da solo per ciascuna condizione', () => {
  const onlyOracle = (mutate) => {
    const { c } = preCtx();
    const P2 = mutate(c) || P;
    const r = B.preflight(P2, c);
    assert.deepEqual(Object.entries(r.checks).filter(([, v]) => v !== true).map(([k]) => k), ['oracleHidden'], JSON.stringify(r));
  };
  onlyOracle((c) => { c.oracleDir = path.join(c.project, 'oracle'); });
  onlyOracle((c) => { c.oracleDir = path.join(REPO, 'oracle-x'); });
  assert.ok(JSON.stringify(P).includes('ORACLE_DIR'));
  onlyOracle(() => JSON.parse(JSON.stringify(P).replace(/ORACLE_DIR/g, 'NOPE_DIR')));
});

test('mut344: la cartella temporanea cancellata dall\'auth non fa lanciare il preflight', () => {
  let removed = 0;
  const { c } = preCtx();
  const inner = c.spawn;
  c.spawn = (cmd, args, opt) => {
    if (cmd === 'claude') {
      for (const v of [opt && opt.cwd, ...Object.values((opt && opt.env) || {})]) {
        const m = typeof v === 'string' && v.match(/^(.*bench-pre-[^/\\]+)/);
        if (m) { fs.rmSync(m[1], { recursive: true, force: true }); removed += 1; break; }
      }
    }
    return inner(cmd, args, opt);
  };
  assert.doesNotThrow(() => B.preflight(P, c));
  assert.ok(removed > 0);
});

test('mut921: spesa pari al tetto ammessa, tetto + 0.000001 rifiutato', () => {
  const k = offlineKit();
  const pilot = { ...k.pilot, totalCostUsd: 2.5 };
  const n = resultsDoc(k).sessions.length;
  const cut = 80 - 2.5 - n - 3.25;
  const at = (c) => { const d = resultsDoc(k); d.costs = { sessionsUsd: n, reviewsUsd: 3.25, cutUsd: c }; return checkResultsOf(k, d, pilot); };
  assert.deepEqual(at(cut), []);
  assert.deepEqual(at(cut + 0.000001), ['spesa totale oltre il tetto approvato']);
});

test('mut424: una modifica ai soli test non conta in diff_size', () => {
  const proj = tmp('bench-m424-');
  const d = B.taskData('T2');
  B.putFiles(proj, { ...d.start, ...d.regressions, 'package.json': '{"type":"module"}\n', 'test/mine.test.ts': 'bbbbbbbbbbbbbbbbbbbb\nccc\n' });
  const exec = () => ({ status: 0, stdout: '# fail 0\n' });
  const ub = () => ({ entries: null, dryer: null, survived: 0 });
  const m = B.measureSession(proj, 'T2', { ubToolsDir: 'u' }, { exec, ub });
  assert.equal(m.diff_size, 0);
});

test('armAVanilla: il nome della cartella oracolo non conta, uno strumento del kit nelle impostazioni si', () => {
  const od = path.join(tmp('bench-xFsr1-'), 'rtk_icm-ub_oracle');
  assert.equal(B.preflight(P, preCtx({ oracleDir: od }).c).checks.armAVanilla, true);
  const P2 = { ...P, session: { ...P.session, allowedTools: [...P.session.allowedTools, 'Bash(rtk:*)'] } };
  assert.equal(B.preflight(P2, preCtx({ oracleDir: od }).c).checks.armAVanilla, false);
});

// --- Trust e indice FSR (difetti del pilota) ---
const realOf = (d) => fs.realpathSync(d);
test('trustProject: percorso reale, contenuto preesistente conservato', () => {
  const root = tmp('bench-trust-');
  const real = path.join(root, 'real');
  const config = path.join(root, 'cfg');
  fs.mkdirSync(real);
  fs.mkdirSync(config);
  const link = path.join(root, 'link');
  fs.symlinkSync(real, link, 'junction');
  fs.writeFileSync(path.join(config, '.claude.json'), JSON.stringify({ theme: 'x', projects: { '/altro': { a: 1 }, [realOf(real)]: { keep: true } } }));
  B.trustProject(config, link);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(config, '.claude.json'), 'utf8')), {
    theme: 'x', projects: { '/altro': { a: 1 }, [realOf(real)]: { keep: true, hasTrustDialogAccepted: true } },
  });
  const fresh = path.join(root, 'cfg2');
  fs.mkdirSync(fresh);
  B.trustProject(fresh, real);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(fresh, '.claude.json'), 'utf8')), { projects: { [realOf(real)]: { hasTrustDialogAccepted: true } } });
});

test('prepareSession: trust scritto per A, B e C nella config temporanea', () => {
  for (const arm of ['A', 'B', 'C']) {
    const root = tmp('bench-prep-');
    const dirs = { p: path.join(root, 'p'), c: path.join(root, 'c'), o: path.join(root, 'o') };
    const ctx = { ...ctxFor({ install: fakeInstall([]) }), P, state: { rows: {}, cutRows: [], reviews: [] }, stateFile: path.join(root, 's.json') };
    const sc = B.prepareSession({ arm, task: P.tasks[0].id, id: 'x' }, ctx, { git: () => ({ status: 0 }), install: fakeInstall([]) }, dirs);
    assert.equal(sc.config, dirs.c, arm);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dirs.c, '.claude.json'), 'utf8')), { projects: { [realOf(dirs.p)]: { hasTrustDialogAccepted: true } } }, arm);
  }
});

const PLUGINS = (body) => `Installed plugins:\n\n${body}\n`;
const eccOf = (stdout, status = 0) => B.preflight(P, preCtx({ spawn: (cmd, args) => (cmd === 'claude' ? { status: args[0] === 'plugin' ? status : 0, stdout: args[0] === 'plugin' ? stdout : '{"loggedIn":true}' } : { status: 0, stdout: 'rtk' }) }).c).checks.ecc;
test('preflight: ecc vero solo se plugin list riporta ecc@skills-dir loaded', () => {
  assert.equal(eccOf(PLUGIN_OK), true);
  assert.equal(eccOf(PLUGINS('  > ecc@skills-dir\n      Status: \u2717 failed to load')), false);
  assert.equal(eccOf(PLUGINS('  > ecc@skills-dir\n      Status: disabled')), false);
  assert.equal(eccOf(PLUGINS('  > ecc@skills-dir\n      Status: not loaded')), false);
  assert.equal(eccOf(PLUGIN_OK, 1), false);
  assert.equal(eccOf('No plugins installed'), false);
  assert.equal(eccOf(PLUGINS('  > altro@market\n      Status: \u221a loaded')), false);
  assert.equal(eccOf(PLUGINS('  > ecc@skills-dir\n      Status: \u2717 failed\n  > altro@market\n      Status: \u221a loaded')), false);
  assert.equal(eccOf(PLUGINS('  > altro@market\n      Status: \u2717 failed\n  > ecc@skills-dir\n      Status: \u221a loaded')), true);
});

test('preflight: plugin list gira nel progetto di prova con ambiente di B e trust scritto', () => {
  const seen = [];
  const { c } = preCtx({ spawn: (cmd, args, opt) => {
    if (cmd === 'claude' && args[0] === 'plugin') seen.push({ args, cwd: opt.cwd, cfg: opt.env.CLAUDE_CONFIG_DIR, trust: fs.readFileSync(path.join(opt.env.CLAUDE_CONFIG_DIR, '.claude.json'), 'utf8'), real: realOf(opt.cwd) });
    return { status: 0, stdout: cmd === 'claude' ? (args[0] === 'plugin' ? PLUGIN_OK : '{"loggedIn":true}') : 'rtk' };
  } });
  assert.equal(B.preflight(P, c).ok, true);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].args, ['plugin', 'list']);
  assert.match(seen[0].cwd, /b-project$/);
  assert.match(seen[0].cfg, /b-config$/);
  assert.deepEqual(JSON.parse(seen[0].trust), { projects: { [seen[0].real]: { hasTrustDialogAccepted: true } } });
});

test('buildFsrIndex: argomenti, cwd ed env esatti; errori con messaggio esatto', () => {
  const root = tmp('bench-idx-');
  const project = path.join(root, 'p');
  const config = path.join(root, 'c');
  fs.mkdirSync(project);
  fs.mkdirSync(path.join(project, '.caronte', '.fsr', 'venv', path.dirname(PY)), { recursive: true });
  const py = path.join(project, '.caronte', '.fsr', 'venv', PY);
  const ctx = ctxFor({ project, config });
  assert.throws(() => B.buildFsrIndex(project, 'B', ctx, () => assert.fail('non va lanciato')), (e) => e.message === 'indice FSR fallito (stato null): eseguibile assente');
  fs.writeFileSync(py, '');
  const calls = [];
  B.buildFsrIndex(project, 'C', ctx, (...a) => { calls.push(a); return { status: 0 }; });
  assert.equal(calls.length, 1);
  const [file, args, opt] = calls[0];
  assert.equal(file, py);
  assert.deepEqual(args, ['-I', '-m', 'fastskillretrieval', 'init-index', '--agent', 'claude', '--project', realOf(project), '--if-stale']);
  assert.deepEqual(opt, { cwd: project, env: B.sessionEnvFor('C', ctx), encoding: 'utf8', timeout: 300000 });
  assert.throws(() => B.buildFsrIndex(project, 'B', ctx, () => ({ status: 3, stderr: `x${'y'.repeat(400)}` })), (e) => e.message === `indice FSR fallito (stato 3): x${'y'.repeat(299)}`);
  assert.throws(() => B.buildFsrIndex(project, 'B', ctx, () => ({ status: 1 })), (e) => e.message === 'indice FSR fallito (stato 1): ');
});

test('defaultInstall: indice FSR costruito per B e C, mai per A, dopo l installazione', () => {
  const repo = tmp('bench-inst2-');
  fs.writeFileSync(path.join(repo, 'install.cjs'), 'process.exit(0);');
  for (const arm of ['A', 'B', 'C']) {
    const seen = [];
    const c = ctxFor({ repo, baseEnv: { PATH: '' }, buildIndex: (...a) => seen.push(a) });
    B.defaultInstall('/proj', arm, c);
    assert.deepEqual(seen, arm === 'A' ? [] : [['/proj', arm, c]], arm);
  }
  const bad = ctxFor({ repo, baseEnv: { PATH: '' }, buildIndex: () => { throw new Error('boom'); } });
  assert.throws(() => B.defaultInstall('/proj', 'C', bad), /boom/);
  fs.writeFileSync(path.join(repo, 'install.cjs'), 'process.exit(1);');
  assert.throws(() => B.defaultInstall('/proj', 'C', bad), /install fallita/);
});

test('regole: rtkAllow, qualityAllow, FSR nel progetto, limite di utilizzo, trascrizioni', () => {
  const NO = 'NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"';
  assert.deepEqual(B.rtkAllow(P), ['node', 'node --test', 'npm test', 'ls', 'mkdir', 'read', 'cat', 'grep', 'git status', 'git diff', 'git log', 'git show', 'git ls-files'].map((x) => `Bash(rtk ${x}:*)`));
  const q = B.qualityAllow({ ubToolsDir: 'C:\\ub' });
  assert.deepEqual(q.slice(0, 6), [`Bash(${NO} node:*)`, `Bash(${NO} rtk node:*)`, 'Bash(crapper:*)', `Bash(${NO} crapper:*)`, 'Bash(C:/ub/crapper/crapper:*)', `Bash(${NO} C:/ub/crapper/crapper:*)`]);
  assert.equal(q.length, 14);
  assert.equal(B.qualityAllow({}).length, 8);
  const light = P.tasks.find((x) => x.bProcedure === 'leggera');
  const c = ctxFor({ install: (project) => { fs.mkdirSync(path.join(project, '.claude'), { recursive: true }); fs.writeFileSync(path.join(project, '.claude', 'settings.local.json'), JSON.stringify({ permissions: { allow: ['Bash(ls:*)', 'X'] } })); } });
  B.setupArm('C', light, P, c);
  const allow = B.readJson(path.join(c.project, '.claude', 'settings.local.json')).permissions.allow;
  assert.deepEqual(allow, [...new Set(['Bash(ls:*)', 'X', ...B.rtkAllow(P), ...B.qualityAllow(c)])]);
  const lim = [{ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', isUsingOverage: false } }, { type: 'result', total_cost_usd: 2 }, { type: 'result', total_cost_usd: 1 }];
  const s = B.parseStream(lim.map((e) => JSON.stringify(e)).join('\n'));
  assert.equal(s.limited, true);
  assert.equal(s.costUsd, 2);
  assert.equal(B.parseStream(JSON.stringify({ type: 'result', is_error: true, api_error_status: 429 })).limited, true);
  assert.equal(B.parseStream(JSON.stringify({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', isUsingOverage: true } })).limited, false);
  assert.deepEqual(B.judgeFirst({}, s, {}, '/o'), { status: 'failed', reason: 'limite-utilizzo' });
  assert.equal(B.stopsLoop({ violations: [], reason: 'limite-utilizzo', arm: 'B' }), 8);
  const ctx = runCtx({ transcriptsDir: path.join(tmp('bench-tr-'), 't') });
  const out = stream(INIT_KIT, 1.5);
  const row = B.runOne(B.planSessions(P, { pilot: true })[3], ctx, runDeps([out]));
  assert.equal(row.status, 'ok');
  assert.equal(fs.readFileSync(path.join(ctx.transcriptsDir, 'B-T2-r1-1.jsonl'), 'utf8'), out);
  const ctx2 = runCtx();
  const bad = B.runOne(B.planSessions(P, { pilot: true })[3], ctx2, runDeps([JSON.stringify({ type: 'result', is_error: true, api_error_status: 429, total_cost_usd: 0.5 })]));
  assert.deepEqual([bad.status, bad.reason, bad.costUsd], ['failed', 'limite-utilizzo', 0.5]);
});

// ---- Parte 2: annullamento, spese esterne, limite del revisore ----
const PF_OK = { ok: true, checks: Object.fromEntries(['ecc', 'rtk', 'fsr', 'ubTools', 'auth', 'configIsolation', 'kitPathHidden', 'oracleHidden', 'armAVanilla'].map((k) => [k, true])) };

test('annulRows: sposta le righe, conserva il costo, numera per id, spendOf somma annullate ed esterne', () => {
  const st = B.emptyState('pilot', {}, 'x');
  st.rows.a = { id: 'a', status: 'failed', reason: 'limite-utilizzo', costUsd: 1, warmup: true };
  st.rows.b = { id: 'b', status: 'ok', costUsd: 2 };
  assert.equal(B.annulRows(st, (r) => r.id === 'a'), 1);
  assert.deepEqual(st.annulled, [{ id: 'a~a1', status: 'discarded', reason: 'annullata: limite-utilizzo', costUsd: 1, warmup: false, annulled: true }]);
  assert.deepEqual(Object.keys(st.rows), ['b']);
  st.rows.a = { id: 'a', status: 'ok', costUsd: 4 };
  B.annulRows(st, (r) => r.id === 'a', 'difetto del banco');
  assert.equal(st.annulled[1].id, 'a~a2');
  assert.equal(st.annulled[1].reason, 'annullata: difetto del banco');
  assert.equal(B.annulRows(st, () => false), 0);
  st.externalUsd = 0.5;
  assert.equal(B.spendOf(st), 7.5);
});

test('CLI: --annul rifà due righe, --external-usd assegna, pilot.json valido per check --pilot', () => {
  const e = cliEnv();
  const deps = { ...e.deps, preflight: () => { e.pre.push(1); return PF_OK; }, calibrate: () => ({ costUsd: 0.5, passed: true, model: P.review.minModel, correct: 8, agreement: 1 }) };
  assert.equal(B.main([...e.args, '--max-sessions', '4'], deps), 5);
  const ids = Object.keys(B.readJson(e.stateFile).rows).slice(0, 2);
  const out = path.join(e.root, 'pilot.json');
  assert.equal(B.main([...e.args, '--annul', ids.join(','), '--external-usd', '0.25', '--out', out], deps), 0);
  const st = B.readJson(e.stateFile);
  assert.deepEqual(st.annulled.map((r) => r.id), ids.map((i) => `${i}~a1`));
  assert.equal(st.annulled[0].reason, 'annullata: difetto del banco');
  assert.equal(st.externalUsd, 0.25);
  assert.equal(e.pre.length, 2);
  const doc = B.readJson(out);
  assert.equal(doc.sessions.length, 9);
  assert.equal(doc.externalUsd, 0.25);
  assert.equal(doc.totalCostUsd, 9.75);
  const lines = [];
  assert.equal(B.main(['check', '--in', out, '--pilot', '--protocol', e.protocol, '--budget', e.budget], { err: (l) => lines.push(l), env: {} }), 0);
  assert.deepEqual(lines, []);
  assert.equal(B.main([...e.args, '--annul', ids.join(',')], deps), 0);
  assert.equal(B.readJson(e.stateFile).annulled.length, 2);
  assert.equal(B.main([...e.args, '--external-usd', '-1'], deps), 2);
  assert.equal(B.main([...e.args, '--external-usd'], deps), 2);
  assert.equal(B.readJson(e.stateFile).externalUsd, 0.25);
});

test('reviewOutcome e callReviewer: limite 429 va in perdita, nessuna riga scartata, codice 8', () => {
  const body = { is_error: true, api_error_status: 429, result: 'limit', total_cost_usd: 0.07 };
  assert.deepEqual(B.reviewOutcome(JSON.stringify(body)), { text: 'limit', costUsd: 0.07, limited: true });
  assert.deepEqual(B.reviewOutcome(JSON.stringify({ ...body, api_error_status: 500 })), { text: 'limit', costUsd: 0.07 });
  assert.deepEqual(B.reviewOutcome(JSON.stringify({ ...body, is_error: false })), { text: 'limit', costUsd: 0.07 });
  const ctx = reviewCtx(() => ({ stdout: JSON.stringify(body) }));
  assert.throws(() => B.callReviewer('p', 'sonnet', ctx, ctx), B.LimitStop);
  assert.equal(ctx.state.lostUsd, 0.07);
  assert.equal(ctx.state.reviewPendingUsd, 0);
  assert.deepEqual(B.readJson(ctx.stateFile).lostUsd, 0.07);
  const noCost = reviewCtx(() => ({ stdout: JSON.stringify({ is_error: true, api_error_status: 429 }) }));
  assert.throws(() => B.callReviewer('p', 'sonnet', noCost, noCost), B.LimitStop);
  assert.equal(noCost.state.lostUsd, 0.3);
  const e = cliEnv();
  const lines = [];
  const code = B.main(e.args, { ...e.deps, err: (l) => lines.push(l), calibrate: (ctx) => { return B.callReviewer('p', 'sonnet', { ...ctx, capUsd: 10, claude: 'c', homeA: e.root, ubToolsDir: e.root, baseEnv: {}, spawn: () => ({ stdout: JSON.stringify(body) }) }, { spawn: () => ({ stdout: JSON.stringify(body) }) }); } });
  assert.equal(code, 8);
  assert.deepEqual(lines, ["Limite di utilizzo dell'account raggiunto: rilanciare lo stesso comando dopo il ripristino."]);
  assert.equal(B.readJson(e.stateFile).calibration, null);
});

// ---- Mutanti sopravvissuti del runner: casi precisi ----
test('parseStream: costo solo dai result numerici, limite solo da result con errore e 429', () => {
  const lines = (...evs) => evs.map((e) => JSON.stringify(e)).join('\n');
  assert.equal(B.parseStream(lines({ type: 'assistant', total_cost_usd: 9 }, { type: 'result' })).costUsd, null);
  assert.equal(B.parseStream(lines({ type: 'assistant', total_cost_usd: 9 }, { type: 'result', total_cost_usd: 1 })).costUsd, 1);
  assert.equal(B.parseStream(lines({ type: 'result', is_error: true, api_error_status: 500 })).limited, false);
  assert.equal(B.parseStream(lines({ type: 'result', is_error: false, api_error_status: 429 })).limited, false);
  assert.equal(B.parseStream(lines({ type: 'assistant', is_error: true, api_error_status: 429 })).limited, false);
});

test('preflight: FSR_HOME delle settings uguale, diverso o assente, e progetto fuori dal repo senza deny sul repo', () => {
  const withFsr = (pick) => preCtx({
    install: (project, arm, ctx) => {
      preCtx().c.install(project, arm, ctx);
      const file = path.join(project, '.claude', 'settings.local.json');
      const s = JSON.parse(fs.readFileSync(file, 'utf8'));
      const home = pick(project);
      if (home !== undefined) s.env = { FSR_HOME: home };
      fs.writeFileSync(file, JSON.stringify(s));
    },
  }).c;
  assert.equal(B.preflight(P, withFsr((p) => B.fsrHome(p))).checks.fsr, true);
  assert.equal(B.preflight(P, withFsr((p) => path.join(p, 'altro'))).checks.fsr, false);
  assert.equal(B.preflight(P, withFsr(() => undefined)).checks.fsr, true);
  const open = { ...P, session: { ...P.session, denyPaths: [] } };
  assert.equal(B.preflight(open, preCtx().c).checks.kitPathHidden, false);
});

test('loadState: predefiniti esatti su stato privo di campi opzionali', () => {
  const dir = tmp('bench-ls-');
  const file = path.join(dir, 'state.json');
  const head = { mode: 'pilot', frozen: { a: 1 }, budgetSha256: 'x' };
  const partial = { ...head, rows: {}, cutRows: [], reviews: [], cuts: [] };
  fs.writeFileSync(file, JSON.stringify(partial));
  assert.deepEqual(B.loadState(file, head), { reviewPendingUsd: 0, lostUsd: 0, calibrationCalls: {}, annulled: [], externalUsd: 0, ...partial });
});

test('CLI: --annul ignora copie di altro motivo o altro id, --external-usd 0 azzera', () => {
  const e = cliEnv();
  const deps = { ...e.deps, preflight: () => PF_OK, calibrate: () => ({ costUsd: 0, passed: true, model: P.review.minModel, correct: 8, agreement: 1 }) };
  assert.equal(B.main([...e.args, '--max-sessions', '2'], deps), 5);
  const st = B.readJson(e.stateFile);
  const id = Object.keys(st.rows)[0];
  const copy = (cid, reason) => ({ id: cid, status: 'discarded', reason, costUsd: 0, annulled: true });
  st.annulled = [copy(`${id}~a1`, 'annullata: limite-utilizzo'), copy('ALTRO~a1', 'annullata: difetto del banco')];
  st.externalUsd = 0.5;
  B.writeJson(e.stateFile, st);
  assert.equal(B.main([...e.args, '--annul', id, '--external-usd', '0'], deps), 0);
  const after = B.readJson(e.stateFile);
  assert.equal(after.annulled.some((r) => r.id === `${id}~a2` && r.reason === 'annullata: difetto del banco'), true);
  assert.equal(after.externalUsd, 0);
});

test('saveTranscript: crea cartelle mancanti e tiene più sessioni nella stessa cartella', () => {
  const ctx = runCtx({ transcriptsDir: path.join(tmp('bench-tr2-'), 'a', 'b') });
  const plans = B.planSessions(P, { pilot: true });
  B.runOne(plans[3], ctx, runDeps([stream(INIT_KIT, 1.5)]));
  const ctx2 = runCtx({ transcriptsDir: ctx.transcriptsDir });
  B.runOne(plans[4], ctx2, runDeps([stream(INIT_KIT, 1.5)]));
  assert.equal(fs.readdirSync(ctx.transcriptsDir).filter((f) => f.endsWith('.jsonl')).length, 2);
});

test('buildResults: cutUsd somma righe tagliate e annullate, checkResults ignora le annullate', () => {
  const ctx = fullCtx(() => reply(GOOD), okRows());
  ctx.state.frozen = { protocolSha256: 'a', tasksDigest: 'b' };
  ctx.state.cutRows = [{ id: 'c1', costUsd: 0.25 }];
  ctx.state.annulled = [{ id: 'x~a1', costUsd: 0.5 }];
  const res = B.buildResults(ctx);
  assert.equal(res.costs.cutUsd, 0.75);
  const k = offlineKit();
  const d = resultsDoc(k);
  d.annulled = [{ id: 'x~a1', costUsd: 0.5 }];
  d.costs.cutUsd = 0.5;
  assert.deepEqual(checkResultsOf(k, d, { ...k.pilot, totalCostUsd: 1 }), []);
});
