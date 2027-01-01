const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
// Isola la suite dalla configurazione dello sviluppatore.
delete process.env.CARONTE_ECC_FULL;
delete process.env.CARONTE_DELEGATION;
delete process.env.CLAUDE_CODE_SUBAGENT_MODEL;
delete process.env.CARONTE_LIGHT;
delete process.env.UB_TOOLS_DIR;
Object.assign(process.env, { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.invalid' });
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte config vuota-'));
const { validate } = require('../.claude/hooks/validate-agent-brief.cjs');
const policyRules = require('../.claude/routing/policy.cjs');
const { plan } = require('../.claude/routing/delivery.cjs');
const { loadRun } = require('../.claude/routing/icm.cjs');
const budget = require('../.claude/hooks/coordinator-budget.cjs');
const suggest = require('../.claude/hooks/suggest-skills.cjs');
const { makeIndex } = require('./helpers/fsr-index.cjs');
// Indice FSR di prova: la query dei brief non produce hit, quindi ECC_TOOLS: [] è valido.
const fsrDir = makeIndex([{ name: 'ecc:java-reviewer', kind: 'agent', description: 'java spring reviewer agent' }]);
process.env.CARONTE_SKILL_INDEX = fsrDir;
test.after(() => {
  fs.rmSync(fsrDir, { recursive: true, force: true });
  fs.rmSync(process.env.CLAUDE_CONFIG_DIR, { recursive: true, force: true });
});

const kit = path.resolve(__dirname, '..');
const base = 'OBIETTIVO: trova il chiamante\nINPUT: nessuno\nFATTI: errore riproducibile\nVINCOLI: sola lettura\nUSCITA: percorso e riga\nVERIFICA: identifica il chiamante e fermati';
const fsrInput = ['ECC_QUERY: zzqq wwvv', 'ECC_TOOLS: []'];
const stageInput = ['ICM_RUN: .icm/task/run.json', 'ICM_STAGE: a'];
const RIUSO = 'RIUSO: nessuno: nessuna funzione nuova';
const writes = (constraints) => constraints.some(c => /^(CAPABILITY: write|REVIEW_ID:)/.test(c));
const brief = ({ input = [], constraints = [], fsr = true } = {}) => base
  .replace('INPUT: nessuno', ['INPUT: nessuno', ...(fsr ? fsrInput : []), ...input, ...(writes(constraints) && !input.some(i => /^RIUSO:/.test(i)) ? [RIUSO] : [])].join('\n'))
  .replace('VINCOLI: sola lettura', ['VINCOLI: perimetro limitato', ...constraints].join('\n'));
const agent = (subagent_type, prompt, extra = {}) => ({ tool_name: 'Agent', session_id: 'sessione-test', tool_input: { subagent_type, prompt, ...extra } });
function write(root, name, text) { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
function project(t, { policy = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte policy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  fs.cpSync(path.join(kit, '.claude', 'agents'), path.join(root, '.claude', 'agents'), { recursive: true });
  if (policy) {
    fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true });
    fs.copyFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), path.join(root, '.claude', 'routing', 'policy.json'));
  }
  return root;
}
function icm(root, stageA = {}) {
  for (const [n, v] of Object.entries({ 'input.txt': 'a', 'contract-a.md': 'A', 'contract-b.md': 'B', 'out-a.txt': 'A', 'out-b.txt': 'B' })) write(root, n, v);
  write(root, '.icm/task/run.json', JSON.stringify({ version: 1, runId: 'policy-001', stages: [
    { id: 'a', class: 'sviluppo', contract: 'contract-a.md', inputs: ['input.txt'], outputs: ['out-a.txt'], dependsOn: [], verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] }, ...stageA },
    { id: 'b', class: 'sviluppo', contract: 'contract-b.md', inputs: ['out-a.txt'], outputs: ['out-b.txt'], dependsOn: ['a'], verify: { command: process.execPath, args: ['-e', 'process.exit(0)'] } },
  ] }));
}
const denied = (fn, pattern) => assert.throws(fn, error => pattern.test(error.message) || assert.fail(error.message));

test('policy.json obbligatorio; CARONTE_DELEGATION=off ignorato, valori ammessi balanced e strict', t => {
  const root = project(t, { policy: false });
  assert.throws(() => policyRules.load(root), /policy\.json mancante/);
  assert.throws(() => validate(agent('ricerca-haiku', brief({ constraints: ['ROUTING: ricerca'] })), root), /policy\.json mancante/);
  const withPolicy = project(t);
  assert.equal(policyRules.load(withPolicy, { CARONTE_DELEGATION: 'off' }).mode, 'balanced');
  assert.equal(policyRules.load(withPolicy, { CARONTE_DELEGATION: 'strict' }).mode, 'strict');
  assert.throws(() => policyRules.load(withPolicy, { CARONTE_DELEGATION: 'massima' }), /Modalità di delega non valida/);
  assert.equal(policyRules.load(withPolicy, {}).mode, 'balanced');
});

test('agent generici negati se esiste uno specialista; specialistsFor esclude generici, non installati e oltre il tetto', t => {
  const root = project(t);
  const policy = policyRules.load(root, {});
  assert.ok(policyRules.isGeneric(policy, 'general-purpose') && policyRules.isGeneric(policy, 'claude') && policyRules.isGeneric(policy, undefined));
  assert.ok(!policyRules.isGeneric(policy, 'Explore'));
  const found = policyRules.specialistsFor(policy, root, 'ricerca', [], {});
  assert.ok(found.includes('ricerca-haiku') && !found.includes('general-purpose'));
  // decisione-opus supera il tetto della classe ricerca; ecc:inesistente non è installato.
  const extra = policyRules.specialistsFor(policy, root, 'ricerca', ['decisione-opus', 'ecc:inesistente', 'general-purpose'], {});
  assert.ok(!extra.includes('decisione-opus') && !extra.includes('ecc:inesistente') && !extra.includes('general-purpose'));
  const r = brief({ constraints: ['ROUTING: ricerca'] });
  assert.throws(() => validate(agent('general-purpose', r), root), e => e.reason === 'specialist_required' && /ricerca-haiku/.test(e.message));
  assert.throws(() => validate(agent('general-purpose', r, { model: 'haiku' }), root), e => e.reason === 'specialist_required');
  assert.throws(() => validate({ tool_name: 'Agent', session_id: 's', tool_input: { prompt: r } }, root), e => e.reason === 'specialist_required');
  validate(agent('ricerca-haiku', r), root);
});

test('nessun agent specialista respinto per nome: vale il tetto di modello della classe', t => {
  const root = project(t);
  const r = cls => brief({ constraints: ['ROUTING: ' + cls] });
  // Explore del kit è Haiku in sola lettura: ammesso per la ricerca.
  validate(agent('Explore', r('ricerca')), root);
  // Plan eredita il modello della sessione (inheritedModel: opus).
  denied(() => validate(agent('Plan', r('ricerca')), root), /opus.*tetto haiku/);
  validate(agent('Plan', r('ricerca'), { model: 'haiku' }), root);
  validate(agent('Plan', r('decisione')), root);
  // CLAUDE_CODE_SUBAGENT_MODEL abbassa il modello ereditato.
  const policy = policyRules.load(root, {});
  const parsed = { constraints: { ROUTING: 'sviluppo' }, meta: {}, stage: null, run: null, plan: null, activeRuns: [] };
  policyRules.checkRouting(policy, root, agent('Plan', base), parsed, { CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet' });
  assert.throws(() => policyRules.checkRouting(policy, root, agent('Plan', base), parsed, {}), /tetto sonnet/);
  // strict non filtra per nome.
  policyRules.checkAgentType(policyRules.load(root, { CARONTE_DELEGATION: 'strict' }), root, agent('ecc:planner', 'x'));
});

test('agent di utente e plugin risolti dai file installati', t => {
  const root = project(t);
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte config-'));
  t.after(() => fs.rmSync(config, { recursive: true, force: true }));
  const plugin = path.join(config, 'plugins', 'cache', 'ecc', 'ecc', '9.9.9');
  write(plugin, 'agents/python-reviewer.md', '---\nname: python-reviewer\nmodel: sonnet\n---\nx');
  write(plugin, 'agents/architect.md', '---\nname: architect\nmodel: opus\n---\nx');
  write(config, 'agents/mio-scanner.md', '---\nname: mio-scanner\nmodel: haiku\n---\nx');
  write(config, 'plugins/installed_plugins.json', JSON.stringify({ version: 2, plugins: { 'ecc@ecc': [{ scope: 'user', installPath: plugin }] } }));
  const env = { CLAUDE_CONFIG_DIR: config };
  const policy = policyRules.load(root, {});
  assert.deepEqual(policyRules.agentInfo(root, 'ecc:architect', policy, env), { model: 'opus', effort: null, description: '', file: path.join(plugin, 'agents', 'architect.md'), source: 'plugin' });
  // Descrizione su una riga, a blocco (>) e con continuazione indentata.
  write(config, 'agents/uno.md', '---\nname: uno\ndescription: Prima riga.\nmodel: haiku\n---\nx');
  write(config, 'agents/due.md', '---\nname: due\ndescription: >\n  Primo pezzo\n  secondo pezzo\nmodel: haiku\n---\nx');
  assert.equal(policyRules.agentInfo(root, 'uno', policy, env).description, 'Prima riga.');
  assert.equal(policyRules.agentInfo(root, 'due', policy, env).description, 'Primo pezzo secondo pezzo');
  assert.equal(policyRules.agentInfo(root, 'due', policy, env).model, 'haiku');
  // La scansione trova per classe gli agent installati dal nome, senza FSR: python-reviewer per revisione, non per ricerca.
  assert.ok(policyRules.specialistsFor(policy, root, 'revisione', [], env).includes('ecc:python-reviewer'));
  assert.ok(!policyRules.specialistsFor(policy, root, 'ricerca', [], env).includes('ecc:python-reviewer'));
  assert.equal(policyRules.agentInfo(root, 'mio-scanner', policy, env).source, 'user');
  assert.equal(policyRules.agentInfo(root, 'claude-code-guide', policy, env).model, 'haiku');
  const parsed = cls => ({ constraints: { ROUTING: cls }, meta: {}, stage: null, run: null, plan: null, activeRuns: [] });
  policyRules.checkRouting(policy, root, agent('ecc:python-reviewer', base), parsed('revisione'), env);
  policyRules.checkRouting(policy, root, agent('mio-scanner', base), parsed('ricerca'), env);
  assert.throws(() => policyRules.checkRouting(policy, root, agent('ecc:architect', base), parsed('revisione'), env), /opus.*tetto sonnet/);
  policyRules.checkRouting(policy, root, agent('ecc:architect', base), parsed('decisione'), env);
  // Agent sconosciuto: conta il modello ereditato.
  assert.throws(() => policyRules.checkRouting(policy, root, agent('ecc:inesistente', base), parsed('revisione'), env), /ereditato/);
  const list = policyRules.listAgents(root, policy, env);
  const reviewer = list.find(a => a.name === 'ecc:python-reviewer');
  assert.equal(reviewer.model, 'sonnet');
  assert.ok(reviewer.classes.includes('revisione') && !reviewer.classes.includes('ricerca'));
  assert.ok(list.some(a => a.name === 'ricerca-haiku' && a.source === 'project'));
  assert.ok(list.some(a => a.name === 'general-purpose' && a.modelFrom.includes('ereditato')));
});

test('ROUTING obbligatorio e classe nota', t => {
  const root = project(t);
  denied(() => validate(agent('ricerca-haiku', brief()), root), /ROUTING: <classe>.*ricerca/);
  denied(() => validate(agent('ricerca-haiku', brief({ constraints: ['ROUTING: inventata'] })), root), /sconosciuta/);
  denied(() => validate(agent('decisione-opus', brief({ constraints: ['ROUTING: ricerca'] })), root), /tetto haiku/);
  validate(agent('ricerca-haiku', brief({ constraints: ['ROUTING: ricerca'] })), root);
  validate(agent('ricerca-haiku', brief({ constraints: ['ROUTING: decisione'] })), root);
  validate(agent('decisione-opus', brief({ constraints: ['ROUTING: decisione'] })), root);
});

test('salire di modello o effort rispetto ad agent o classe richiede ESCALATION motivata', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  t.mock.method(require('../.claude/routing/formal/planner.cjs'), 'gateCheck', () => null); // Fixture storica: isola le regole del brief dal planner.
  const root = project(t);
  const p = brief({ constraints: ['ROUTING: ricerca'] });
  denied(() => validate(agent('ricerca-haiku', p, { model: 'opus' }), root), /ESCALATION/);
  denied(() => validate(agent('ricerca-haiku', p, { effort: 'high' }), root), /ESCALATION/);
  denied(() => validate(agent('ricerca-haiku', brief({ constraints: ['ROUTING: ricerca', 'ESCALATION: serve'] }), { model: 'opus' }), root), /ESCALATION/);
  validate(agent('ricerca-haiku', p, { model: 'haiku' }), root);
  validate(agent('ricerca-haiku', brief({ constraints: ['ROUTING: ricerca', 'ESCALATION: haiku ha mancato due chiamanti dinamici nel tentativo precedente'] }), { model: 'sonnet' }), root);
  // meccanica: Sonnet ammesso solo con effort low.
  icm(root, { profile: 'implementazione-sonnet', class: 'meccanica' });
  const id = plan(root, { profile: 'implementazione-sonnet', files: ['out-a.txt'], tests: [], noTestsReason: 'testo' }).id;
  const m = brief({ input: stageInput, constraints: ['ROUTING: meccanica', 'CAPABILITY: write', 'REVIEW_ID: ' + id] });
  denied(() => validate(agent('implementazione-sonnet', m), root), /effort medium oltre il tetto low/);
  validate(agent('implementazione-sonnet', m, { effort: 'low' }), root);
});

test('una ricevuta ICM fallita della fase giustifica l\'escalation', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  t.mock.method(require('../.claude/routing/formal/planner.cjs'), 'gateCheck', () => null); // Fixture storica: isola le regole del brief dal planner.
  const root = project(t);
  icm(root, { profile: 'implementazione-sonnet', class: 'meccanica' });
  const id = plan(root, { profile: 'implementazione-sonnet', files: ['out-a.txt'], tests: [], noTestsReason: 'testo' }).id;
  const p = brief({ input: stageInput, constraints: ['CAPABILITY: write', 'REVIEW_ID: ' + id] });
  denied(() => validate(agent('implementazione-sonnet', p), root), /effort medium oltre il tetto low.*ricevuta check fallita/);
  write(root, '.icm/task/.state-policy-001/a.json', JSON.stringify({ status: 'fail', reason: 'comando terminato con exit 1' }));
  validate(agent('implementazione-sonnet', p), root);
});


test('implementazione-haiku: al massimo 2 file e test mirato obbligatorio', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  t.mock.method(require('../.claude/routing/formal/planner.cjs'), 'gateCheck', () => null); // Fixture storica: isola le regole del brief dal planner.
  const root = project(t);
  icm(root, { outputs: ['a.txt', 'b.txt', 'c.txt'] });
  for (const f of ['a.txt', 'b.txt', 'c.txt']) write(root, f, f);
  const wide = plan(root, { profile: 'implementazione-haiku', files: ['a.txt', 'b.txt', 'c.txt'], tests: [], noTestsReason: 'testo' });
  const writing = (id, cls = 'meccanica') => brief({ input: stageInput, constraints: ['ROUTING: ' + cls, 'CAPABILITY: write', 'REVIEW_ID: ' + id] });
  denied(() => validate(agent('implementazione-haiku', writing(wide.id)), root), /al massimo 2 file/);
  const untested = plan(root, { profile: 'implementazione-haiku', files: ['a.txt'], tests: [], noTestsReason: 'testo' });
  denied(() => validate(agent('implementazione-haiku', writing(untested.id)), root), /test mirato/);
  const sonnet = plan(root, { profile: 'implementazione-sonnet', files: ['a.txt', 'b.txt', 'c.txt'], tests: [], noTestsReason: 'testo' });
  validate(agent('implementazione-sonnet', writing(sonnet.id, 'sviluppo')), root);
});

test('ICM obbligatorio: la scrittura dichiara la fase, ICM_SKIP è negato; profilo, classe e output della fase vincolano la delega', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  t.mock.method(require('../.claude/routing/formal/planner.cjs'), 'gateCheck', () => null); // Fixture storica: isola le regole del brief dal planner.
  const root = project(t);
  icm(root, { profile: 'implementazione-sonnet', class: 'sviluppo' });
  write(root, 'other.txt', 'x');
  const outside = plan(root, { profile: 'implementazione-sonnet', files: ['other.txt'], tests: [], noTestsReason: 'testo' });
  const p = (id, input = []) => brief({ input, constraints: ['CAPABILITY: write', 'REVIEW_ID: ' + id] });
  assert.throws(() => validate(agent('implementazione-sonnet', p(outside.id)), root), e => e.reason === 'icm_gate' && /\.icm\/task\/run\.json → a/.test(e.message));
  // ICM_SKIP non è più ammesso, nemmeno in sola lettura.
  assert.throws(() => validate(agent('implementazione-sonnet', p(outside.id, ['ICM_SKIP: correzione indipendente dal run'])), root), e => e.reason === 'icm_gate' && /ICM_SKIP/.test(e.message));
  assert.throws(() => validate(agent('ricerca-haiku', brief({ input: ['ICM_SKIP: nessun run necessario qui'], constraints: ['ROUTING: ricerca'] })), root), e => e.reason === 'icm_gate');
  denied(() => validate(agent('implementazione-sonnet', p(outside.id, stageInput)), root), /non dichiarati negli output/);
  const inside = plan(root, { profile: 'implementazione-sonnet', files: ['out-a.txt'], tests: [], noTestsReason: 'testo' });
  const haiku = plan(root, { profile: 'implementazione-haiku', files: ['out-a.txt'], tests: [], noTestsReason: 'testo' });
  denied(() => validate(agent('implementazione-haiku', p(haiku.id, stageInput)), root), /assegnata a implementazione-sonnet/);
  // La classe viene dalla fase quando il brief non indica ROUTING.
  validate(agent('implementazione-sonnet', p(inside.id, stageInput)), root);
});

test('il manifest ICM valida profile e class delle fasi', t => {
  const root = project(t);
  icm(root, { class: 'due parole' });
  assert.throws(() => loadRun(root, '.icm/task/run.json'), /class di fase non valida/);
  icm(root, { profile: 'ecc:tdd-guide', class: 'regressione' });
  assert.equal(loadRun(root, '.icm/task/run.json').data.stages[0].profile, 'ecc:tdd-guide');
  assert.deepEqual(policyRules.activeRuns(root).map(r => [r.next, r.profile, r.class]), [['a', 'ecc:tdd-guide', 'regressione']]);
});

test('soglie del coordinatore: modifiche e letture oltre il limite negate, esenzioni e reset per turno e delega', t => {
  const root = project(t);
  const env = { CLAUDE_PROJECT_DIR: root };
  const ev = (tool_name, tool_input, extra = {}) => ({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: root, tool_name, tool_input, ...extra });
  const lines = n => Array.from({ length: n }, (_, i) => 'riga ' + i).join('\n');
  // Delega sempre: anche una modifica diretta minima del coordinatore è negata (soglie 0/0 in balanced).
  assert.equal(budget.run(ev('Write', { file_path: 'a.js', content: lines(1) }), env).hookSpecificOutput.permissionDecision, 'deny');
  // Le scritture esentano solo i file di controllo; i Markdown e gli altri file di .claude contano come le altre.
  assert.equal(budget.run(ev('Write', { file_path: 'docs/nota.md', content: lines(5) }), env).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(budget.run(ev('Write', { file_path: '.claude/skills/x/SKILL.md', content: lines(5) }), env).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(budget.run(ev('Write', { file_path: '.icm/task/run.json', content: lines(500) }), env), null);
  assert.equal(budget.run(ev('Write', { file_path: '.claude/hooks/h.cjs', content: lines(500) }), env), null);
  assert.equal(budget.run(ev('Write', { file_path: '.claude/routing/policy.json', content: lines(500) }), env), null);
  assert.equal(budget.run(ev('Edit', { file_path: 'c.js', old_string: 'x', new_string: lines(20) }), env).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(budget.run(ev('Edit', { file_path: 'c.js', old_string: 'x', new_string: 'y' }, { agent_id: 'worker' }), env), null);
  suggest.run({ session_id: 's1', cwd: root, prompt: 'nuovo turno' }, { ...env, CARONTE_SKILL_MODE: 'off' });
  assert.equal(budget.run(ev('Edit', { file_path: '.claude/hooks/h.cjs', old_string: 'x', new_string: lines(20) }), env), null);
  for (let i = 0; i < 25; i++) assert.equal(budget.run(ev('Read', { file_path: 'src/f' + i + '.js' }), env), null);
  assert.equal(budget.run(ev('Read', { file_path: '.claude/routing/policy.json' }), env), null);
  assert.equal(budget.run(ev('Read', { file_path: path.join(os.homedir(), 'fuori.txt') }), env), null);
  const read = budget.run(ev('Grep', { pattern: 'x', path: 'src' }), env).hookSpecificOutput;
  assert.equal(read.permissionDecision, 'deny');
  assert.match(read.permissionDecisionReason, /ricerca-haiku/);
  budget.run({ hook_event_name: 'PostToolUse', session_id: 's1', cwd: root, tool_name: 'Agent', tool_input: {} }, env);
  assert.equal(budget.run(ev('Read', { file_path: 'src/g.js' }), env), null);
  // off non è più ammesso: CARONTE_DELEGATION=off è ignorato e valgono le soglie di balanced.
  assert.equal(budget.run(ev('Edit', { file_path: 'z.js', old_string: 'x', new_string: lines(80) }), { ...env, CARONTE_DELEGATION: 'off' }).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(budget.run(ev('Edit', { file_path: 'z.js', old_string: 'x', new_string: 'y' }), { ...env, CARONTE_DELEGATION: 'strict' }).hookSpecificOutput.permissionDecision, 'deny');
  // Una Skill ecc:* chiamata dal modello non apre la finestra nativeFlow: le soglie restano.
  budget.run(ev('Skill', { skill: 'ecc:tdd-workflow' }), env);
  assert.equal(budget.run(ev('Edit', { file_path: 'z.js', old_string: 'x', new_string: 'y' }), env).hookSpecificOutput.permissionDecision, 'deny');
  // Una procedura ECC nativa digitata dall'utente sospende le soglie in balanced, non in strict.
  suggest.run({ session_id: 's1', cwd: root, prompt: '/ecc:tdd aggiungi il caso limite' }, { ...env, CARONTE_SKILL_MODE: 'off' });
  assert.equal(budget.run(ev('Edit', { file_path: 'z.js', old_string: 'x', new_string: lines(200) }), env), null);
  assert.equal(budget.run(ev('Edit', { file_path: 'z.js', old_string: 'x', new_string: 'y' }), { ...env, CARONTE_DELEGATION: 'strict' }).hookSpecificOutput.permissionDecision, 'deny');
});

test('classificazione deterministica e suggerimento di routing con obblighi e avviso FSR senza indice', t => {
  const root = project(t);
  const policy = policyRules.load(root, {});
  assert.equal(policyRules.classify(policy, 'rinomina la funzione load in app.js').class, 'meccanica');
  assert.equal(policyRules.classify(policy, 'decidi l\'architettura della cache').class, 'decisione');
  assert.equal(policyRules.classify(policy, 'correggi il bug del parser, il test fallisce').class, 'regressione');
  assert.equal(policyRules.classify(policy, 'implementa la feature in più fasi').size, 'large');
  icm(root, { profile: 'implementazione-sonnet' });
  const env = { CLAUDE_PROJECT_DIR: root, CARONTE_SKILL_MODE: 'off' };
  const context = suggest.run({ session_id: 's2', cwd: root, prompt: 'cerca dove viene chiamato parse' }, env).hookSpecificOutput.additionalContext;
  assert.match(context, /ROUTING: ricerca\): qualsiasi agent fino a haiku\/low;.*ricerca-haiku/);
  assert.match(context, /prossima fase a → implementazione-sonnet/);
  assert.match(context, /obblighi: /);
  assert.match(context, /Indice FastSkillRetrieval non ancora disponibile/);
  // Una procedura ECC nativa non produce il suggerimento di routing, solo l'avviso FSR.
  assert.doesNotMatch(suggest.run({ session_id: 's2', cwd: root, prompt: '/ecc:plan' }, env).hookSpecificOutput.additionalContext, /ROUTING: /);
  // off è ignorato: il suggerimento resta attivo.
  assert.match(suggest.run({ session_id: 's2', cwd: root, prompt: 'cerca x' }, { ...env, CARONTE_DELEGATION: 'off' }).hookSpecificOutput.additionalContext, /ROUTING: ricerca/);
});

// ---- Percorso leggero (fase 03): integrazione nel routing ----
const LIGHT = 'modifica circoscritta con test mirato';
const NODE_T = { runner: 'node', file: 'tests/a.test.cjs', because: 'copre il modulo' };
const CRIT = [{ id: 'c1', description: 'funziona' }];
function light(t, { enabled = true } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'caronte light-')));
  const link = base + '-link';
  fs.symlinkSync(base, link);
  t.after(() => { fs.rmSync(link, { force: true }); fs.rmSync(base, { recursive: true, force: true }); });
  const g = (...a) => assert.equal(spawnSync('git', a, { cwd: base }).status, 0);
  g('init', '-q');
  for (const f of ['src/a.cjs', 'src/b.cjs', 'src/c.cjs', 'tests/a.test.cjs', 'docs/1.md', 'docs/2.md', 'docs/3.md']) write(base, f, 'base ' + f + '\n');
  fs.cpSync(path.join(kit, '.claude', 'agents'), path.join(base, '.claude', 'agents'), { recursive: true, dereference: true });
  fs.mkdirSync(path.join(base, '.claude', 'routing'), { recursive: true });
  const pol = JSON.parse(fs.readFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), 'utf8'));
  pol.lightPath.enabled = enabled;
  write(base, '.claude/routing/policy.json', JSON.stringify(pol));
  g('add', '-A');
  g('commit', '-q', '-m', 'base');
  const tools = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte tools-'));
  t.after(() => fs.rmSync(tools, { recursive: true, force: true }));
  for (const n of ['crapper', 'dryer', 'mutator']) fs.writeFileSync(path.join(tools, n), '');
  const env = (extra = {}) => ({ ...process.env, UB_TOOLS_DIR: tools, ...extra });
  return { root: link, base, tools, env };
}
const lplan = (f, o = {}) => plan(f.root, { profile: o.profile || 'implementazione-sonnet', files: o.files || ['src/a.cjs'], tests: o.tests || [NODE_T], criteria: CRIT, ...(o.noTests ? { tests: [], noTestsReason: 'nessun test pertinente' } : {}) });
const lbrief = ({ id, reason = LIGHT, objective, input = [], constraints = [], review = true, marker = true }) => {
  let b = brief({ input: [...(marker ? ['LAVORO_LEGGERO: ' + reason] : []), ...input], constraints: ['ROUTING: sviluppo', 'CAPABILITY: write', ...(review ? ['REVIEW_ID: ' + id] : []), ...constraints] });
  if (objective) b = b.replace('OBIETTIVO: trova il chiamante', 'OBIETTIVO: ' + objective);
  return b;
};
let sess = 0;
const lgo = (f, p, o = {}, extra = {}, profile = 'implementazione-sonnet') => {
  try { return validate({ ...agent(profile, p, o), session_id: 'light-' + (++sess) }, f.root, f.env(extra)); } finally {
    // Una delega scrivibile alla volta: libera la concessione per il caso successivo.
    fs.rmSync(path.join(f.base, '.git', 'claude-routing-work', 'active.json'), { force: true });
  }
};
const fails = (fn, pattern, reason) => assert.throws(fn, e => (pattern.test(e.message) && (!reason || e.reason === reason)) || assert.fail(e.message + ' / ' + e.reason));
const lightFile = (f, id) => path.join(f.base, '.git', 'claude-routing-work', id, 'light.json');
function makeDebt(f) {
  const p = lplan(f);
  lgo(f, lbrief({ id: p.id }));
  assert.ok(fs.existsSync(lightFile(f, p.id)));
  fs.writeFileSync(path.join(f.base, 'src/a.cjs'), 'changed\n');
  return p.id;
}

test('T1 percorso leggero: delega ammessa dietro symlink, light.json salvato; senza marcatore resta negata', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const f = light(t);
  const p = lplan(f);
  lgo(f, lbrief({ id: p.id }));
  assert.deepEqual(JSON.parse(fs.readFileSync(lightFile(f, p.id), 'utf8')), { id: p.id, codeFiles: ['src/a.cjs'] });
  const q = lplan(f);
  fails(() => lgo(f, lbrief({ id: q.id, marker: false })), /Ogni delega di scrittura richiede/, 'icm_gate');
});
test('T2 motivo: 19 caratteri negato, 20 ammesso', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const f = light(t);
  fails(() => lgo(f, lbrief({ id: lplan(f).id, reason: 'x'.repeat(19) })), /almeno 20 caratteri/, 'icm_gate');
  lgo(f, lbrief({ id: lplan(f).id, reason: 'x'.repeat(20) }));
});
test('T3 marcatore insieme a ICM_RUN: non entrambi; T8 ICM_SKIP con marcatore', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  t.mock.method(require('../.claude/routing/formal/planner.cjs'), 'gateCheck', () => null); // Fixture storica: isola le regole del brief dal planner.
  const f = light(t);
  icm(f.base);
  fails(() => lgo(f, lbrief({ id: lplan(f).id, input: stageInput })), /non entrambi/, 'icm_gate');
  fails(() => lgo(f, lbrief({ id: lplan(f).id, input: ['ICM_SKIP: motivo qualsiasi lungo'] })), /ICM_SKIP/, 'icm_gate');
});
test('T4 soglie: balanced 4 file/2 codice ammesso, 5 file o 3 codice negati; strict 2/1', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const f = light(t);
  lgo(f, lbrief({ id: lplan(f, { files: ['src/a.cjs', 'src/b.cjs', 'docs/1.md', 'docs/2.md'] }).id }));
  fails(() => lgo(f, lbrief({ id: lplan(f, { files: ['src/a.cjs', 'docs/1.md', 'docs/2.md', 'docs/3.md', 'docs/4.md'] }).id })), /dichiara 5 file \(1 di codice\), soglia 4\/2 in balanced/, 'icm_gate');
  fails(() => lgo(f, lbrief({ id: lplan(f, { files: ['src/a.cjs', 'src/b.cjs', 'src/c.cjs'] }).id })), /dichiara 3 file \(3 di codice\), soglia 4\/2 in balanced/);
  const s = { CARONTE_DELEGATION: 'strict' };
  lgo(f, lbrief({ id: lplan(f, { files: ['src/a.cjs', 'docs/1.md'] }).id }), {}, s);
  fails(() => lgo(f, lbrief({ id: lplan(f, { files: ['src/a.cjs', 'docs/1.md', 'docs/2.md'] }).id }), {}, s), /dichiara 3 file \(1 di codice\), soglia 2\/1 in strict/);
  fails(() => lgo(f, lbrief({ id: lplan(f, { files: ['src/a.cjs', 'src/b.cjs'] }).id }), {}, s), /dichiara 2 file \(2 di codice\), soglia 2\/1 in strict/);
});
test('T5 percorso sensibile; T6 senza test mirati; T15 OBIETTIVO ampio', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const f = light(t);
  fails(() => lgo(f, lbrief({ id: lplan(f, { files: ['.claude/skills/x/SKILL.md'] }).id })), /\.claude\/skills\/x\/SKILL\.md è un percorso sensibile \(\.claude\/\)/, 'icm_gate');
  fails(() => lgo(f, lbrief({ id: lplan(f, { noTests: true }).id })), /non ha test mirati/, 'icm_gate');
  fails(() => lgo(f, lbrief({ id: lplan(f).id, objective: 'Prepara la migrazione dei dati' })), /OBIETTIVO risulta ampio/, 'icm_gate');
});
test('T7 percorso leggero disattivato: CARONTE_LIGHT=off e lightPath.enabled=false', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const f = light(t);
  fails(() => lgo(f, lbrief({ id: lplan(f).id }), {}, { CARONTE_LIGHT: 'off' }), /Percorso leggero disattivato/, 'icm_gate');
  const g = light(t, { enabled: false });
  fails(() => lgo(g, lbrief({ id: lplan(g).id }), {}, { CARONTE_LIGHT: 'on' }), /Percorso leggero disattivato/, 'icm_gate');
});
test('T9 debito aperto: nuova delega leggera e ICM senza RIMEDIO negate', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  t.mock.method(require('../.claude/routing/formal/planner.cjs'), 'gateCheck', () => null); // Fixture storica: isola le regole del brief dal planner.
  const f = light(t);
  const id = makeDebt(f);
  fails(() => lgo(f, lbrief({ id: lplan(f, { files: ['src/b.cjs'] }).id })), new RegExp('Debito di qualità aperto sul piano ' + id), 'icm_gate');
  icm(f.base, { profile: 'implementazione-sonnet', class: 'sviluppo', outputs: ['src/b.cjs'] });
  const q = plan(f.root, { profile: 'implementazione-sonnet', files: ['src/b.cjs'], tests: [NODE_T], criteria: CRIT });
  fails(() => lgo(f, brief({ input: stageInput, constraints: ['CAPABILITY: write', 'REVIEW_ID: ' + q.id] })), new RegExp('Debito di qualità aperto sul piano ' + id), 'icm_gate');
});
test('T16 con off: RIMEDIO via ICM ammesso, close non dipende dall\'interruttore', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  t.mock.method(require('../.claude/routing/formal/planner.cjs'), 'gateCheck', () => null); // Fixture storica: isola le regole del brief dal planner.
  const f = light(t);
  const id = makeDebt(f);
  icm(f.base, { profile: 'implementazione-sonnet', class: 'sviluppo', outputs: ['src/a.cjs'] });
  const q = plan(f.root, { profile: 'implementazione-sonnet', files: ['src/a.cjs'], tests: [NODE_T], criteria: CRIT });
  const b = brief({ input: [...stageInput, 'RIMEDIO: ' + id], constraints: ['CAPABILITY: write', 'REVIEW_ID: ' + q.id] });
  lgo(f, b, {}, { CARONTE_LIGHT: 'off' });
  assert.throws(() => require('../.claude/routing/light-path.cjs').close(f.root, id), /ricevuta di test è not-run|ricevuta di test è/);
});
test('T10 marcatore solo in VINCOLI: messaggio MISSING; T14 REVIEW_ID mancante o inesistente', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const f = light(t);
  fails(() => lgo(f, lbrief({ id: lplan(f).id, marker: false, constraints: ['LAVORO_LEGGERO: ' + LIGHT] })), /oppure, per un lavoro entro le soglie, LAVORO_LEGGERO/, 'icm_gate');
  fails(() => lgo(f, lbrief({ id: 'x', review: false })), /piano di consegna/, 'icm_gate');
  fails(() => lgo(f, lbrief({ id: '00000000-0000-4000-8000-000000000000' })), /piano di consegna/, 'icm_gate');
});
test('T11 runner non node, T12 estensioni senza qualità, T13 tool mancanti', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const f = light(t);
  write(f.base, 'tests/a.csproj', '<Project />');
  fails(() => lgo(f, lbrief({ id: lplan(f, { tests: [{ runner: 'dotnet', file: 'tests/a.csproj', selector: 'A.B.C', because: 'x' }] }).id })), /con runner dotnet/, 'icm_gate');
  fails(() => lgo(f, lbrief({ id: lplan(f, { tests: [NODE_T, { runner: 'vitest', file: 'tests/b.test.cjs', because: 'y' }] }).id })), /runner diversi nello stesso piano: node, vitest/, 'icm_gate');
  write(f.base, 'src/x.ts', 'x'); write(f.base, 'src/x.rb', 'x'); write(f.base, 'src/x.py', 'x'); write(f.base, 'src/x.go', 'x'); write(f.base, 'tests/test_x.py', 'x');
  lgo(f, lbrief({ id: lplan(f, { files: ['src/x.ts'], tests: [{ runner: 'vitest', file: 'tests/x.test.ts', because: 'copre il modulo' }] }).id }));
  lgo(f, lbrief({ id: lplan(f, { files: ['src/x.py'], tests: [{ runner: 'pytest', file: 'tests/test_x.py', because: 'copre il modulo' }] }).id }));
  fails(() => lgo(f, lbrief({ id: lplan(f, { files: ['src/x.go'], tests: [{ runner: 'vitest', file: 'tests/x.test.ts', because: 'copre il modulo' }] }).id })), /src\/x\.go: estensione \.go senza ricevuta di qualità/, 'icm_gate');
  fails(() => lgo(f, lbrief({ id: lplan(f, { files: ['src/x.rb'] }).id })), /src\/x\.rb: estensione \.rb senza ricevuta di qualità/, 'icm_gate');
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte vuoto-'));
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }));
  fails(() => lgo(f, lbrief({ id: lplan(f).id }), {}, { UB_TOOLS_DIR: empty }), new RegExp('tool mancanti in ' + empty.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ': crapper, dryer, mutator'), 'icm_gate');
});
test('T17 propagazione env: hook come processo con CARONTE_LIGHT=off nega, senza ammette', t => {
  const protectedHome = require('./helpers/protected-host.cjs').protectedHost(t);
  const f = light(t);
  const run = extra => {
    const ev = { tool_name: 'Agent', session_id: 'sessione-test', cwd: f.root, tool_input: { subagent_type: 'implementazione-sonnet', prompt: lbrief({ id: lplan(f).id }) } };
    const env = f.env({ CLAUDE_PROJECT_DIR: f.root, ...extra, CARONTE_TEST_PROTECTED_HOME: protectedHome, NODE_OPTIONS: '--require=' + path.join(kit, 'tests/helpers/protected-host-preload.cjs') });
    if (!extra.CARONTE_LIGHT) delete env.CARONTE_LIGHT;
    const r = spawnSync(process.execPath, [path.join(kit, '.claude', 'hooks', 'validate-agent-brief.cjs')], { input: JSON.stringify(ev), env, encoding: 'utf8' });
    return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
  };
  const off = run({ CARONTE_LIGHT: 'off' });
  assert.equal(off.permissionDecision, 'deny');
  assert.match(off.permissionDecisionReason, /Percorso leggero disattivato/);
  assert.equal(run({}), null);
});
test('T18 limiti haiku prima del gate: nessun light.json', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  const f = light(t);
  const p = lplan(f, { profile: 'implementazione-haiku', files: ['src/a.cjs', 'src/b.cjs', 'docs/1.md'] });
  fails(() => lgo(f, lbrief({ id: p.id }), {}, {}, 'implementazione-haiku'), /al massimo 2 file/);
  assert.ok(!fs.existsSync(lightFile(f, p.id)));
});
test('T19 settings.json del kit: solo CARONTE_LIGHT=off', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(kit, '.claude', 'settings.json'), 'utf8')), { env: { CARONTE_LIGHT: 'off' } });
});

test('funzioni estratte: needsEarlyGate, checkStage, resolveClass, checkSpecialist, checkWriteLimits, mergeLight', t => {
  const root = project(t);
  const policy = policyRules.load(root, {});
  assert.equal(policyRules.needsEarlyGate(false, {}), false);
  assert.equal(policyRules.needsEarlyGate(true, {}), true);
  assert.equal(policyRules.needsEarlyGate(true, { ICM_RUN: 'r' }), true);
  assert.equal(policyRules.needsEarlyGate(true, { ICM_STAGE: 's' }), true);
  assert.equal(policyRules.needsEarlyGate(true, { ICM_RUN: 'r', ICM_STAGE: 's' }), false);
  assert.equal(policyRules.needsEarlyGate(true, { LAVORO_LEGGERO: 'x' }), false);
  assert.equal(policyRules.needsEarlyGate(true, { LAVORO_LEGGERO: 'x', ICM_RUN: 'r' }), true);
  assert.equal(policyRules.needsEarlyGate(false, { LAVORO_LEGGERO: 'x', ICM_RUN: 'r' }), false);
  // checkStage
  policyRules.checkStage(null, 'p', null);
  policyRules.checkStage({ id: 's', outputs: ['a'] }, 'p', { id: 'i', files: ['a'] });
  policyRules.checkStage({ id: 's', outputs: ['a'] }, 'p', null);
  policyRules.checkStage({ id: 's', profile: 'p', outputs: [] }, 'p', null);
  assert.throws(() => policyRules.checkStage({ id: 's', profile: 'q', outputs: [] }, 'p', null), e => e.reason === 'icm_gate' && e.message === 'La fase s è assegnata a q: usa quel profilo o aggiorna il manifest (la ricevuta della fase verrà invalidata).');
  assert.throws(() => policyRules.checkStage({ id: 's', outputs: ['a'] }, 'p', { id: 'i', files: ['a', 'b', 'c'] }), e => e.reason === 'icm_gate' && e.message === 'Il piano i modifica file non dichiarati negli output della fase s: b, c.');
  // resolveClass
  assert.equal(policyRules.resolveClass(policy, { ROUTING: 'ricerca' }, { class: 'sviluppo' }), 'ricerca');
  assert.equal(policyRules.resolveClass(policy, {}, { class: 'sviluppo' }), 'sviluppo');
  assert.throws(() => policyRules.resolveClass(policy, {}, null), /Indica in VINCOLI ROUTING: <classe> \(/);
  assert.throws(() => policyRules.resolveClass(policy, { ROUTING: 'toString' }, null), e => /^Classe di routing sconosciuta: toString\. Classi: /.test(e.message));
  // checkSpecialist
  policyRules.checkSpecialist(policy, root, 'ricerca', 'ricerca-haiku', [], {});
  assert.throws(() => policyRules.checkSpecialist(policy, root, 'ricerca', 'general-purpose', [], {}), e => e.reason === 'specialist_required' && /^general-purpose è un agent generico: per la classe ricerca usa uno specialista installato \(.*ricerca-haiku.*\)\. Gli agent generici sono ammessi solo quando nessuno specialista copre la classe\.$/.test(e.message));
  // checkWriteLimits
  const files = n => ({ files: Array.from({ length: n }, (_, i) => 'f' + i), tests: [{}] });
  policyRules.checkWriteLimits(policy, { model: 'haiku' }, files(2));
  policyRules.checkWriteLimits(policy, { model: 'haiku' }, null);
  policyRules.checkWriteLimits(policy, { model: 'sonnet' }, { files: files(9).files, tests: [] });
  assert.throws(() => policyRules.checkWriteLimits(policy, { model: 'haiku' }, files(3)), e => e.message === 'Un worker haiku accetta al massimo 2 file per piano (3 dichiarati): usa un agent Sonnet o dividi il lavoro in fasi.');
  assert.throws(() => policyRules.checkWriteLimits(policy, { model: 'haiku' }, { files: ['a'], tests: [] }), e => e.message === 'Un worker haiku richiede un test mirato nel piano: senza test usa un agent Sonnet.');
  // mergeLight
  const d = policyRules.mergeLight();
  assert.equal(d.enabled, true); assert.equal(d.minReason, 20);
  assert.deepEqual(d.qualityRunners, ['node', 'vitest', 'jest', 'pytest', 'maven']);
  assert.deepEqual(d.qualityExt, ['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.py', '.java']);
  assert.deepEqual(d.thresholds, { balanced: { maxFiles: 4, maxCode: 2 }, strict: { maxFiles: 2, maxCode: 1 } });
  const m = policyRules.mergeLight({ minReason: 5, thresholds: { strict: { maxFiles: 9 } } });
  assert.equal(m.minReason, 5);
  assert.deepEqual(m.thresholds, { balanced: { maxFiles: 4, maxCode: 2 }, strict: { maxFiles: 9 } });
  assert.deepEqual(policy.lightPath, d);
});
test('checkModel: tetto, richiesta superiore, ESCALATION di 19 e 20 caratteri', t => {
  const root = project(t);
  const policy = policyRules.load(root, {});
  const args = (c, input = {}) => ({ input, name: 'implementazione-sonnet', cls: 'meccanica', constraints: c, run: null, stage: null });
  assert.throws(() => policyRules.checkModel(policy, root, args({}), {}), e => /^implementazione-sonnet: effort medium oltre il tetto low della classe meccanica\. Passa nella chiamata model: /.test(e.message));
  assert.throws(() => policyRules.checkModel(policy, root, args({ ESCALATION: 'x'.repeat(19) }), {}), /oltre il tetto low/);
  assert.equal(policyRules.checkModel(policy, root, args({ ESCALATION: 'x'.repeat(20) }), {}).model, 'claude-sonnet-5-5');
  assert.equal(policyRules.checkModel(policy, root, args({}, { effort: 'low' }), {}).model, 'claude-sonnet-5-5');
  assert.throws(() => policyRules.checkModel(policy, root, { ...args({}, { model: 'opus' }), cls: 'sviluppo' }, {}), /modello opus/);
});
test('stageContext e writeContext del hook', t => {
  const hook = require('../.claude/hooks/validate-agent-brief.cjs');
  const root = project(t);
  icm(root);
  assert.deepEqual(hook.stageContext({}, 'implementazione-sonnet', root), { stage: null, run: null });
  assert.throws(() => hook.stageContext({ ICM_RUN: '.icm/task/run.json' }, 'implementazione-sonnet', root), e => e.message === 'Specifica sia ICM_RUN sia ICM_STAGE.');
  assert.throws(() => hook.stageContext({ ICM_STAGE: 'a' }, 'implementazione-sonnet', root), /Specifica sia ICM_RUN sia ICM_STAGE\./);
  const ok = hook.stageContext({ ICM_RUN: '.icm/task/run.json', ICM_STAGE: 'a' }, 'implementazione-sonnet', root);
  assert.equal(ok.stage.id, 'a'); assert.ok(ok.run);
  assert.deepEqual(hook.stageContext({ ICM_RUN: '.icm/x/run.json' }, 'architetto-icm', root), { stage: null, run: null });
  assert.throws(() => hook.stageContext({ ICM_RUN: '.icm/x/run.json', ICM_STAGE: 'a' }, 'architetto-icm', root), /ICM_STAGE non è ammesso/);
  assert.throws(() => hook.stageContext({}, 'catena-icm', root), e => e.message === 'catena-icm richiede ICM_RUN: percorso/run.json.');
  assert.equal(hook.stageContext({ ICM_RUN: '.icm/task/run.json' }, 'catena-icm', root).stage, null);
  // writeContext
  assert.deepEqual(hook.writeContext({}, {}, 'ricerca-haiku', root), { write: false, plan: null });
  assert.throws(() => hook.writeContext({}, {}, 'implementazione-sonnet', root), /richiede CAPABILITY: write e REVIEW_ID/);
  assert.throws(() => hook.writeContext({ CAPABILITY: 'write' }, {}, 'ricerca-haiku', root), /Destinatario in sola lettura/);
  assert.throws(() => hook.writeContext({ CAPABILITY: 'write' }, {}, 'implementazione-sonnet', root), /Una delega di scrittura richiede CAPABILITY: write e REVIEW_ID: <id>\./);
  assert.throws(() => hook.writeContext({ REVIEW_ID: 'x' }, {}, 'implementazione-sonnet', root), /Il profilo di sviluppo richiede CAPABILITY: write/);
  assert.deepEqual(hook.writeContext({ CAPABILITY: 'write' }, { LAVORO_LEGGERO: 'x' }, 'implementazione-sonnet', root), { write: true, plan: null });
  assert.deepEqual(hook.writeContext({ CAPABILITY: 'write', REVIEW_ID: 'inesistente' }, {}, 'implementazione-sonnet', root), { write: true, plan: null });
});

// ---- Copertura in-process delle funzioni estratte (load, soglie, hint, metadati, validate) ----
const hook = require('../.claude/hooks/validate-agent-brief.cjs');
const delivery = require('../.claude/routing/delivery.cjs');
const baseRules = JSON.parse(fs.readFileSync(path.join(kit, '.claude', 'routing', 'policy.json'), 'utf8'));
function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caronte policy-unit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function withEnv(name, value, fn) {
  const before = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  try { return fn(); } finally { if (before === undefined) delete process.env[name]; else process.env[name] = before; }
}
const errorOf = fn => { try { fn(); } catch (e) { return e; } return null; };

test('load: messaggi, motivo e modalità di ogni controllo', t => {
  const root = tmpDir(t);
  const put = text => { fs.mkdirSync(path.join(root, '.claude', 'routing'), { recursive: true }); fs.writeFileSync(path.join(root, '.claude', 'routing', 'policy.json'), typeof text === 'string' ? text : JSON.stringify(text)); };
  const classes = { ok: { maxModel: 'haiku' } };
  const cases = [
    [{ version: 2, classes }, 'policy.json non valido.'],
    [{ version: 1 }, 'policy.json non valido.'],
    [{ version: 1, classes: 'x' }, 'policy.json non valido.'],
    [{ version: 1, classes: { foo: { maxModel: 'zzz' } } }, 'Classe senza maxModel valido (haiku, sonnet, opus, fable): foo'],
    [{ version: 1, classes: { bar: { maxModel: 'haiku', maxEffort: 'zzz' } } }, 'maxEffort non valido nella classe bar'],
    [{ version: 1, mode: 'xx', classes }, 'Modalità di delega non valida: xx (balanced, strict).'],
  ];
  for (const [data, message] of cases) {
    put(data);
    const e = errorOf(() => policyRules.load(root, {}));
    assert.ok(e, message);
    assert.equal(e.message, message);
    assert.equal(e.reason, 'routing_policy');
  }
  put('{non json');
  const bad = errorOf(() => policyRules.load(root, {}));
  assert.equal(bad.message, 'policy.json non leggibile: ' + errorOf(() => JSON.parse('{non json')).message);
  assert.equal(bad.reason, 'routing_policy');
  const modes = [[{ version: 1, classes }, {}, 'balanced'], [{ version: 1, classes, mode: 'strict' }, {}, 'strict'],
    [{ version: 1, classes, mode: 'balanced' }, { CARONTE_DELEGATION: 'strict' }, 'strict'], [{ version: 1, classes, mode: 'strict' }, { CARONTE_DELEGATION: 'off' }, 'strict'],
    [{ version: 1, classes, mode: 'strict' }, { CARONTE_DELEGATION: '' }, 'strict']];
  for (const [data, env, mode] of modes) { put(data); assert.equal(policyRules.load(root, env).mode, mode, JSON.stringify([data.mode, env])); }
  put({ version: 1, classes });
  assert.deepEqual(policyRules.load(root, {}).classes, classes);
  assert.ok(policyRules.load(root, {}).lightPath);
  const missing = tmpDir(t);
  const e = errorOf(() => policyRules.load(missing, {}));
  assert.equal(e.message, 'policy.json mancante in .claude/routing: il routing di Caronte è obbligatorio. Ripristinalo con caronte update o caronte install-project.');
  assert.equal(e.reason, 'routing_policy');
});

test('requestedModelOver e requestedEffortOver: maggiore, uguale, ignoto, assente', () => {
  const m = policyRules.requestedModelOver, f = policyRules.requestedEffortOver;
  assert.equal(m({ model: 'opus' }, { model: 'sonnet' }), "modello opus superiore a quello dell'agent (sonnet)");
  assert.equal(m({ model: 'sonnet' }, { model: 'sonnet' }), null);
  assert.equal(m({ model: 'haiku' }, { model: 'sonnet' }), null);
  assert.equal(m({ model: 'zzz' }, { model: 'sonnet' }), null);
  assert.equal(m({ model: 'opus' }, { model: 'zzz' }), null);
  assert.equal(m({ model: 'opus' }, { model: null }), null);
  assert.equal(m({}, { model: 'haiku' }), null);
  assert.equal(f({ effort: 'high' }, { effort: 'medium' }), "effort high superiore a quello dell'agent (medium)");
  assert.equal(f({ effort: 'medium' }, { effort: 'medium' }), null);
  assert.equal(f({ effort: 'low' }, { effort: 'medium' }), null);
  assert.equal(f({ effort: 'zzz' }, { effort: 'low' }), null);
  assert.equal(f({ effort: 'high' }, { effort: 'zzz' }), null);
  assert.equal(f({ effort: 'high' }, { effort: undefined }), null);
  assert.equal(f({}, { effort: 'low' }), null);
});

test('checkModel: il testo include l\'effort massimo solo se la classe lo ha', t => {
  const root = project(t);
  const rules = { ...baseRules, classes: { x: { maxModel: 'haiku' }, y: { maxModel: 'haiku', maxEffort: 'low' } } };
  const call = cls => errorOf(() => policyRules.checkModel(rules, root, { input: {}, name: 'implementazione-sonnet', cls, constraints: {}, run: null, stage: null }, {}));
  assert.match(call('x').message, /^implementazione-sonnet: .*\. Passa nella chiamata model: haiku, oppure aggiungi in VINCOLI ESCALATION: <tentativo precedente e nuova evidenza>\. In una fase ICM/);
  assert.match(call('y').message, /Passa nella chiamata model: haiku ed effort: low, oppure aggiungi/);
  assert.equal(call('x').reason, 'routing_policy');
});

test('checkWriteLimits: modello ignoto, soglie assenti, test mancanti, file in eccesso', () => {
  const haiku = { model: 'haiku' };
  assert.doesNotThrow(() => policyRules.checkWriteLimits(baseRules, { model: 'zzz' }, { files: ['a', 'b', 'c'] }));
  assert.doesNotThrow(() => policyRules.checkWriteLimits({ ...baseRules, writeLimits: undefined }, haiku, { files: ['a', 'b', 'c'] }));
  assert.doesNotThrow(() => policyRules.checkWriteLimits(baseRules, haiku, null));
  assert.doesNotThrow(() => policyRules.checkWriteLimits(baseRules, { model: 'sonnet' }, { files: ['a', 'b', 'c'] }));
  assert.doesNotThrow(() => policyRules.checkWriteLimits(baseRules, haiku, { files: ['a', 'b'], tests: ['t'] }));
  assert.equal(errorOf(() => policyRules.checkWriteLimits(baseRules, haiku, { files: ['a'] })).message, 'Un worker haiku richiede un test mirato nel piano: senza test usa un agent Sonnet.');
  assert.equal(errorOf(() => policyRules.checkWriteLimits(baseRules, haiku, { files: ['a'], tests: [] })).message, 'Un worker haiku richiede un test mirato nel piano: senza test usa un agent Sonnet.');
  assert.equal(errorOf(() => policyRules.checkWriteLimits(baseRules, haiku, { files: ['a', 'b', 'c'], tests: ['t'] })).message,
    'Un worker haiku accetta al massimo 2 file per piano (3 dichiarati): usa un agent Sonnet o dividi il lavoro in fasi.');
  const noMax = { ...baseRules, writeLimits: { haiku: { requireTests: false } } };
  assert.doesNotThrow(() => policyRules.checkWriteLimits(noMax, haiku, { files: ['a', 'b', 'c', 'd'] }));
});

test('routingHint: prompt non valido, slash, dimensione e classe', t => {
  const root = project(t);
  const rules = { ...baseRules, mode: 'balanced', largeTask: { keywords: ['ampissimo'] },
    classes: { meccanica: { maxModel: 'haiku', keywords: ['rinomina'], preferred: ['implementazione-haiku'] }, build: { maxModel: 'sonnet', maxEffort: 'low', keywords: ['costruisci'], preferred: ['a', 'b'] } } };
  const hint = p => policyRules.routingHint(rules, root, p);
  assert.equal(hint('rinomina x'), 'Routing Caronte (balanced): classe probabile «meccanica» (ROUTING: meccanica): qualsiasi agent fino a haiku; preferisci lo specialista installato più adatto, altrimenti implementazione-haiku; se resta entro le soglie del coordinatore eseguilo direttamente; obblighi: ogni delega di scrittura in una fase ICM (ICM_RUN, ICM_STAGE) oppure, entro le soglie del percorso leggero, LAVORO_LEGGERO con piano e test mirato; le soglie misurano l\'estensione del piano, non la difficoltà: per un lavoro difficile ma piccolo scegli ICM; specialista al posto degli agent generici, ECC_QUERY ed ECC_TOOLS dagli strumenti FSR. Soglie dirette del coordinatore per turno: 0 righe, 0 file, 25 letture.');
  const small = hint('costruisci x');
  assert.match(small, /qualsiasi agent fino a sonnet\/low; .* altrimenti a o b;/);
  assert.doesNotMatch(small, /se resta entro/);
  assert.doesNotMatch(small, /lavoro ampio/);
  assert.equal(hint('niente di speciale'), null);
  assert.match(hint('rinomina ampissimo'), /lavoro ampio: prepara un run ICM \(skill sviluppo-icm\)/);
  assert.doesNotMatch(hint('rinomina ampissimo'), /se resta entro/);
  assert.match(hint('rinomina a.js e b.js'), /classe probabile/);
  assert.doesNotMatch(hint('rinomina a.js e b.js'), /se resta entro|lavoro ampio/);
  assert.doesNotMatch(hint('rinomina ' + 'x'.repeat(200)), /se resta entro/);
  assert.match(hint('rinomina x\n' + 'y'.repeat(1300)), /lavoro ampio/);
  assert.match(hint('rinomina a/b a/c a/d a/e a/f'), /lavoro ampio/);
  assert.doesNotMatch(hint('rinomina a/b a/c a/d a/e'), /lavoro ampio/);
  icm(root);
  for (const p of [undefined, null, 42, '', '   ', '/cmd rinomina', '  /cmd']) assert.equal(hint(p), null, String(p));
  const none = hint('niente di speciale');
  assert.match(none, /run ICM aperto \.icm\/task\/run\.json: prossima fase a/);
  assert.doesNotMatch(none, /se resta entro|classe probabile|obblighi/);
  assert.doesNotMatch(hint('costruisci x'), /se resta entro/);
  assert.match(hint('rinomina x'), /se resta entro le soglie del coordinatore eseguilo direttamente; run ICM aperto/);
});

test('inputMetadata: recinzioni, chiusure, duplicati e chiavi', () => {
  const m = hook.inputMetadata;
  const key = 'ICM_RUN: a';
  const cases = [
    ['```\n' + key + '\n```', {}], ['~~~\n' + key + '\n~~~', {}], ['  ```js\n' + key + '\n  ```', {}],
    ['````\n```\n' + key + '\n````', {}], ['````\n' + key + '\n```\n' + key + '\n````', {}],
    ['```\n~~~\n' + key + '\n~~~', {}], ['~~~\n```\n' + key + '\n```', {}],
    ['```\n```x\n' + key + '\n```', {}], ['```\n' + key, {}],
    ['```\n' + key + '\n``` \n' + key, { ICM_RUN: 'a' }], ['```\n' + key + '\n```\n' + key, { ICM_RUN: 'a' }],
    ['````\n' + key + '\n`````\nICM_STAGE: b', { ICM_STAGE: 'b' }],
    ['    ```\n' + key, { ICM_RUN: 'a' }], ['x ```\n' + key, { ICM_RUN: 'a' }],
    ['ICM_RUN:   spazi  \nICM_STAGE:z', { ICM_RUN: 'spazi', ICM_STAGE: 'z' }], ['ALTRO: x', {}], ['', {}],
  ];
  for (const [text, expected] of cases) assert.deepEqual(m(text), expected, text);
  assert.deepEqual(m('ALTRO: x\nICM_RUN: y', ['ALTRO']), { ALTRO: 'x' });
  assert.equal(errorOf(() => m(key + '\n' + key)).message, 'Metadato duplicato: ICM_RUN');
  assert.equal(errorOf(() => m('ICM_STAGE: 1\nICM_STAGE: 2')).message, 'Metadato duplicato: ICM_STAGE');
  assert.doesNotThrow(() => m('```\n' + key + '\n```\n' + key));
});

test('validate: coesistenza con ECC completo', t => {
  const root = project(t);
  const nativeCall = (prompt, extra = {}) => ({ tool_name: 'Agent', session_id: 'sessione-ecc', agent_id: 'n1', agent_type: 'ecc:planner', tool_input: { subagent_type: 'general-purpose', prompt, ...extra } });
  const ecc = fn => withEnv('CARONTE_ECC_FULL', '1', fn);
  assert.doesNotThrow(() => ecc(() => validate(nativeCall('fai qualcosa'), root)));
  assert.doesNotThrow(() => ecc(() => validate(nativeCall(undefined), root)));
  assert.throws(() => validate(nativeCall('fai qualcosa'), root));
  denied(() => ecc(() => validate(nativeCall('OBIETTIVO: x'), root)), /Mancano campi obbligatori/);
  denied(() => ecc(() => validate(nativeCall('fai qualcosa', { subagent_type: 'implementazione-sonnet' }), root)), /Inizia con OBIETTIVO/);
  const managed = { ...nativeCall('fai qualcosa'), agent_type: 'implementazione-sonnet' };
  denied(() => ecc(() => validate(managed, root)), /^Usa un profilo Caronte per una sotto-delega gestita dal kit\.$/);
  const top = { tool_name: 'Agent', session_id: 'sessione-ecc', tool_input: { subagent_type: 'general-purpose', prompt: 'fai qualcosa' } };
  assert.throws(() => ecc(() => validate(top, root)));
  const flow = policyRules.readState(root, 'sessione-ecc');
  fs.mkdirSync(path.dirname(flow.file), { recursive: true });
  fs.writeFileSync(flow.file, JSON.stringify({ nativeFlowAt: Date.now() }));
  assert.doesNotThrow(() => ecc(() => validate(top, root)));
  denied(() => ecc(() => validate({ ...top, tool_input: { subagent_type: 'ricerca-haiku', prompt: 'fai qualcosa' } }, root)), /Inizia con OBIETTIVO/);
  assert.doesNotThrow(() => ecc(() => validate(agent('ricerca-haiku', brief({ constraints: ['ROUTING: ricerca'] })), root)));
  fs.writeFileSync(flow.file, JSON.stringify({ nativeFlowAt: Date.now() - 3600000 }));
  assert.throws(() => ecc(() => validate(top, root)));
});

test('validate: INPUT_FILES, isolamento web e registrazione architetto', t => {
  require('./helpers/protected-host.cjs').protectedHost(t);
  t.mock.method(require('../.claude/routing/formal/planner.cjs'), 'gateCheck', () => null); // Fixture storica: isola le regole del brief dal planner.
  const root = project(t);
  icm(root);
  const ro = input => agent('ricerca-haiku', brief({ input, constraints: ['ROUTING: ricerca'] }));
  for (const bad of ['INPUT_FILES: {"a":1}', 'INPUT_FILES: [1]', 'INPUT_FILES: ["input.txt", 2]']) {
    denied(() => validate(ro([bad]), root), /^INPUT_FILES deve essere un array JSON di percorsi\.$/);
  }
  assert.throws(() => validate(ro(['INPUT_FILES: ["manca.txt"]']), root));
  assert.doesNotThrow(() => validate(ro(['INPUT_FILES: ["input.txt"]']), root));
  assert.doesNotThrow(() => validate(ro(['INPUT_FILES: []']), root));
  const web = agent('ricerca-web-haiku', brief({ constraints: ['ROUTING: ricerca'] }));
  withEnv('CARONTE_ISOLATION', undefined, () => denied(() => validate(web, root), /^ricerca-web-haiku richiede la modalità isolata attiva \(caronte isolate enable\)\.$/));
  withEnv('CARONTE_ISOLATION_MODULE', undefined, () => withEnv('CARONTE_ISOLATION', '1', () => denied(() => validate(web, root), /^BLOCCATO \(modulo-isolamento-mancante\)/)));
  // Solo architetto-icm registra il run: un altro profilo con ICM_RUN non apre scritture sotto .icm.
  const writer = file => ({ agent_id: 'a1', agent_type: delivery.ARCHITECT_PROFILE, tool_name: 'Write', tool_input: { file_path: file, content: 'x' }, cwd: root });
  validate(ro(['ICM_RUN: .icm/task/run.json', 'ICM_STAGE: a']), root);
  assert.throws(() => delivery.enforceWorker(root, writer('.icm/task/run.json')), /run del brief|registrat/i);
});

test('inputMetadata: chiusura rientrata e apertura con linguaggio, poi il metadato vero', () => {
  const m = hook.inputMetadata;
  assert.deepEqual(m('```\nICM_RUN: finto\n  ```\nICM_STAGE: vero'), { ICM_STAGE: 'vero' });
  assert.deepEqual(m('```json\nICM_RUN: finto\n```\nICM_STAGE: vero'), { ICM_STAGE: 'vero' });
});
