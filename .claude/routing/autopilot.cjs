'use strict';
// Autopilota ICM: modulo puro, senza sessioni Claude, rete o shell (solo git locale).
// Stati: pending|on|waiting|paused|done|off. L'approvazione passa da pending e diventa on
// solo con la doppia prova (prompt registrato == ultimo prompt umano del transcript, impronta invariata).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const icm = require('./icm.cjs');
const policy = require('./policy.cjs');
const { SUPPORTED } = require('./quality-receipt.cjs');

const PENDING_MS = 10 * 60 * 1000;
const VALID_MS = 24 * 60 * 60 * 1000;
const MAX_TOKENS = 3000000;
const NON_HUMAN_PREFIXES = ['<' + 'task-notification>', 'Another Claude session sent a message:', '<agent-message from="'];
const COMMAND = /^autopilota (?:approva (\S+) ([0-9a-f]{8})|(stato)|(stop))$/;
const LITERAL = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`([^`$\\]*)`/g;
const USAGE = 'Uso: node .claude/routing/autopilot.cjs fingerprint <manifest> | stop <session_id>';

const iso = (ms) => new Date(ms).toISOString();
const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '');
const num = (v) => (typeof v === 'number' ? v : 0);
const formLine = (formB) => `verify wrapper (forma b): ${formB.length ? formB.join(',') : 'nessuno'}`;

function parseCommand(text) {
  const m = COMMAND.exec(String(text).trim());
  if (!m) return null;
  if (m[1]) return { kind: 'approve', manifest: m[1], short: m[2] };
  return { kind: m[3] ? 'stato' : 'stop' };
}

function isNonHumanPrompt(text) {
  const t = String(text).trim();
  return NON_HUMAN_PREFIXES.some((p) => t.startsWith(p));
}

function isMetaRecord(r) {
  return !!(r.isMeta || r.sourceToolAssistantUUID || r.isCompactSummary);
}

function humanOrigin(r) {
  return !r.origin || r.origin.kind === 'human';
}

function isHumanRecord(r) {
  if (!r || r.type !== 'user' || isMetaRecord(r)) return false;
  const c = r.message && r.message.content;
  return typeof c === 'string' && !isNonHumanPrompt(c) && humanOrigin(r);
}

function parseLine(line) {
  try { return JSON.parse(line); } catch { return null; }
}

function readRecords(file) {
  return fs.readFileSync(file, 'utf8').split('\n').map(parseLine).filter((r) => r && typeof r === 'object');
}

function lastHumanOf(records) {
  const humans = records.filter(isHumanRecord);
  return humans.length ? humans[humans.length - 1].message.content : null;
}

function lastHumanPrompt(file) {
  return lastHumanOf(readRecords(file));
}

function contentBlocks(r) {
  return r.message && Array.isArray(r.message.content) ? r.message.content : [];
}

// Una delega e' in background se il risultato del tool lo dice (l'input non e' affidabile).
function isIdResult(b) {
  return !!b && b.type === 'tool_result' && !!b.tool_use_id;
}

function launchedIds(r) {
  const t = r.toolUseResult;
  if (!t || typeof t !== 'object') return [];
  if (t.status !== 'async_launched' && typeof t.resumedAgentId !== 'string') return [];
  return contentBlocks(r).filter(isIdResult).map((b) => b.tool_use_id);
}

function notificationText(r) {
  if (r.type === 'user') return typeof (r.message && r.message.content) === 'string' ? r.message.content : '';
  const a = r.attachment;
  return a && a.type === 'queued_command' && typeof a.prompt === 'string' ? a.prompt : '';
}

function notifiedIds(r) {
  return [...notificationText(r).matchAll(/<tool-use-id>([^<]+)<\/tool-use-id>/g)].map((m) => m[1]);
}

function openBackgroundDelegations(records) {
  const open = new Set();
  for (const r of records) {
    if (r.type === 'user') launchedIds(r).forEach((id) => open.add(id));
    if (r.type === 'user' || r.type === 'attachment') notifiedIds(r).forEach((id) => open.delete(id));
  }
  return [...open];
}

function tokenUsage(records) {
  return records.reduce((sum, r) => {
    const u = r.type === 'assistant' && r.message && r.message.usage;
    return u ? sum + num(u.input_tokens) + num(u.output_tokens) + num(u.cache_creation_input_tokens) : sum;
  }, 0);
}

function isCodeStage(s) {
  return s.code === true || s.outputs.some((o) => SUPPORTED.has(path.extname(o)));
}

function literalsOf(source) {
  return [...String(source).matchAll(LITERAL)].map((m) => norm([m[1], m[2], m[3]].find((g) => g !== undefined)));
}

function stageDirs(s) {
  const dir = path.posix.dirname(norm(s.contract));
  return { dir, runDir: path.posix.dirname(dir), id: path.posix.basename(dir) };
}

function checkFormB(source, d, others) {
  if (!source.includes('quality-receipt.cjs')) return 'nessuna forma valida (manca quality-receipt.cjs)';
  const lits = literalsOf(source);
  if (!lits.includes('check')) return 'forma b: manca check';
  if (!lits.includes(d.dir) && !(lits.includes(d.id) && lits.includes(d.runDir))) return 'forma b: manca dir o id+runDir';
  const cited = others.find((o) => lits.includes(o.dir) || lits.includes(o.id));
  return cited ? `forma b: cita la fase ${cited.id}` : null;
}

function isDirectForm(args, d) {
  return args[0] === '.claude/routing/quality-receipt.cjs' && args[1] === 'check' && args[2] === d.dir;
}

function isWrapperForm(args) {
  return args.length === 2 && (args[0] === '-e' || args[0] === '--eval');
}

function verifyForm(s, d, others) {
  const v = s.verify || {};
  const args = Array.isArray(v.args) ? v.args : [];
  if (v.command !== 'node') return { reason: 'verify non node' };
  if (isDirectForm(args, d)) return { form: 'a' };
  if (isWrapperForm(args)) {
    const reason = checkFormB(String(args[1]), d, others);
    return reason ? { reason } : { form: 'b' };
  }
  return { reason: 'nessuna forma valida (manca quality-receipt.cjs)' };
}

function hasReceiptOutputs(s, dir) {
  const outs = s.outputs.map(norm);
  return outs.includes(`${dir}/output/quality.json`) && outs.includes(`${dir}/output/review.json`);
}

function staticCheck(data) {
  const formB = [];
  const rejected = [];
  for (const s of data.stages.filter(isCodeStage)) {
    const d = stageDirs(s);
    const others = data.stages.filter((o) => o !== s).map(stageDirs);
    const res = hasReceiptOutputs(s, d.dir) ? verifyForm(s, d, others) : { reason: 'output quality.json/review.json mancanti' };
    if (res.reason) rejected.push({ id: s.id, reason: res.reason });
    else if (res.form === 'b') formB.push(s.id);
  }
  return { formB, rejected };
}

function digest(root, manifestRel) {
  const buf = fs.readFileSync(path.resolve(root, manifestRel));
  const data = JSON.parse(buf.toString('utf8'));
  const h = crypto.createHash('sha256').update(buf);
  for (const s of data.stages) h.update(fs.readFileSync(path.resolve(root, s.contract)));
  return { data, fingerprint: h.digest('hex') };
}

function fingerprint(root, manifestRel) {
  const d = digest(root, manifestRel);
  const sc = staticCheck(d.data);
  const clean = spawnSync('git', ['diff', '--quiet', 'HEAD', '--'], { cwd: root }).status === 0;
  return { fingerprint: d.fingerprint, short: d.fingerprint.slice(0, 8), formB: sc.formB, rejected: sc.rejected, clean };
}

function statePath(root, session) {
  const tree = policy.treeFile(root, session);
  return tree ? tree.replace(/-tree\.json$/, '-autopilot.json') : null;
}

function readState(root, session) {
  const file = statePath(root, session);
  if (!file) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function writeState(root, session, state) {
  const file = statePath(root, session);
  if (!file) throw new Error('sessione non valida');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function newState(event, cmd, fp, now) {
  return {
    session: event.session_id, manifest: cmd.manifest, fingerprint: fp.fingerprint, status: 'pending', reason: null,
    prompt: String(event.prompt).trim(), promptAt: iso(now), pendingExpiresAt: iso(now + PENDING_MS),
    approvedAt: null, expiresAt: null, continuations: 0, maxContinuations: 0, tokenBase: 0, maxTokens: MAX_TOKENS,
    attempts: {}, lastNext: null, lastAt: null, stalls: 0, lastBlock: null,
  };
}

function refusal(root, event, cmd) {
  if (!statePath(root, event.session_id)) return 'sessione non valida';
  let fp;
  try {
    icm.loadRun(root, cmd.manifest);
    fp = fingerprint(root, cmd.manifest);
  } catch { return 'manifest o contratti non validi'; }
  if (fp.short !== cmd.short) return 'impronta diversa da quella corrente';
  if (fp.rejected.length) return `fase rifiutata ${fp.rejected.map((r) => `${r.id}: ${r.reason}`).join('; ')}`;
  if (!fp.clean) return 'Git non pulito';
  return { fp };
}

function approve(root, event, cmd, now) {
  const res = refusal(root, event, cmd);
  if (typeof res === 'string') return { message: `Approvazione rifiutata: ${res}` };
  writeState(root, event.session_id, newState(event, cmd, res.fp, now));
  return { message: `Approvazione registrata: si attiva a fine turno dopo la verifica del transcript.\n${formLine(res.fp.formB)}` };
}

function activate(state, root, records, now) {
  const phases = icm.loadRun(root, state.manifest).data.stages.length;
  return {
    ...state, status: 'on', reason: null, approvedAt: iso(now), expiresAt: iso(now + VALID_MS), continuations: 0,
    maxContinuations: 2 * phases + 2, tokenBase: tokenUsage(records),
  };
}

function pendingProblem(root, state, records, now) {
  if (now > Date.parse(state.pendingExpiresAt)) return 'approvazione scaduta';
  const last = lastHumanOf(records);
  if (last === null || last.trim() !== state.prompt) return 'il prompt registrato non corrisponde al transcript';
  if (digest(root, state.manifest).fingerprint !== state.fingerprint) return 'impronta cambiata';
  return null;
}

function confirmPending(root, state, event, now) {
  const refuse = (why) => {
    writeState(root, event.session_id, { ...state, status: 'off', reason: why });
    return { ok: false, out: { systemMessage: `Approvazione rifiutata: ${why}` } };
  };
  try {
    const records = readRecords(event.transcript_path);
    const why = pendingProblem(root, state, records, now);
    if (why) return refuse(why);
    const next = activate(state, root, records, now);
    const form = formLine(staticCheck(digest(root, state.manifest).data).formB);
    return { ok: true, state: next, banner: `Autopilota attivo su ${state.manifest} fino a ${next.expiresAt}.\n${form}\nPer fermarlo: autopilota stop` };
  } catch { return refuse('transcript o manifest illeggibili'); }
}

function resumeHint(st) {
  return `Per riprendere: autopilota approva ${st.manifest} ${st.fingerprint.slice(0, 8)}`;
}

function interrupted(st, transcript) {
  if (!st.lastBlock) return false;
  try {
    return readRecords(transcript).filter((r) => r.type === 'assistant').length <= st.lastBlock.assistantCount;
  } catch { return false; }
}

function plainPrompt(root, event, st) {
  if (!st || !['pending', 'on', 'waiting'].includes(st.status)) return null;
  let status = 'paused';
  let reason = "prompt dell'utente";
  let message = `Autopilota in pausa: ${reason}. ${resumeHint(st)}`;
  if (st.status === 'pending') { status = 'off'; reason = 'approvazione superata da un altro prompt'; message = `Approvazione annullata: ${reason}.`; }
  else if (interrupted(st, event.transcript_path)) {
    reason = 'continuazione interrotta da Claude Code';
    message = `Claude Code ha interrotto la continuazione automatica: autopilota in pausa. ${resumeHint(st)}`;
  }
  writeState(root, event.session_id, { ...st, status, reason });
  return { message };
}

function stopPrompt(root, event, st) {
  if (!st) return null;
  writeState(root, event.session_id, { ...st, status: 'off', reason: "stop dell'utente" });
  return { message: 'Autopilota fermato.' };
}

function statoPrompt(root, event, st) {
  if (!st) return { message: 'Autopilota: nessuno stato.' };
  return { message: `Autopilota ${st.status}: ${st.manifest}, continuazioni ${st.continuations}/${st.maxContinuations}, scadenza ${st.expiresAt}.` };
}

const PROMPT_HANDLERS = { stop: stopPrompt, stato: statoPrompt };

function onPrompt(root, event, now) {
  const text = String(event.prompt || '');
  if (isNonHumanPrompt(text)) return null;
  const cmd = parseCommand(text);
  if (cmd && cmd.kind === 'approve') return approve(root, event, cmd, now);
  const handler = cmd ? PROMPT_HANDLERS[cmd.kind] : plainPrompt;
  return handler(root, event, readState(root, event.session_id));
}

function continuationReason(run, stageId, root, manifest) {
  const s = run.data.stages.find((x) => x.id === stageId);
  const dir = stageDirs(s).dir;
  const lines = [
    `Autopilota: prosegui la catena ICM con la fase [ICM:${manifest}/${stageId}], profilo ${s.profile || 'da scegliere con FSR'}, classe ${s.class || 'da stabilire'}.`,
    `1. Esegui node .claude/routing/icm.cjs gate ${manifest} ${stageId}.`,
    '2. Prepara il brief con le sei sezioni OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA, con ROUTING, ICM_RUN e ICM_STAGE.',
    '3. Delega in foreground (run_in_background false) allo specialista adatto.',
    `4. Dopo la consegna esegui node .claude/routing/icm.cjs check ${manifest} ${stageId}.`,
  ];
  if (isCodeStage(s)) lines.push(...codeLines(root, dir));
  lines.push("Se serve push su main, release o cancellazioni, fermati e chiedi all'utente.");
  return lines.join('\n');
}

function codeLines(root, dir) {
  const lines = ['Fase di codice: leggi il diff Git dei file toccati, poi registra la revisione.', `- node .claude/routing/quality-receipt.cjs review ${dir}`];
  if (fs.existsSync(path.join(root, 'tools/ub-quality/ub-quality.cjs'))) {
    lines.push(`- node tools/ub-quality/ub-quality.cjs --run --receipt ${dir} --test-command <test mirati del piano> <file di codice del piano>`);
  }
  lines.push('- Motiva i mutanti sopravvissuti con review --equivalent.');
  return lines;
}

// Passi dell'hook Stop. Ogni passo ritorna undefined (continua) oppure { out }.
function save(ctx) {
  writeState(ctx.root, ctx.event.session_id, ctx.st);
}

function end(ctx, status, reason, message) {
  ctx.st.status = status;
  ctx.st.reason = reason;
  save(ctx);
  return { out: { systemMessage: message } };
}

function pause(ctx, reason, message) {
  return end(ctx, 'paused', reason, `${message} ${resumeHint(ctx.st)}`);
}

function checkValidity(ctx) {
  const st = ctx.st;
  if (ctx.now > Date.parse(st.expiresAt)) return end(ctx, 'off', 'scaduto', 'Autopilota scaduto: fermato.');
  try {
    if (digest(ctx.root, st.manifest).fingerprint !== st.fingerprint) return end(ctx, 'off', 'impronta cambiata', 'Autopilota fermato: manifest o contratti modificati.');
    ctx.run = icm.loadRun(ctx.root, st.manifest);
  } catch { return end(ctx, 'off', 'manifest non valido', 'Autopilota fermato: manifest non valido.'); }
  try { ctx.records = readRecords(ctx.event.transcript_path); } catch { return pause(ctx, 'transcript illeggibile', 'Autopilota in pausa: transcript illeggibile.'); }
  ctx.assistantCount = ctx.records.filter((r) => r.type === 'assistant').length;
  return undefined;
}

function checkWaiting(ctx) {
  const open = openBackgroundDelegations(ctx.records);
  if (!open.length) { ctx.st.status = 'on'; return undefined; }
  ctx.st.status = 'waiting';
  ctx.st.reason = `deleghe in background: ${open.join(',')}`;
  save(ctx);
  return { out: null };
}

function checkNext(ctx) {
  const status = icm.status(ctx.run);
  ctx.next = status.next;
  if (!status.next) return end(ctx, 'done', null, 'Autopilota: catena completata.');
  ctx.stage = status.stages.find((s) => s.id === status.next);
  return undefined;
}

function checkHuman(ctx) {
  const human = ctx.run.data.stages.find((s) => s.id === ctx.next).human;
  if (!human) return undefined;
  const ask = typeof human === 'string' ? ` Domanda: ${human}` : '';
  return pause(ctx, 'fase umana', `Autopilota in pausa: la fase ${ctx.next} richiede l'utente.${ask}`);
}

function checkAttempts(ctx) {
  const ev = ctx.stage.evidence;
  if (!ev || ev.status !== 'fail') return undefined;
  const prev = ctx.st.attempts[ctx.next] || { count: 0, lastAt: null };
  if (ev.at === prev.lastAt) return undefined;
  const count = prev.count + 1;
  ctx.st.attempts[ctx.next] = { count, lastAt: ev.at };
  return count >= 2 ? pause(ctx, 'tentativi esauriti', `Autopilota in pausa: la fase ${ctx.next} e' fallita ${count} volte.`) : undefined;
}

function checkStalls(ctx) {
  const ev = ctx.stage.evidence;
  const same = ctx.next === ctx.st.lastNext && (ev ? ev.at : null) === ctx.st.lastAt;
  ctx.st.stalls = same ? ctx.st.stalls + 1 : 0;
  return ctx.st.stalls >= 2 ? pause(ctx, 'stallo', `Autopilota in pausa: la fase ${ctx.next} non avanza.`) : undefined;
}

function checkLimits(ctx) {
  const st = ctx.st;
  if (tokenUsage(ctx.records) - st.tokenBase > st.maxTokens) return pause(ctx, 'limite token', 'Autopilota in pausa: limite di token raggiunto.');
  if (st.continuations >= st.maxContinuations) return pause(ctx, 'limite continuazioni', 'Autopilota in pausa: limite di continuazioni raggiunto.');
  return undefined;
}

function checkInterruption(ctx) {
  const last = ctx.st.lastBlock;
  if (last && ctx.assistantCount <= last.assistantCount) {
    return pause(ctx, 'continuazione interrotta da Claude Code', 'Claude Code ha interrotto la continuazione automatica: autopilota in pausa.');
  }
  return undefined;
}

const STEPS = [checkValidity, checkWaiting, checkNext, checkHuman, checkAttempts, checkStalls, checkLimits, checkInterruption];

function block(ctx) {
  const st = ctx.st;
  const ev = ctx.stage.evidence;
  st.continuations += 1;
  st.lastNext = ctx.next;
  st.lastAt = ev ? ev.at : null;
  st.lastBlock = { at: iso(ctx.now), assistantCount: ctx.assistantCount };
  save(ctx);
  return { decision: 'block', reason: continuationReason(ctx.run, ctx.next, ctx.root, st.manifest) };
}

function withBanner(out, banner) {
  if (!banner) return out;
  if (!out) return { systemMessage: banner };
  if (out.decision) return { ...out, systemMessage: banner };
  return { systemMessage: `${banner}\n${out.systemMessage}` };
}

function runSteps(ctx) {
  for (const step of STEPS) {
    const res = step(ctx);
    if (res) return res.out;
  }
  return block(ctx);
}

function stopFlow(root, event, now) {
  if (event.agent_id) return null;
  let st = readState(root, event.session_id);
  if (!st || !['pending', 'on', 'waiting'].includes(st.status)) return null;
  let banner = null;
  if (st.status === 'pending') {
    const c = confirmPending(root, st, event, now);
    if (!c.ok) return c.out;
    st = c.state;
    banner = c.banner;
  }
  return withBanner(runSteps({ root, event, now, st }), banner);
}

function onStop(root, event, now) {
  try { return stopFlow(root, event, now); } catch { return null; }
}

function cliFingerprint(root, manifest, out, err) {
  let fp;
  try { fp = fingerprint(root, manifest); } catch (e) { err(`errore: ${e.message}`); return 1; }
  out(`impronta: ${fp.fingerprint}`);
  out(formLine(fp.formB));
  fp.rejected.forEach((r) => err(`fase rifiutata ${r.id}: ${r.reason}`));
  if (!fp.clean) err('Git non pulito');
  if (fp.rejected.length || !fp.clean) return 1;
  out(`autopilota approva ${manifest} ${fp.short}`);
  return 0;
}

function cliStop(root, session, out) {
  const st = readState(root, session);
  if (!st) { out('nessuno stato'); return 0; }
  writeState(root, session, { ...st, status: 'off', reason: 'stop da CLI' });
  out('Autopilota fermato.');
  return 0;
}

const COMMANDS = new Map([['fingerprint', cliFingerprint], ['stop', cliStop]]);

function main(argv, env = process.env, out = (s) => console.log(s), err = (s) => console.error(s)) {
  const fn = COMMANDS.get(argv[0]);
  if (!fn || !argv[1] || argv.length !== 2) { err(USAGE); return 2; }
  return fn(env.CLAUDE_PROJECT_DIR || process.cwd(), argv[1], out, err);
}

module.exports = {
  NON_HUMAN_PREFIXES, parseCommand, isNonHumanPrompt, isHumanRecord, lastHumanPrompt, openBackgroundDelegations,
  tokenUsage, isCodeStage, literalsOf, staticCheck, fingerprint, statePath, readState, writeState, approve,
  confirmPending, onPrompt, onStop, continuationReason, main,
};

if (require.main === module) process.exitCode = main(process.argv.slice(2));
