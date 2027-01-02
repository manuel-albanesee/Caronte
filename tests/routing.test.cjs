const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { parseBrief, inputMetadata, validate } = require('../.claude/hooks/validate-agent-brief.cjs');
const { loadRun, valid, gate, check, status } = require('../.claude/routing/icm.cjs');
const { install } = require('../install.cjs');
const { CARONTE_ALLOW, CARONTE_ASK } = require('../rtk-permissions.cjs');
const { gateGuardStatus } = require('../.claude/hooks/sync-dependencies.cjs');
const { makeIndex } = require('./helpers/fsr-index.cjs');
// Isolate the suite from the developer's own Caronte installation (ECC full mode is set in the user's shell).
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
delete process.env.CLAUDE_CODE_SUBAGENT_MODEL;
// Config utente vuota e indice FSR di prova senza hit per la query dei brief.
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte config vuota-'));
const fsrDir = makeIndex();
process.env.CARONTE_SKILL_INDEX = fsrDir;
test.after(() => { fs.rmSync(fsrDir, { recursive: true, force: true }); fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true }); if (stubDir) fs.rmSync(stubDir, { recursive: true, force: true }); });
const kit = path.resolve(__dirname, '..');
const brief = 'OBIETTIVO: trova il chiamante\nINPUT: nessuno\nFATTI: errore riproducibile\nVINCOLI: sola lettura\nUSCITA: percorso e riga\nVERIFICA: identifica il chiamante e fermati';
function temporary(t) { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'routing test-')); t.after(() => fs.rmSync(p, { recursive: true, force: true })); return p; }
// Windows cannot run shebang scripts: Headroom/Python fixtures are real .exe stubs that run a sibling "<exe>.js" with this Node.
test('regole ask: apply, isolate enable e isolate disable per Bash e PowerShell, senza duplicati', () => {
  const ask = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.claude', 'settings.routing.example.json'), 'utf8')).permissions.ask;
  assert.equal(new Set(ask).size, ask.length, 'nessun duplicato');
  for (const tool of ['Bash', 'PowerShell']) {
    for (const needle of ['delivery.cjs apply', 'isolate enable', 'isolate disable']) {
      assert.ok(ask.some(rule => rule.startsWith(tool + '(') && rule.includes(needle)), tool + ' ' + needle);
    }
  }
});

const win = process.platform === 'win32';
const exeSuffix = win ? '.exe' : '';
let stubFile;
let stubDir;
const stubBlocked = t => win && !stubExecutable() && (t.skip('Windows blocca gli eseguibili non firmati su questa macchina.'), true);
function stubExecutable() {
  if (stubFile !== undefined) return stubFile;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte-stub-'));
  stubDir = dir;
  const source = path.join(dir, 'stub.cs');
  fs.writeFileSync(source, fs.readFileSync(path.join(__dirname, 'fixtures', 'stub.cs'), 'utf8').replaceAll('__NODE__', JSON.stringify(process.execPath)));
  const csc = path.join(process.env.SystemRoot || 'C:\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const out = path.join(dir, 'stub.exe');
  const built = spawnSync(csc, ['/nologo', '/target:exe', '/out:' + out, source], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stdout + built.stderr);
  // Managed machines (EDR, Smart App Control) may refuse to run unsigned executables: detect it instead of failing.
  fs.writeFileSync(out + '.js', 'process.exitCode = 0;');
  if (spawnSync(out, [], { windowsHide: true }).error) return (stubFile = null);
  return (stubFile = out);
}
// Creates an executable fixture: a POSIX script (`posix`) or, on Windows, an .exe stub that runs `js`.
function executable(file, posix, js) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (win) {
    fs.copyFileSync(stubExecutable(), file);
    fs.writeFileSync(file + '.js', js);
  } else {
    fs.writeFileSync(file, posix);
    fs.chmodSync(file, 0o755);
  }
  return file;
}
function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
// Completa un brief con i campi obbligatori (FSR e ROUTING) se mancanti; altri testi restano invariati.
function ready(prompt, cls = 'ricerca') {
  if (!/^OBIETTIVO:/.test(prompt)) return prompt;
  let out = prompt;
  if (!/^ECC_QUERY:/m.test(out)) out = out.replace(/^INPUT:.*$/m, line => line + '\nECC_QUERY: zzqq wwvv');
  if (!/^ECC_TOOLS:/m.test(out)) out = out.replace(/^INPUT:.*$/m, line => line + '\nECC_TOOLS: []');
  if (/^(CAPABILITY: write|REVIEW_ID:)/m.test(out) && !/^RIUSO:/m.test(out)) out = out.replace(/^INPUT:.*$/m, line => line + '\nRIUSO: nessuno: nessuna funzione nuova');
  if (!/^ROUTING:/m.test(out)) out = out.replace(/^VINCOLI:.*$/m, line => line + '\nROUTING: ' + cls);
  return out;
}
function event(prompt = brief, type = 'Agent', cls) { return { tool_name: type, tool_input: { subagent_type: 'ricerca-haiku', prompt: ready(prompt, cls) } }; }
// Progetto di prova con policy e agent del kit (obbligatori per validate).
function kitFiles(root) {
  fs.cpSync(path.join(kit, '.claude', 'agents'), path.join(root, '.claude', 'agents'), { recursive: true, dereference: true });
  fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
  fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(root, '.claude', 'routing', 'policy.json'));
  return root;
}
function project(t) { return kitFiles(temporary(t)); }
// Run ICM minimo (fase a senza dipendenze) per le deleghe di scrittura.
function icmFiles(root, outputs = ['out-a.txt']) {
  for (const [n, v] of Object.entries({ 'input.txt': 'a', 'contract-a.md': 'A', 'out-a.txt': 'A' })) write(root, n, v);
  write(root, '.icm/task/run.json', JSON.stringify({ version: 1, runId: 'test-w', stages: [
    { id: 'a', contract: 'contract-a.md', inputs: ['input.txt'], outputs, dependsOn: [], verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] } },
  ] }));
  return root;
}
const icmInput = '\nICM_RUN: .icm/task/run.json\nICM_STAGE: a';
function fixture(t) {
  const root = temporary(t);
  for (const [n,v] of Object.entries({ 'input.txt':'a', 'contract-a.md':'A', 'contract-b.md':'B', 'out-a.txt':'A', 'out-b.txt':'B', 'verify.cjs':'process.exit(0)' })) write(root,n,v);
  const data = { version:1,runId:'test-001',stages:[
    {id:'a',contract:'contract-a.md',inputs:['input.txt','verify.cjs'],outputs:['out-a.txt'],dependsOn:[],verify:{command:process.execPath,args:['verify.cjs']}},
    {id:'b',contract:'contract-b.md',inputs:['out-a.txt'],outputs:['out-b.txt'],dependsOn:['a'],verify:{command:process.execPath,args:['-e','process.exit(0)']}}
  ]};
  const save = () => write(root,'.icm/task/run.json',JSON.stringify(data)); save();
  return {root,data,save,run:()=>loadRun(root,'.icm/task/run.json')};
}
test('brief corretto e CRLF',()=>{ assert.equal(parseBrief(brief).INPUT,'nessuno');assert.equal(parseBrief(brief.replaceAll('\n','\r\n')).INPUT,'nessuno'); });
for (const label of ['TODO','TBD','...','<da compilare>','N/A']) test('rifiuta placeholder '+label,()=>assert.throws(()=>parseBrief(brief.replace('trova il chiamante',label))));
test('rifiuta campo mancante',()=>assert.throws(()=>parseBrief(brief.replace('FATTI: errore riproducibile\n',''))));
test('rifiuta duplicato reale',()=>assert.throws(()=>parseBrief(brief+'\nINPUT: doppio')));
test('rifiuta ordine errato',()=>assert.throws(()=>parseBrief(brief.replace('INPUT:','USCITA:'))));
test('rifiuta vuoto e nessuno obbligatorio',()=>{for(const v of ['', 'nessuno'])assert.throws(()=>parseBrief(brief.replace('trova il chiamante',v)));});
test('etichette dentro fence conservate',()=>{const b=brief.replace('errore riproducibile','stringa esatta\n```text\nUSCITA: abc\nOBIETTIVO: xyz\n```');assert.match(parseBrief(b).FATTI,/USCITA: abc/);});
test('fence annidati con lunghezza diversa',()=>{const b=brief.replace('errore riproducibile','esempio\n````md\n```text\nUSCITA: abc\n```\n````');assert.match(parseBrief(b).FATTI,/USCITA/);});
test('fence tilde e righe indentate',()=>{assert.doesNotThrow(()=>parseBrief(brief.replace('errore riproducibile','esempio\n~~~\nUSCITA: abc\n~~~\n    INPUT: letterale')));});
test('fence aperto rifiutato',()=>assert.throws(()=>parseBrief(brief+'\n```')));
test('metadata citati non attivi',()=>assert.deepEqual(inputMetadata('```\nICM_RUN: missing\n```'),{}));
test('metadata duplicati rifiutati',()=>assert.throws(()=>inputMetadata('ICM_RUN: a\nICM_RUN: b')));
test('file esistente con spazi e unicode',t=>{const r=project(t);write(r,'dati è/a b.txt','ok');assert.doesNotThrow(()=>validate(event(brief.replace('INPUT: nessuno','INPUT: dati\nINPUT_FILES: ["dati è/a b.txt"]')),r));});
test('file assente e path esterno rifiutati',t=>{const r=temporary(t);for(const p of ['missing.txt','../outside'])assert.throws(()=>validate(event(brief.replace('INPUT: nessuno','INPUT: dati\nINPUT_FILES: '+JSON.stringify([p]))),r));});
test('INPUT_FILES schema errato rifiutato',t=>{const r=temporary(t);assert.throws(()=>validate(event(brief.replace('INPUT: nessuno','INPUT: dati\nINPUT_FILES: {}')),r));});
test('stesso controllo ogni modello e depth',t=>{const r=project(t);for(const model of ['haiku','sonnet','opus']){const e=event();e.agent_id='nested';e.tool_input.model=model;e.tool_input.prompt=e.tool_input.prompt.replace('ROUTING: ricerca','ROUTING: ricerca\nESCALATION: tentativo haiku fallito, nuova evidenza');validate(e,r);assert.throws(()=>validate({...e,tool_input:{...e.tool_input,prompt:'TODO'}},r));}});
test('Task validato, altri tool fuori scope',t=>{const r=project(t);validate(event(brief,'Task'),r);validate(event('x','Bash'),r);assert.throws(()=>validate(event('x','Task'),r));});
test('worker lettore non riceve capability write',t=>{const r=temporary(t);const e=event(brief.replace('VINCOLI: sola lettura','VINCOLI: modifica src/x\nCAPABILITY: write'));e.tool_input.subagent_type='ricerca-haiku';assert.throws(()=>validate(e,r));});
test('stdin malformato negato con JSON valido',()=>{const p=spawnSync(process.execPath,[path.join(kit,'.claude/hooks/validate-agent-brief.cjs')],{input:'{broken',encoding:'utf8'});assert.equal(JSON.parse(p.stdout).hookSpecificOutput.permissionDecision,'deny');});
test('SubagentStart propaga la procedura',()=>{const p=spawnSync(process.execPath,[path.join(kit,'.claude/hooks/delegation-context.cjs')],{input:JSON.stringify({hook_event_name:'SubagentStart'}),encoding:'utf8'});assert.match(JSON.parse(p.stdout).hookSpecificOutput.additionalContext,/OBIETTIVO/);});

function fullEccHook(root, script, payload, simulatedPolicy = false) {
  const policyEnv = simulatedPolicy ? { NODE_OPTIONS: '--require=' + path.join(kit, 'tests/helpers/route-policy-preload.cjs'), CARONTE_TEST_POLICY_EFFECTS: 'host.apply,Bash,Skill,Edit' } : {};
  const result = spawnSync(process.execPath, [path.join(kit, '.claude/hooks', script + '.cjs')], {
    cwd: root, env: { ...process.env, CLAUDE_PROJECT_DIR: root, CARONTE_ECC_FULL: '1', ...policyEnv },
    input: JSON.stringify(payload), encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout && JSON.parse(result.stdout).hookSpecificOutput;
}

const eccBrief = (extra = '', constraints = '') => brief.replace('INPUT: nessuno', 'INPUT: nessuno\nECC_QUERY: zzqq wwvv' + extra).replace('VINCOLI: sola lettura', 'VINCOLI: sola lettura\nROUTING: ricerca' + constraints);
test('ECC completo lascia funzionare i profili nativi, le loro sotto-deleghe generiche e il tool Skill', t => {
  // Solo policy: host simulato; nessun tool viene eseguito.
  const policyHook = (root, script, payload) => fullEccHook(root, script, payload, true);
  const root = project(t);
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  const native = { agent_id: 'native', agent_type: 'ecc:tdd-guide', session_id: 'session' };
  const task = { tool_name: 'Agent', tool_input: { subagent_type: native.agent_type, prompt: 'Review the failing test.' } };
  // Il thread principale non può aggirare il validatore con un prompt libero verso un profilo non del kit.
  assert.match(policyHook(root, 'validate-agent-brief', task).permissionDecisionReason, /Inizia con OBIETTIVO:/);
  assert.match(policyHook(root, 'validate-agent-brief', {
    ...task, tool_input: { ...task.tool_input, prompt: eccBrief() },
  }).permissionDecisionReason, /ECC_TOOLS/);
  assert.match(policyHook(root, 'validate-agent-brief', {
    ...task, tool_input: { ...task.tool_input, prompt: eccBrief('\nECC_TOOLS: ecc:tdd-workflow') },
  }).permissionDecisionReason, /array JSON/);
  // Un agent ECC nativo può delegare con prompt libero.
  assert.equal(policyHook(root, 'validate-agent-brief', {
    ...native, ...task, tool_input: { subagent_type: 'general-purpose', prompt: 'Read the test output.' },
  }), '');
  assert.equal(policyHook(root, 'validate-agent-brief', {
    ...native, ...task, tool_input: { subagent_type: 'ecc:code-reviewer', prompt: 'Read the test output.' },
  }), '');
  assert.equal(policyHook(root, 'delegation-context', { ...native, hook_event_name: 'SubagentStart' }), '');
  assert.equal(policyHook(root, 'enforce-worker', {
    ...native, tool_name: 'Bash', tool_input: { command: 'npm test' },
  }), '');
  assert.equal(policyHook(root, 'enforce-worker', {
    ...native, tool_name: 'Skill', tool_input: { skill: 'ecc:tdd-workflow' },
  }), '');
  const kitTask = { ...task, tool_input: { ...task.tool_input, subagent_type: 'ecc-tdd-guide' } };
  assert.equal(policyHook(root, 'validate-agent-brief', kitTask).permissionDecision, 'deny');
  assert.match(policyHook(root, 'validate-agent-brief', { ...kitTask, ...native, agent_type: 'ecc-tdd-guide' }).permissionDecisionReason, /OBIETTIVO|profilo Caronte/);
  assert.equal(policyHook(root, 'enforce-worker', {
    ...native, agent_type: 'ecc-tdd-guide', tool_name: 'Bash', tool_input: { command: 'npm test' },
  }).permissionDecision, 'deny');
});

test('ECC completo conserva i limiti di un piano Caronte anche con un profilo del plugin', t => {
  // La fixture simula l'host e non effettua Edit o esecuzione di tool.
  const policyHook = (root, script, payload) => fullEccHook(root, script, payload, true);
  const { root } = gitRepo(t);
  icmFiles(root, ['app.txt']);
  const manifest = path.join(root, '.icm/task/run.json');
  const run = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  run.stages[0].class = 'regressione';
  // Il task formale deve vincolare lo stesso profilo ECC richiesto dal worker.
  run.stages[0].profile = 'ecc:tdd-guide';
  fs.writeFileSync(manifest, JSON.stringify(run));
  write(root, 'app.txt', 'hello');
  const { plan } = require('../.claude/routing/delivery.cjs');
  const type = 'ecc:tdd-guide';
  const planned = plan(root, { profile: type, files: ['app.txt'], tests: [], noTestsReason: 'Modifica di testo.' });
  const prompt = brief.replace('INPUT: nessuno', 'INPUT: nessuno\nECC_QUERY: zzqq wwvv\nECC_TOOLS: []\nRIUSO: nessuno: nessuna funzione nuova' + icmInput).replace('VINCOLI: sola lettura', 'VINCOLI: solo app.txt\nROUTING: regressione\nCAPABILITY: write\nREVIEW_ID: ' + planned.id);
  const decision = policyHook(root, 'validate-agent-brief', {
    tool_name: 'Agent', tool_input: { subagent_type: type, model: 'sonnet', prompt }, session_id: 'session',
  });
  assert.equal(decision, '', decision && decision.permissionDecisionReason);
  const agent = { agent_id: 'managed', agent_type: type, session_id: 'session' };
  assert.match(policyHook(root, 'delegation-context', { ...agent, hook_event_name: 'SubagentStart' }).additionalContext, /REVIEW_ID/);
  assert.equal(policyHook(root, 'enforce-worker', { ...agent, tool_name: 'Edit', tool_input: { file_path: 'app.txt' } }), '');
  assert.equal(policyHook(root, 'enforce-worker', { ...agent, tool_name: 'Edit', tool_input: { file_path: 'other.txt' } }).permissionDecision, 'deny');
  const sub = policyHook(root, 'validate-agent-brief', {
    ...agent, tool_name: 'Agent', tool_input: { subagent_type: 'general-purpose', prompt: 'Edit the file.' },
  });
  assert.equal(sub.permissionDecision, 'deny');
  assert.match(sub.permissionDecisionReason, /profilo Caronte per una sotto-delega gestita dal kit/);
});

test('l’installer mantiene plugin, hook e preferenza fork quando si sceglie ECC completo', t => {
  const root = temporary(t);
  const localSettings = '.claude/settings.local.json';
  const eccHook = { matcher: 'Bash', hooks: [{ type: 'command', command: 'ecc-hook' }] };
  write(root, localSettings, JSON.stringify({
    enabledPlugins: { 'ecc@ecc': true },
    env: { ECC_HOOK_PROFILE: 'strict', CLAUDE_CODE_FORK_SUBAGENT: '1' },
    hooks: { PreToolUse: [eccHook] },
  }));
  assert.equal(install(root, false, null, true).eccFull, true);
  const config = JSON.parse(fs.readFileSync(path.join(root, localSettings), 'utf8'));
  assert.deepEqual(config.enabledPlugins, { 'ecc@ecc': true });
  assert.deepEqual(config.env, { ECC_HOOK_PROFILE: 'strict', CLAUDE_CODE_FORK_SUBAGENT: '1', CARONTE_ECC_FULL: '1', ...require('../.claude/routing/caronte-home.cjs').caronteEnv(fs.realpathSync(root)) });
  assert.deepEqual(config.hooks.PreToolUse[0], eccHook);
  assert.deepEqual(install(root).changed, []);
});

test('install-project plans the full ECC and Headroom checkouts and preserves an existing ECC registration', t => {
  const root = temporary(t);
  const user = temporary(t);
  write(user, 'homedir.cjs', 'require("node:os").homedir = () => __dirname;');
  const command = process.platform === 'win32' ? 'headroom.exe' : 'headroom';
  const directories = (process.env.PATH || '').split(path.delimiter);
  const env = {
    ...process.env, CLAUDE_CONFIG_DIR: path.join(root, 'claude-user'),
    PATH: directories.filter(dir => !fs.existsSync(path.join(dir.replace(/^"(.*)"$/, '$1'), command))).join(path.delimiter),
  };
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  function dryRun() {
    const result = spawnSync(process.execPath, ['--require', path.join(user, 'homedir.cjs'),
      path.join(kit, 'caronte.cjs'), 'install-project', '--dry-run'],
      { cwd: root, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    return JSON.parse(result.stdout);
  }
  const planned = dryRun();
  const checkout = '.claude/skills/ecc';
  assert.equal(planned.ecc.status, 'planned');
  assert.equal(planned.ecc.plugin, 'ecc@skills-dir');
  assert.equal(planned.ecc.runtime, 'planned');
  assert.ok(planned.changed.includes(checkout));
  assert.equal(planned.headroom.status, 'planned');
  assert.equal(planned.headroom.runtime, 'planned');
  assert.ok(planned.changed.includes('.caronte/.headroom'));
  assert.deepEqual(fs.readdirSync(root), ['.git']);
  write(root, '.claude/settings.json', JSON.stringify({ enabledPlugins: { 'ecc@ecc': true } }));
  assert.equal(dryRun().ecc.plugin, 'ecc@ecc');
  assert.equal(fs.existsSync(path.join(root, checkout)), false);
});

test('a working Headroom environment is reused even if its version differs from the fresh install', t => {
  if (stubBlocked(t)) return;
  const { setupHeadroom } = require('../headroom-setup.cjs');
  const root = temporary(t);
  const bin = path.join(root, '.caronte/.headroom/.venv', win ? 'Scripts' : 'bin');
  executable(path.join(bin, 'python' + exeSuffix), '#!/bin/sh\ncase "$*" in *importlib.metadata*) echo 0.45.0;; *) exit 12;; esac\n',
    "if (process.argv.slice(2).join(' ').includes('importlib.metadata')) console.log('0.45.0'); else process.exitCode = 12;");
  executable(path.join(bin, 'headroom' + exeSuffix), '#!/bin/sh\ntest "$1" = --version\n',
    "process.exitCode = process.argv[2] === '--version' ? 0 : 1;");
  const plan = { report: { runtime: 'planned', version: '0.44.0' } };
  setupHeadroom(root, plan, false);
  assert.equal(plan.report.runtime, 'present');
  assert.equal(plan.report.version, '0.45.0');
});

test('install-project skips the Headroom checkout when the CLI is already on PATH', t => {
  if (stubBlocked(t)) return;
  const root = temporary(t);
  const headroom = executable(path.join(root, 'bin', 'headroom' + exeSuffix),
    '#!/bin/sh\ncase "$*" in\n--version) echo "headroom, version 0.45.0";;\n"wrap claude --help") echo "Usage: headroom wrap claude";;\n*) exit 12;;\nesac\n',
    "const a = process.argv.slice(2).join(' ');\nif (a === '--version') console.log('headroom, version 0.45.0');\nelse if (a === 'wrap claude --help') console.log('Usage: headroom wrap claude');\nelse process.exitCode = 12;");
  const env = {
    ...process.env, PATH: path.dirname(headroom) + path.delimiter + process.env.PATH,
    CLAUDE_CONFIG_DIR: path.join(root, 'claude-user'),
  };
  const result = spawnSync(process.execPath, [path.join(kit, 'caronte.cjs'), 'install-project', '--dry-run'], {
    cwd: root, env, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  const { changed, headroom: report } = JSON.parse(result.stdout);
  assert.deepEqual(report, { executable: headroom, version: '0.45.0', status: 'external', runtime: 'present' });
  assert.ok(!changed.includes('.caronte/.headroom'));

  const python = executable(path.join(root, 'uv tools', 'headroom-ai', win ? 'Scripts' : 'bin', 'python' + exeSuffix),
    '#!/bin/sh\ntest "$1 $2" = "-I -c" || exit 13\nshift 3\nexec ' + JSON.stringify(headroom) + ' "$@"\n',
    "const a = process.argv.slice(2);\nif (a[0] !== '-I' || a[1] !== '-c') process.exit(13);\n" +
    'process.exitCode = require("node:child_process").spawnSync(' + JSON.stringify(headroom) + ", a.slice(3), { stdio: 'inherit' }).status;");
  const viaPython = spawnSync(process.execPath, [path.join(kit, 'caronte.cjs'), 'install-project', '--dry-run', '--headroom-python'], {
    cwd: root, env: { ...env, UV_TOOL_DIR: path.join(root, 'uv tools') }, encoding: 'utf8',
  });
  assert.equal(viaPython.status, 0, viaPython.stderr);
  const pythonPlan = JSON.parse(viaPython.stdout);
  assert.deepEqual(pythonPlan.headroom, { ...report, executable: python, launcher: 'python' });
  assert.ok(!pythonPlan.changed.includes('.caronte/.headroom'));
});

test('Headroom in the user bin is selected automatically, and a blocked copy does not trigger another download', t => {
  if (stubBlocked(t)) return;
  const root = temporary(t);
  const user = temporary(t);
  const userHeadroom = executable(path.join(user, '.local', 'bin', 'headroom' + exeSuffix),
    '#!/bin/sh\nif [ "$1" = --version ]; then echo "Headroom v0.45.0" >&2; else echo "Help"; fi\n',
    "if (process.argv[2] === '--version') console.error('Headroom v0.45.0'); else console.log('Help');");
  const script = [
    'require("node:os").homedir = () => process.argv[2];',
    'console.log(JSON.stringify(require(process.argv[1]).planHeadroom(process.cwd()).report));',
  ].join('\n');
  function report() {
    const result = spawnSync(process.execPath, ['-e', script, path.join(kit, 'headroom-setup.cjs'), user], {
      cwd: root, encoding: 'utf8', env: { ...process.env, PATH: '' },
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  assert.deepEqual(report(), { executable: userHeadroom, version: '0.45.0', status: 'external', runtime: 'present' });
  if (win) fs.writeFileSync(userHeadroom, 'not executable'); // Windows reports an unrunnable .exe as UNKNOWN/EFTYPE.
  else fs.chmodSync(userHeadroom, 0o644);
  assert.equal(report().runtime, 'unavailable');
  assert.deepEqual(fs.readdirSync(root), []);
});

test('caronte start launches Headroom directly and forwards Claude options', t => {
  if (stubBlocked(t)) return;
  const root = temporary(t);
  const fixtureLines = [
    '#!/usr/bin/env node',
    'require("node:fs").appendFileSync("headroom-invocations", JSON.stringify(process.argv.slice(2)) + "\\n");',
    'const args = process.argv.slice(2);',
    'console.log(JSON.stringify({ args, memory: process.env.HEADROOM_CODE_MEMORY }));',
    'process.exitCode = 23;',
    '',
  ];
  const fixtureExecutable = file => executable(file, fixtureLines.join('\n'), fixtureLines.slice(1).join('\n'));
  const headroomFile = fixtureExecutable(path.join(root, 'tools with spaces', 'headroom' + exeSuffix));
  write(root, '.claude/settings.local.json', JSON.stringify({ env: { CARONTE_HEADROOM_PATH: headroomFile } }));
  const options = ['--verbose', '--resume', 'session id'];
  function start(args, selected = headroomFile, status = 23, expectedArgs = ['wrap', 'claude', ...args], helpArgs = ['wrap', 'claude', '--help']) {
    const invocationsFile = path.join(root, 'headroom-invocations');
    fs.rmSync(invocationsFile, { force: true });
    const result = spawnSync(process.execPath, [path.join(kit, 'caronte.cjs'), 'start', ...args], {
      cwd: root, encoding: 'utf8', env: {
        ...process.env, HEADROOM_CODE_MEMORY: 'serena',
        PATH: path.dirname(headroomFile) + path.delimiter + process.env.PATH,
        UV_TOOL_DIR: path.join(root, 'uv tools'),
      },
    });
    assert.equal(result.status, status, result.stderr);
    assert.ok(result.stderr.includes('da ' + selected), result.stderr);
    if (status === 23) {
      // Le sonde di versione (--version, python -P -c) precedono aiuto e avvio: si contano a parte.
      const isProbe = args => args[0] === '-P' || (args.length === 1 && args[0] === '--version');
      const calls = fs.readFileSync(invocationsFile, 'utf8').trim().split('\n').map(line => JSON.parse(line));
      // Con uv le sonde non ci sono.
      assert.ok(calls.slice(-2).every(args => !isProbe(args)), 'le sonde precedono l’avvio');
      assert.deepEqual(calls.filter(args => !isProbe(args)), [helpArgs, expectedArgs]);
    } else {
      assert.equal(fs.existsSync(invocationsFile), false);
    }
    return result;
  }
  assert.deepEqual(JSON.parse(start(options).stdout), { args: ['wrap', 'claude', ...options], memory: 'none' });
  const optedIn = ['--code-memory=serena', ...options];
  assert.deepEqual(JSON.parse(start(optedIn).stdout), { args: ['wrap', 'claude', ...optedIn], memory: 'serena' });
  const blocked = path.join(root, 'unavailable', 'headroom' + exeSuffix);
  write(root, 'unavailable/headroom' + exeSuffix, 'not executable');
  if (!win) fs.chmodSync(blocked, 0o644);
  write(root, '.claude/settings.local.json', JSON.stringify({ env: { CARONTE_HEADROOM_PATH: blocked } }));
  const failed = start(options, blocked, 1);
  assert.match(failed.stderr, win ? /(?:UNKNOWN|EFTYPE|EPERM)/ : /Avvio di Headroom fallito: .*EACCES/);
  const pythonArgs = ['-I', '-c', 'from headroom.cli import main; main()', 'wrap', 'claude', ...options];
  const pythonHelp = ['-I', '-c', 'from headroom.cli import main; main()', 'wrap', 'claude', '--help'];
  const python = start([`--headroom-python=${headroomFile}`, ...options], headroomFile, 23, pythonArgs, pythonHelp);
  assert.match(python.stderr, /Avvio Headroom tramite Python/);
  assert.deepEqual(JSON.parse(python.stdout), { args: pythonArgs, memory: 'none' });
  const uvPython = fixtureExecutable(path.join(root, 'uv tools', 'headroom-ai', win ? 'Scripts' : 'bin', 'python' + exeSuffix));
  const detected = start(['--headroom-python', ...options], uvPython, 23, pythonArgs, pythonHelp);
  assert.deepEqual(JSON.parse(detected.stdout), { args: pythonArgs, memory: 'none' });
  fs.rmSync(blocked);
  const fallback = start(options);
  assert.deepEqual(JSON.parse(fallback.stdout), { args: ['wrap', 'claude', ...options], memory: 'none' });
});

test('l’aggiornamento ignora i settings locali del clone di Caronte', t => {
  const source = temporary(t);
  const target = temporary(t);
  const settingsFile = '.claude/settings.local.json';
  copyKitFiles(kit, source, [
    '.claude', 'CLAUDE.md', 'install.cjs', 'previous-files.json', 'rtk-setup.cjs', 'rtk-permissions.cjs',
    'ecc-setup.cjs', 'headroom-setup.cjs', 'fsr-setup.cjs', 'repository-setup.cjs', 'terminal-ui.cjs',
    'ptc-mcp.cjs', 'mcp-register.cjs',
  ]);
  const sourceSettings = JSON.stringify({ model: 'source-model', env: { SOURCE_ONLY: '1' } });
  const projectSettings = {
    model: 'project-model',
    enabledPlugins: { 'ecc@ecc': true },
    env: { ANTHROPIC_BASE_URL: 'http://localhost:8787' },
    permissions: { allow: ['Read'] },
  };
  const targetSettings = JSON.stringify(projectSettings);
  write(source, settingsFile, sourceSettings);
  write(target, settingsFile, targetSettings);
  const update = require(path.join(source, 'install.cjs')).install;

  const preview = update(target, true, null, true);
  assert.equal(preview.eccFull, true);
  assert.equal(preview.changed.filter(file => file === settingsFile).length, 1);
  assert.equal(fs.readFileSync(path.join(target, settingsFile), 'utf8'), targetSettings);

  const result = update(target, false, null, true);
  const settings = JSON.parse(fs.readFileSync(path.join(target, settingsFile), 'utf8'));
  assert.equal(settings.model, projectSettings.model);
  assert.deepEqual(settings.permissions.allow, [...projectSettings.permissions.allow, ...CARONTE_ALLOW, 'mcp__ptc__ptc_run', 'mcp__ptc__ptc_validate']);
  assert.ok(settings.permissions.ask.includes('Bash(node .claude/routing/delivery.cjs apply:*)'));
  assert.deepEqual(settings.enabledPlugins, projectSettings.enabledPlugins);
  assert.deepEqual(settings.env, { ...projectSettings.env, CARONTE_ECC_FULL: '1', ...require('../.claude/routing/caronte-home.cjs').caronteEnv(fs.realpathSync(target)) });
  assert.equal(fs.readFileSync(path.join(target, result.backup, settingsFile), 'utf8'), targetSettings);
  assert.equal(fs.readFileSync(path.join(source, settingsFile), 'utf8'), sourceSettings);
  assert.deepEqual(update(target, true, null, true).changed, []);
});

// Copia di file del kit in una fixture.
function copyKitFiles(from, to, files) {
  for (const file of files) {
    const dest = path.join(to, file);
    fs.cpSync(path.join(from, file), dest, { recursive: true, dereference: true });
    detach(dest);
  }
}
// Alcune versioni di Node lasciano symlink annidati in cpSync: li sostituisce con una copia del bersaglio.
function detach(entry) {
  if (fs.lstatSync(entry).isSymbolicLink()) {
    const target = fs.realpathSync(entry);
    fs.unlinkSync(entry);
    fs.cpSync(target, entry, { recursive: true, dereference: true });
  }
  if (fs.lstatSync(entry).isDirectory()) for (const name of fs.readdirSync(entry)) detach(path.join(entry, name));
}

test('la copia del kit non segue i symlink annidati verso il file reale', t => {
  const from = temporary(t);
  const to = temporary(t);
  const real = path.join(temporary(t), 'real-settings.json');
  fs.writeFileSync(real, 'originale');
  write(from, '.claude/agents/a.md', 'a');
  try { fs.symlinkSync(real, path.join(from, '.claude', 'settings.local.json')); } catch (error) { return t.skip('symlinkSync non consentito: ' + error.code); }
  copyKitFiles(from, to, ['.claude']);
  write(to, '.claude/settings.local.json', 'modificato');
  assert.equal(fs.readFileSync(real, 'utf8'), 'originale');
});

test('fase successiva bloccata prima del check',t=>{const f=fixture(t);assert.throws(()=>gate(f.run(),'b'));});
test('ripresa ICM mostra evidenza, cambiamento e prossimo passo senza attribuire la causa',t=>{
  const f=fixture(t); f.data.objective='Trova e correggi il difetto'; f.data.stages[0].objective='Analisi'; f.save();
  let report=status(f.run());
  assert.equal(report.objective,'Trova e correggi il difetto');
  assert.equal(report.lastValidEvidence,null);
  assert.deepEqual(report.stages[0].changedInputs,null);
  assert.equal(report.stages[0].changeAttribution,'unavailable');
  check(f.run(),'a'); report=status(f.run());
  assert.equal(report.lastValidEvidence.stage,'a');
  assert.equal(report.stages[0].evidence.current,true);
  write(f.root,'input.txt','changed'); report=status(f.run());
  assert.equal(report.next,'a');
  assert.deepEqual(report.observedChange,['input.txt']);
  assert.match(report.nextStep,/rileggi contratto e input/);
  fs.unlinkSync(path.join(f.root, 'input.txt'));
  assert.deepEqual(status(f.run()).observedChange, ['input.txt']);
});
test('due fasi e ripresa in nuovo processo',t=>{const f=fixture(t);check(f.run(),'a');gate(f.run(),'b');check(f.run(),'b');const p=spawnSync(process.execPath,[path.join(kit,'.claude/routing/icm.cjs'),'status','.icm/task/run.json'],{cwd:f.root,env:{...process.env,CLAUDE_PROJECT_DIR:f.root},encoding:'utf8'});assert.equal(p.status,0);assert.equal(JSON.parse(p.stdout).next,null);});
for(const file of ['input.txt','contract-a.md','out-a.txt','verify.cjs'])test('invalida input/contratto/output '+file,t=>{const f=fixture(t);check(f.run(),'a');check(f.run(),'b');write(f.root,file,'changed');assert.equal(valid(f.run(),'a').ok,false);assert.equal(valid(f.run(),'b').ok,false);assert.throws(()=>gate(f.run(),'b'));});
test('cambio comando invalida',t=>{const f=fixture(t);check(f.run(),'a');f.data.stages[0].verify.args=['-e','process.exit(0)'];f.save();assert.equal(valid(f.run(),'a').ok,false);});
test('test fallito elimina vecchio pass',t=>{const f=fixture(t);check(f.run(),'a');write(f.root,'verify.cjs','process.exit(7)');assert.throws(()=>check(f.run(),'a'));assert.equal(valid(f.run(),'a').ok,false);assert.match(fs.readFileSync(path.join(f.run().stateDir,'a-check.md'),'utf8'),/^fail:/);});
test('output mancante non puo passare',t=>{const f=fixture(t);fs.unlinkSync(path.join(f.root,'out-a.txt'));assert.throws(()=>check(f.run(),'a'));});
test('input assente blocca gate',t=>{const f=fixture(t);fs.unlinkSync(path.join(f.root,'input.txt'));assert.throws(()=>gate(f.run(),'a'));});
test('input cambiato dal verificatore rifiutato',t=>{const f=fixture(t);write(f.root,'verify.cjs',"require('node:fs').writeFileSync('input.txt','b')");assert.throws(()=>check(f.run(),'a'),/Input modificati/);});
test('timeout registrato come fallimento',t=>{const f=fixture(t);f.data.stages[0].verify={command:process.execPath,args:['-e','setTimeout(()=>{},10000)'],timeoutMs:30};f.save();assert.throws(()=>check(f.run(),'a'));assert.equal(valid(f.run(),'a').ok,false);});
test('dipendenze cicliche rifiutate',t=>{const f=fixture(t);f.data.stages[0].dependsOn=['b'];f.save();assert.throws(f.run);});
test('ricevuta corrotta non accettata',t=>{const f=fixture(t);check(f.run(),'a');write(f.run().stateDir,'a.json','{}');assert.equal(valid(f.run(),'a').ok,false);});
test('hook ICM blocca dipendenza obsoleta',t=>{const f=fixture(t);kitFiles(f.root);const e=event(brief.replace('INPUT: nessuno','INPUT: contratto\nICM_RUN: .icm/task/run.json\nICM_STAGE: b'));assert.throws(()=>validate(e,f.root));check(f.run(),'a');validate(e,f.root);write(f.root,'input.txt','new');assert.throws(()=>validate(e,f.root));});
test('metadata ICM incompleti rifiutati',t=>{const f=fixture(t);assert.throws(()=>validate(event(brief.replace('INPUT: nessuno','INPUT: dati\nICM_RUN: .icm/task/run.json')),f.root));});
test('installazione conserva proxy e hook, ripetibile',t=>{const r=temporary(t);write(r,'CLAUDE.md','# Regole aziendali\nMantieni naming.\n');write(r,'.claude/settings.local.json',JSON.stringify({model:'custom-model',env:{ANTHROPIC_BASE_URL:'http://localhost:8787'},hooks:{PreToolUse:[{matcher:'Bash',hooks:[{type:'command',command:'ecc-check'}]}]}}));install(r);const s=JSON.parse(fs.readFileSync(path.join(r,'.claude/settings.local.json')));assert.equal(s.env.ANTHROPIC_BASE_URL,'http://localhost:8787');assert.equal(s.model,'custom-model');assert.equal(s.hooks.PreToolUse[0].hooks[0].command,'ecc-check');assert.match(fs.readFileSync(path.join(r,'CLAUDE.md'),'utf8'),/Regole aziendali/);assert.equal(install(r).changed.length,0);});
test('startup distingue configurazione GateGuard, opt-out, hook RTK autonomo e stato indeterminato', t => {
  const root = temporary(t), user = temporary(t), gate = path.join(root, 'gateguard-fact-force.js');
  write(root, 'gateguard-fact-force.js', '');
  const env = { CLAUDE_CONFIG_DIR: user };
  assert.equal(gateGuardStatus(root, env), 'non configurato');
  const settingsWith = args => JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{
    type: 'command', command: 'node', args,
  }] }] } });
  write(root, '.claude/settings.local.json', settingsWith(['${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs', gate]));
  assert.equal(gateGuardStatus(root, env), 'configurato');
  assert.equal(gateGuardStatus(root, { ...env, ECC_GATEGUARD: 'off' }), 'disattivato nell’ambiente');
  write(user, 'settings.json', JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{
    type: 'command', command: 'rtk', args: ['hook', 'claude'],
  }] }] } }));
  assert.equal(gateGuardStatus(root, env), 'configurato; hook RTK autonomo presente: esegui caronte update o caronte install-project per toglierlo');
  fs.rmSync(path.join(user, 'settings.json'));
  write(root, '.claude/settings.local.json', settingsWith(['${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs', path.join(root, 'assente', 'gateguard-fact-force.js')]));
  assert.equal(gateGuardStatus(root, env), 'indeterminato: modulo non trovato');
  write(root, '.claude/settings.local.json', '{"hooks":{"PreToolUse":"x"}}');
  assert.equal(gateGuardStatus(root, env), 'indeterminato: hook PreToolUse non valido');
  write(root, '.claude/settings.local.json', '{bad');
  assert.equal(gateGuardStatus(root, env), 'indeterminato: settings non leggibili');
});
test('dry run senza modifiche',t=>{const r=temporary(t);assert.ok(install(r,true).changed.length);assert.deepEqual(fs.readdirSync(r),[]);});
test('conflitto personalizzato non sovrascritto',t=>{const r=temporary(t);write(r,'.claude/agents/ricerca-haiku.md','personalizzato');assert.throws(()=>install(r),/Conflitto/);assert.equal(fs.readFileSync(path.join(r,'.claude/agents/ricerca-haiku.md'),'utf8'),'personalizzato');assert.equal(fs.existsSync(path.join(r,'CLAUDE.md')),false);});
test('comandi utente restano nel coordinatore',()=>{for(const n of ['indaga','decisione','implementa']){const s=fs.readFileSync(path.join(kit,'.claude/skills',n,'SKILL.md'),'utf8');assert.doesNotMatch(s,/^context: fork/m);assert.match(s,/tramite Agent/);}});
test('worker di sviluppo ha scrittura e test',()=>{for(const n of ['haiku','sonnet'])assert.match(fs.readFileSync(path.join(kit,'.claude/agents','implementazione-'+n+'.md'),'utf8'),/tools:.*Edit, Write, Bash/);});
test('CAPABILITY citata in codice non cambia il tipo',t=>{const r=project(t);const e=event(brief.replace('VINCOLI: sola lettura','VINCOLI: sola lettura, cerca questa stringa\n```\nCAPABILITY: write\n```'));e.tool_input.subagent_type='ricerca-haiku';validate(e,r);});
test('upgrade kit precedente e deduplica scope hook',t=>{const r=temporary(t);const previous=JSON.parse(fs.readFileSync(path.join(kit,'previous-files.json')));write(r,'CLAUDE.md','# Regole locali\n\n'+previous.claude);const old=fs.readFileSync(path.join(__dirname,'fixtures/previous-hook.cjs'),'utf8');write(r,'.claude/hooks/validate-agent-brief.cjs',old);write(r,'.claude/settings.json',JSON.stringify({permissions:{allow:['Read']},hooks:{PreToolUse:[{matcher:'Agent',hooks:[{type:'command',command:'node',args:['${CLAUDE_PROJECT_DIR}/.claude/hooks/validate-agent-brief.cjs']}]},{matcher:'Bash',hooks:[{type:'command',command:'ecc-check'}]}]}}));install(r);const project=JSON.parse(fs.readFileSync(path.join(r,'.claude/settings.json')));assert.equal(project.hooks.PreToolUse.length,1);assert.equal(project.hooks.PreToolUse[0].matcher,'Bash');assert.deepEqual(project.permissions.allow,['Read']);assert.match(fs.readFileSync(path.join(r,'CLAUDE.md'),'utf8'),/Regole locali/);assert.equal(install(r).changed.length,0);});
test('an enabled ECC plugin registered for this project is reused without another checkout', t => {
  const root = temporary(t);
  const config = temporary(t);
  const ecc = path.join(config, 'cached-ecc');
  write(ecc, '.claude-plugin/plugin.json', '{"name":"ecc"}');
  write(ecc, 'scripts/hooks/gateguard-fact-force.js', '');
  write(config, 'settings.json', '{"enabledPlugins":{"ecc@ecc":true}}');
  write(config, 'plugins/installed_plugins.json', JSON.stringify({ version: 2, plugins: {
    'ecc@ecc': [{ scope: 'local', projectPath: root, installPath: ecc }],
  } }));
  const result = spawnSync(process.execPath, [path.join(kit, 'caronte.cjs'), 'install-project', '--dry-run'],
    { cwd: root, env: { ...process.env, CLAUDE_CONFIG_DIR: config }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.ecc.status, 'external');
  assert.equal(plan.ecc.path, fs.realpathSync(ecc));
  assert.ok(!plan.changed.includes('.claude/skills/ecc'));
});

test('ECC prepara le dipendenze dal lockfile, ripara una copia esistente e conserva la precedente se npm fallisce', t => {
  const { setupEccRuntime } = require('../ecc-setup.cjs');
  const root = temporary(t);
  fs.mkdirSync(path.join(root, '.git'));
  write(root, 'package.json', '{"dependencies":{"js-yaml":"4.3.2"}}');
  write(root, 'package-lock.json', JSON.stringify({
    packages: { '': { dependencies: { 'js-yaml': '4.3.2' } }, 'node_modules/js-yaml': { version: '4.3.2' } },
  }));
  const dep = 'node_modules/js-yaml/package.json';
  write(root, dep, '{"version":"4.2.0"}');

  assert.throws(() => setupEccRuntime(root, { run: () => ({ status: 1, stderr: 'fixture npm non disponibile' }) }), /fixture npm/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, dep), 'utf8')).version, '4.2.0');
  assert.deepEqual(fs.readdirSync(path.join(root, '.git')), []);

  assert.equal(setupEccRuntime(root, { run(staging) {
    assert.equal(fs.readFileSync(path.join(staging, 'package-lock.json'), 'utf8'),
      fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
    write(staging, dep, '{"version":"4.3.2"}');
    write(staging, 'node_modules/js-yaml/index.js', 'module.exports = {};');
    return { status: 0 };
  } }), true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, dep), 'utf8')).version, '4.3.2');
  assert.equal(setupEccRuntime(root, { run: () => assert.fail('ECC già pronto') }), false);
  assert.deepEqual(fs.readdirSync(path.join(root, '.git')), []);
});

test('installer migra i file gestiti della versione precedente', t => {
  const baseline = 'f4019ea';
  if (spawnSync('git', ['cat-file', '-e', baseline + '^{commit}'], { cwd: kit }).status !== 0) {
    return t.skip('Revisione di partenza assente dal clone');
  }
  const root = temporary(t);
  const managed = ['.claude/hooks/sync-dependencies.cjs', '.claude/routing/CONSEGNA.md',
    '.claude/routing/delivery.cjs', '.claude/routing/ICM.md', '.claude/routing/icm.cjs'];
  for (const name of managed) {
    const old = spawnSync('git', ['show', baseline + ':' + name], { cwd: kit, encoding: 'buffer' });
    assert.equal(old.status, 0, name);
    write(root, name, old.stdout);
  }
  const result = install(root);
  assert.ok(result.changed.includes('.claude/routing/icm.cjs'));
  assert.ok(result.changed.includes('.claude/routing/delivery.cjs'));
  for (const name of managed) assert.deepEqual(fs.readFileSync(path.join(root, name)), fs.readFileSync(path.join(kit, name)));
});
test('lock impedisce verifiche concorrenti',t=>{const f=fixture(t);fs.mkdirSync(f.run().stateDir,{recursive:true});write(f.run().stateDir,'.lock','');assert.throws(()=>check(f.run(),'a'));});
test('routing CLAUDE personalizzato non duplicato',t=>{const r=temporary(t);write(r,'CLAUDE.md','# Routing dei modelli e ICM\nRegole personalizzate\n');assert.throws(()=>install(r),/personalizzato/);assert.equal(fs.existsSync(path.join(r,'.claude/settings.local.json')),false);});

test('installer imposta finestra orchestratore e mantiene le altre impostazioni dei modelli', t => {
  const root = temporary(t);
  write(root, '.claude/settings.local.json', JSON.stringify({
    autoCompactEnabled: false,
    autoCompactWindow: 450000,
    env: { CLAUDE_CODE_FORK_SUBAGENT: '1', ANTHROPIC_BASE_URL: 'http://localhost:8787' },
    modelSettings: { custom: { autoCompactWindow: 500000, effortLevel: 'low' } },
  }));
  const result = install(root);
  const settings = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.local.json'), 'utf8'));
  assert.equal(result.autoCompactWindow, 200000);
  assert.equal(settings.autoCompactEnabled, true);
  assert.equal(settings.autoCompactWindow, 200000);
  assert.deepEqual(settings.modelSettings.custom, { autoCompactWindow: 200000, effortLevel: 'low' });
  assert.deepEqual(settings.env, { CLAUDE_CODE_FORK_SUBAGENT: '0', CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet', ANTHROPIC_BASE_URL: 'http://localhost:8787', ...require('../.claude/routing/caronte-home.cjs').caronteEnv(fs.realpathSync(root)) });
  assert.equal(settings.hooks.PreCompact[0].matcher, 'auto');
  assert.equal(install(root).changed.length, 0);
});

test('installer aggiorna matcher enforce-worker a .* e unisce permissions.ask senza duplicati', t => {
  const root = temporary(t);
  const old = { matcher: '^(Bash|Edit)$', hooks: [{ type: 'command', command: 'node', args: ['${CLAUDE_PROJECT_DIR}/.claude/hooks/enforce-worker.cjs'] }] };
  write(root, '.claude/settings.local.json', JSON.stringify({
    hooks: { PreToolUse: [old] },
    permissions: { allow: ['Bash(ls:*)'], deny: ['Read(.env)'], ask: ['Bash(utente:*)', 'Bash(caronte isolate enable:*)'] },
  }));
  install(root);
  const read = () => JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.local.json'), 'utf8'));
  const s = read();
  const enforce = s.hooks.PreToolUse.filter(e => JSON.stringify(e).includes('enforce-worker.cjs'));
  assert.equal(enforce.length, 1);
  assert.equal(enforce[0].matcher, '.*');
  assert.deepEqual(s.permissions.allow, ['Bash(ls:*)', ...CARONTE_ALLOW, 'mcp__ptc__ptc_run', 'mcp__ptc__ptc_validate']);
  assert.deepEqual(s.permissions.deny, ['Read(.env)']);
  assert.ok(s.permissions.ask.includes('Bash(utente:*)'));
  for (const rule of CARONTE_ASK) assert.ok(s.permissions.ask.includes(rule), rule);
  assert.ok(s.permissions.ask.includes('Bash(node .claude/routing/delivery.cjs apply:*)'));
  assert.equal(s.permissions.ask.length, new Set(s.permissions.ask).size);
  assert.equal(install(root).changed.length, 0);
  assert.deepEqual(read(), s);
});

test('installer segnala un override del wrapper senza cancellarlo', t => {
  const root = temporary(t);
  write(root, '.claude/settings.json', JSON.stringify({ env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300000' } }));
  assert.ok(install(root).checkEnvironmentOverrides.includes('CLAUDE_CODE_AUTO_COMPACT_WINDOW'));
  const projectSettings = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'));
  assert.equal(projectSettings.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, '300000');
});


test('install non dry scrive caronteEnv in settings.local.json e crea .caronte/.gitignore', t => {
  const root = temporary(t);
  const dry = install(root, true);
  assert.equal(dry.caronte, '.caronte');
  assert.equal(fs.existsSync(path.join(root, '.caronte')), false);
  install(root);
  const settings = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.local.json'), 'utf8'));
  const expected = require('../.claude/routing/caronte-home.cjs').caronteEnv(fs.realpathSync(root));
  for (const [key, value] of Object.entries(expected)) assert.equal(settings.env[key], value);
  assert.match(fs.readFileSync(path.join(root, '.caronte', '.gitignore'), 'utf8'), /^\*$/m);
});

test('un hook RTK autonomo del progetto viene tolto e l’installazione riesce con GateGuard', t => {
  const { prepareGateGuard } = require('../rtk-setup.cjs');
  const root = temporary(t);
  const gateGuard = path.join(root, 'gateguard-fact-force.js');
  write(root, 'gateguard-fact-force.js', 'exports.run = input => input;');
  write(root, '.claude/settings.json', JSON.stringify({
    hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'rtk', args: ['hook', 'claude'] }] }] },
  }));
  const result = install(root, false, config => prepareGateGuard({ ...config, gateGuard, env: {} }));
  assert.equal(result.gateGuard.hook, 'configured');
  const project = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'));
  assert.equal(JSON.stringify(project).includes('"rtk"'), false);
  const local = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.local.json'), 'utf8'));
  assert.equal(local.hooks.PreToolUse.filter(group => group.matcher === '^Bash$').length, 1);
});

function gitRepo(t) {
  const root = temporary(t);
  const git = (...args) => {
    const proc = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.equal(proc.status, 0, proc.stderr);
    return proc.stdout;
  };
  git('init', '-q');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  kitFiles(root);
  git('add', '.claude');
  git('commit', '-qm', 'kit');
  return { root, git };
}


test('delegato esegue un solo test impattato, orchestratore verifica il delta Git e mantiene lo staging', t => {
  const { plan, enforceWorker, check, review } = require('../.claude/routing/delivery.cjs');
  const { root, git } = gitRepo(t);
  icmFiles(root, ['src.js', 'nuovo.txt']);
  write(root, 'src.js', 'module.exports = 0;\n');
  git('add', '.');
  git('commit', '-qm', 'base');
  write(root, 'src.js', '// modifica già staged\nmodule.exports = 0;\n');
  git('add', 'src.js');
  const staged = git('diff', '--cached');
  write(root, 'src.js', '// modifica già staged\n// modifica già unstaged\nmodule.exports = 0;\n');
  write(root, 'test parser.cjs', "const test=require('node:test'); const a=require('node:assert');\ntest('parser (A)',()=>a.equal(require('./src.js'),1));\ntest('altro test',()=>a.fail('fuori scope'));\n");

  const profile = 'ecc-tdd-guide';
  const planned = plan(root, {
    profile, files: ['src.js', 'nuovo.txt'],
    tests: [{ runner: 'node', file: 'test parser.cjs', selector: 'parser (A)', because: 'Regressione del parser' }],
  });
  const base = { cwd: root, session_id: 'parent', agent_id: 'worker', agent_type: profile };
  const parent = event(brief.replace('VINCOLI: sola lettura', 'VINCOLI: modifica i due file\nROUTING: regressione\nCAPABILITY: write\nREVIEW_ID: ' + planned.id).replace('INPUT: nessuno', 'INPUT: nessuno\nRIUSO: nessuno: nessuna funzione nuova' + icmInput));
  parent.session_id = 'parent';
  parent.tool_input.subagent_type = profile;
  validate(parent, root);
  assert.throws(() => enforceWorker(root, { ...base, tool_name: 'Bash', tool_input: { command: 'npm test' } }), /suite completa/);
  assert.throws(() => enforceWorker(root, { ...base, tool_name: 'PowerShell', tool_input: { command: planned.command + ' && npm test' } }), /test mirato/);
  assert.throws(() => enforceWorker(root, { ...base, tool_name: 'Edit', tool_input: { file_path: './README.md' } }), /fuori dal perimetro/);
  assert.doesNotThrow(() => enforceWorker(root, { session_id: 'parent', agent_type: 'orchestratore', tool_name: 'PowerShell', tool_input: { command: 'npm test' } }));
  assert.doesNotThrow(() => enforceWorker(root, { ...base, tool_name: 'PowerShell', tool_input: { command: planned.command } }));
  assert.equal(check(root, planned.id).ok, false);
  write(root, 'src.js', '// modifica già staged\n// modifica già unstaged\nmodule.exports = 1;\n');
  write(root, 'nuovo.txt', 'nuovo\n');
  const passing = check(root, planned.id);
  assert.equal(passing.ok, true, JSON.stringify(passing));
  const result = review(root, planned.id);
  assert.equal(result.checks, 'pass');
  assert.equal(result.diff, 'present');
  assert.equal(result.freshness, 'current');
  assert.equal(result.suite, 'not-run');
  assert.equal(result.testEvidence[0].outcome, 'pass');
  assert.match(result.nextCheck, /suite completa/);
  assert.deepEqual(result.changed, ['nuovo.txt', 'src.js']);
  const patch = fs.readFileSync(result.patch, 'utf8');
  assert.match(patch, /^\+module.exports = 1;/m);
  assert.doesNotMatch(patch, /^\+.*modifica già/m);
  assert.match(patch, /^\+nuovo$/m);
  assert.equal(git('diff', '--cached'), staged);
  assert.throws(() => check(root, planned.id), /autorizzato/);
});

test('recezione senza match e test divenuti obsoleti non validano il diff', t => {
  const { plan, authorize, enforceWorker, check, review } = require('../.claude/routing/delivery.cjs');
  const { root } = gitRepo(t);
  const profile = 'implementazione-sonnet';
  write(root, 'x.test.js', "require('node:test')('actual', () => {});\n");
  const planned = plan(root, { profile, files: ['x.js'], tests: [{ runner: 'node', file: 'x.test.js', selector: 'missing', because: 'caso preciso' }] });
  authorize(root, planned.id, { session_id: 's', tool_input: { subagent_type: profile } });
  const worker = { cwd: root, agent_id: 'worker', session_id: 's', agent_type: profile, tool_name: 'Bash', tool_input: { command: planned.command } };
  enforceWorker(root, worker);
  assert.equal(check(root, planned.id).ok, false);
  write(root, 'x.test.js', "require('node:test')('missing', () => {});\n");
  const passing = check(root, planned.id);
  assert.equal(passing.ok, true, JSON.stringify(passing));
  assert.throws(() => enforceWorker(root, { ...worker, agent_id: 'secondo' }), /altro worker/);
  write(root, 'x.js', 'changed after test\n');
  assert.equal(review(root, planned.id).checks, 'stale');
});

test('piano senza filtro applicativo e delega scrivibile senza REVIEW_ID vengono respinti', t => {
  // Soltanto i controlli di policy: non viene eseguito alcun comando.
  const effects = require('../.claude/routing/formal/effects.cjs'), original = effects.ensureEffect;
  t.mock.method(effects, 'ensureEffect', (root, name) => ['host.apply', 'Bash'].includes(name) ? undefined : original(root, name));
  const { plan, enforceWorker } = require('../.claude/routing/delivery.cjs');
  const { root } = gitRepo(t);
  assert.throws(() => plan(root, { profile: 'ecc-tdd-guide', files: ['x.cs'], tests: [
    { runner: 'dotnet', file: 'tests/Tests.csproj', selector: '*', because: 'tutti' },
  ] }), /Selettore/);
  const parent = event(brief.replace('VINCOLI: sola lettura', 'VINCOLI: CAPABILITY\nCAPABILITY: write'));
  parent.tool_input.subagent_type = 'ecc-tdd-guide';
  assert.throws(() => validate(parent, root), /REVIEW_ID/);
  assert.throws(() => enforceWorker(root, { cwd: root, agent_id: 'read-only', session_id: 'x', agent_type: 'ecc-java-reviewer', tool_name: 'Bash', tool_input: { command: 'mvn test' } }), /Nessun piano/);
});
test('handoff associa prova e vincoli ai criteri e blocca criteri mancanti o non soddisfatti', t => {
  const { root } = gitRepo(t);
  const { plan, handoff, review } = require('../.claude/routing/delivery.cjs');
  write(root, 'result.txt', 'done');
  const planned = plan(root, { profile: 'implementazione-sonnet', files: ['result.txt'], tests: [],
    noTestsReason: 'Modifica documentale senza test applicativo.',
    criteria: [{ id: 'c1', description: 'Il risultato documenta il comportamento.' }, { id: 'c2', description: 'I limiti sono dichiarati.' }] });
  assert.throws(() => handoff(root, planned.id, { criteria: [{ id: 'c1', outcome: 'soddisfatto', evidence: 'result.txt', openConstraint: null }] }), /coprire tutti/);
  const saved = handoff(root, planned.id, { criteria: [
    { id: 'c1', outcome: 'soddisfatto', evidence: 'result.txt: comportamento descritto', openConstraint: null },
    { id: 'c2', outcome: 'non verificato', evidence: 'La prova richiede utenti pilota.', openConstraint: 'Reclutare partecipanti.' },
  ] });
  assert.equal(saved.criteria.length, 2);
  const result = review(root, planned.id);
  assert.equal(result.criteria[0].evidence, 'result.txt: comportamento descritto');
  assert.equal(result.acceptance, 'blocked');
  assert.equal(result.criteria[1].openConstraint, 'Reclutare partecipanti.');
  assert.match(result.nextCheck, /criteri di accettazione aperti/);
  fs.writeFileSync(saved.file, JSON.stringify({ criteria: {} }));
  assert.equal(review(root, planned.id).acceptance, 'blocked');
});

test('avvio aggiorna i profili ECC validati senza cambiare le regole locali', async t => {
  const { createHash } = require('node:crypto');
  const { sync, profileReference } = require('../.claude/routing/dependencies.cjs');
  const manifest = require('../.claude/routing/ecc/manifest.json');
  const { root, git } = gitRepo(t);
  const commit = 'b'.repeat(40);
  const blob = bytes => ({
    type: 'file', encoding: 'base64', content: bytes.toString('base64'),
    sha: createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex'),
  });
  let flipped = false, upstream = '2.2.4';
  const exec = () => ({ status: 1, stdout: '', stderr: '' });
  const get = async (repo, route) => {
    if (route === 'releases/latest') return { tag_name: 'v' + (repo.endsWith('ECC') ? upstream : '1.2.1') };
    if (route.startsWith('commits/')) return { sha: commit };
    if (route.startsWith('contents/LICENSE?')) return blob(Buffer.from('MIT License'));
    if (route.startsWith('contents/.claude-plugin/plugin.json?')) return blob(Buffer.from(JSON.stringify({ name: 'ecc', version: upstream, license: 'MIT' })));
    const name = route.match(/^contents\/agents\/([^/]+)\.md\?ref=/)?.[1];
    assert.ok(manifest.profiles[name]);
    const file = blob(Buffer.from('---\nname: ' + name + '\n---\nNuovo riferimento ECC\n'));
    return flipped && name === 'tdd-guide' ? { ...file, sha: 'a'.repeat(40) } : file;
  };
  const next = await sync(root, { get, exec, platform: 'win32', env: { FSR_HOME: path.join(root, 'fsr') } });
  assert.deepEqual(next.ecc, { version: '2.2.4', changed: true });
  const active = profileReference(root, 'ecc-tdd-guide');
  assert.match(fs.readFileSync(active, 'utf8'), /Nuovo riferimento ECC/);
  assert.equal(git('status', '--short'), '');
  upstream = '2.2.5';
  flipped = true;
  assert.match((await sync(root, { get, exec, platform: 'win32', env: { FSR_HOME: path.join(root, 'fsr') } })).ecc.error, /Hash Git incoerente/);
  assert.equal(profileReference(root, 'ecc-tdd-guide'), active);
  upstream = '3.0.0';
  assert.match((await sync(root, { get, exec, platform: 'win32', env: { FSR_HOME: path.join(root, 'fsr') } })).ecc.error, /cambia major/);
  assert.equal(profileReference(root, 'ecc-tdd-guide'), active);
});

test('GateGuard conserva il diniego originale, propaga gli errori e rispetta l’opt-out', async () => {
  const { run } = require('../.claude/hooks/gateguard-rtk.cjs');
  const input = JSON.stringify({
    hook_event_name: 'PreToolUse', tool_name: 'Bash',
    tool_input: { command: 'git status', description: 'Check working tree' },
  });
  const denial = { stdout: JSON.stringify({ hookSpecificOutput: {
    hookEventName: 'PreToolUse', permissionDecision: 'deny',
  } }), exitCode: 0 };
  assert.deepEqual(await run(input, () => denial, {}), denial);
  await assert.rejects(run(input, () => { throw Error('gate unavailable'); }, {}), /gate unavailable/);
  const seen = [];
  assert.deepEqual(await run(input, original => { seen.push(original); return original; }, {}), {});
  assert.deepEqual(seen, [input]);
  for (const env of [{ GATEGUARD_DISABLED: '1' }, ...['0', 'false', 'off', 'disabled', 'disable'].map(value => ({ ECC_GATEGUARD: value }))]) {
    let gateCalls = 0;
    assert.deepEqual(await run(input, () => { gateCalls++; return input; }, env), {});
    assert.equal(gateCalls, 0, JSON.stringify(env));
  }
  const ps = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'PowerShell', tool_input: { command: 'git status' } });
  assert.deepEqual(await run(ps, () => assert.fail('GateGuard non si applica a PowerShell'), {}), {});
});

test('la registrazione ordinata sostituisce il vecchio hook locale e sopravvive a una reinstallazione', t => {
  const { prepareGateGuard } = require('../rtk-setup.cjs');
  const root = temporary(t);
  const gateGuard = path.join(root, 'gateguard-fact-force.js');
  const other = path.join(root, 'altro', 'gateguard-fact-force.js');
  write(root, 'gateguard-fact-force.js', 'exports.run = input => input;');
  write(root, 'altro/gateguard-fact-force.js', 'exports.run = input => input;');
  const setup = (gate = gateGuard) => config => prepareGateGuard({ ...config, gateGuard: gate, env: {} });
  const hookPath = '${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs';
  const file = path.join(root, '.claude/settings.local.json');
  write(root, '.claude/settings.local.json', JSON.stringify({
    hooks: { PreToolUse: [
      { matcher: '^(Bash|PowerShell)$', hooks: [{ type: 'command', command: 'node', args: [hookPath, '', 'rtk'] }] },
      { matcher: 'Bash', hooks: [{ type: 'command', command: 'rtk', args: ['hook', 'claude'], timeout: 5 }] },
    ] },
  }));
  assert.equal(install(root, true, setup()).gateGuard.hook, 'planned');
  assert.equal(install(root, false, setup()).gateGuard.hook, 'configured');
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const settings = read();
  assert.equal(settings.hooks.PreToolUse.some(group => group.hooks.some(hook => hook.command === 'rtk')), false);
  assert.equal(settings.hooks.PreToolUse.some(group => group.matcher === '^(Bash|PowerShell)$'), false);
  const bash = settings.hooks.PreToolUse.filter(group => group.matcher === '^Bash$');
  assert.equal(bash.length, 1);
  assert.deepEqual(bash[0].hooks.map(hook => hook.args), [[hookPath, gateGuard]]);
  assert.deepEqual(install(root, false, setup()).changed, []);
  assert.equal(install(root, false, setup(other)).gateGuard.hook, 'configured');
  const changed = read().hooks.PreToolUse.filter(group => group.matcher === '^Bash$');
  assert.equal(changed.length, 1);
  assert.deepEqual(changed[0].hooks[0].args, [hookPath, other]);
});

test('la root del progetto è riconosciuta anche con un percorso 8.3 (nome corto di Windows)', { skip: process.platform !== 'win32' ? 'Solo Windows.' : false }, t => {
  const { plan } = require('../.claude/routing/delivery.cjs');
  const { root } = gitRepo(t);
  write(root, 'app.txt', 'hello');
  const script = "(New-Object -ComObject Scripting.FileSystemObject).GetFolder('" + root.replace(/'/g, "''") + "').ShortPath";
  const short = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).stdout.trim();
  if (!short || short.toLowerCase() === root.toLowerCase()) return t.skip('I nomi 8.3 non sono attivi su questo volume.');
  assert.doesNotThrow(() => plan(short, { profile: 'ecc-tdd-guide', files: ['app.txt'], tests: [], noTestsReason: 'Modifica di testo.' }));
});

test('ECC nativo: il guard reale nega Bash e Skill senza host attendibile', t => {
  const root = project(t);
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  const native = { agent_id: 'native', agent_type: 'ecc:tdd-guide', session_id: 'session' };
  for (const [tool_name, tool_input] of [['Bash', { command: 'npm test' }], ['Skill', { skill: 'ecc:tdd-workflow' }]]) {
    const result = fullEccHook(root, 'enforce-worker', { ...native, tool_name, tool_input });
    assert.equal(result.permissionDecision, 'deny');
    assert.match(result.permissionDecisionReason, /host e verificatore non separati/);
  }
});

test('esecuzione test protetta: senza host attendibile la delega è negata e il test non parte', t => {
  const { plan, authorize } = require('../.claude/routing/delivery.cjs');
  const { root } = gitRepo(t);
  write(root, 'x.test.js', "require('node:fs').writeFileSync('executed-marker', 'ran');\n");
  const profile = 'implementazione-sonnet';
  const planned = plan(root, { profile, files: ['x.js'], tests: [{ runner: 'node', file: 'x.test.js', selector: 'case', because: 'prova' }] });
  assert.throws(() => authorize(root, planned.id, { session_id: 's', tool_input: { subagent_type: profile } }), { code: 'FV_WRITE_HOST_UNTRUSTED' });
  assert.equal(fs.existsSync(path.join(root, 'executed-marker')), false);
});
