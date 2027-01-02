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
const lock = require('./state.cjs');
const formal = require('./formal/config.cjs');
const budget = require('./formal/budget.cjs');
const { sampleOf } = require('./telemetry.cjs');
const { SUPPORTED } = require('./quality-receipt.cjs');

const PENDING_MS = 10 * 60 * 1000;
const VALID_MS = 24 * 60 * 60 * 1000;
const MAX_TOKENS = 3000000;
const VERSION = 2;
// L'hook Stop rinuncia presto se lo stato è occupato; un comando dell'utente attende di più.
const STOP_WAIT_MS = 250;
const COMMAND_WAIT_MS = 1000;
const ACTIVE = ['pending', 'on', 'waiting'];
const UNTRACKED_SHOWN = 5;
// Le ricevute ICM nuove nascono durante la catena e icm.cjs ne ricontrolla il contenuto: non contano come file estranei.
const RECEIPT = /^\?\? (?:.*\/)?\.state-[^/]+\//;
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

// Claude Code scrive più righe per lo stesso messaggio: con un identificativo il consumo si conta una volta sola.
function tokenUsage(records) {
  const found = new Map();
  records.forEach((r, index) => {
    const u = r.type === 'assistant' && r.message && r.message.usage;
    if (u) found.set(r.message.id || index, num(u.input_tokens) + num(u.output_tokens) + num(u.cache_creation_input_tokens));
  });
  return [...found.values()].reduce((sum, value) => sum + value, 0);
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

// Policy e limiti con cui l'approvazione è stata data: se cambiano, l'approvazione non vale più.
function policyDigest(root, env = process.env) {
  const rules = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, '.claude/routing/policy.json'))).digest('hex');
  return formal.digestOf({ rules, formal: formal.loadPolicy({ root, env }).digest, limits: { VALID_MS, MAX_TOKENS, PENDING_MS } });
}

function digest(root, manifestRel) {
  const buf = fs.readFileSync(path.resolve(root, manifestRel));
  const data = JSON.parse(buf.toString('utf8'));
  const h = crypto.createHash('sha256').update(buf);
  for (const s of data.stages) h.update(fs.readFileSync(path.resolve(root, s.contract)));
  const rules = policyDigest(root);
  return { data, policyDigest: rules, fingerprint: h.update(rules).digest('hex') };
}

// Pulito vuol dire senza modifiche e senza file nuovi non ignorati: anche un file non tracciato può cambiare l'esito delle fasi.
function gitState(root) {
  const args = ['--no-optional-locks', 'status', '--porcelain', '-z', '--untracked-files=all'];
  const res = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  const entries = String(res.stdout || '').split('\0').filter((e) => e && !RECEIPT.test(e));
  return { clean: res.status === 0 && !entries.length, untracked: entries.filter((e) => e.startsWith('?? ')).map((e) => e.slice(3)) };
}

function untrackedText(names) {
  const more = names.length > UNTRACKED_SHOWN ? ` e altri ${names.length - UNTRACKED_SHOWN}` : '';
  return `file non tracciati: ${names.slice(0, UNTRACKED_SHOWN).join(', ')}${more}`;
}

function fingerprint(root, manifestRel) {
  const d = digest(root, manifestRel);
  const sc = staticCheck(d.data);
  return { fingerprint: d.fingerprint, policyDigest: d.policyDigest, short: d.fingerprint.slice(0, 8), formB: sc.formB, rejected: sc.rejected, ...gitState(root) };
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

// ---- Transazioni sullo stato ----
const worktreeOf = (root) => norm(fs.realpathSync.native(root));

// Uno stato v1 non autorizza più nulla: chi era attivo si ferma e serve una nuova conferma. Una versione futura non è leggibile.
function migrate(st) {
  if (!st || st.version === VERSION) return st;
  if (st.version !== undefined) return null;
  const next = { ...st, version: VERSION, revision: 0, stopEpoch: 0, lastEventId: null };
  if (!ACTIVE.includes(st.status)) return next;
  return { ...next, status: st.status === 'pending' ? 'off' : 'paused', reason: 'stato v1, serve nuova conferma', migrated: true };
}

const loadState = (root, session) => migrate(readState(root, session));

// change(corrente) ritorna il nuovo stato, o null se non c'è nulla da scrivere. Ogni scrittura avanza la revisione.
function transact(root, session, change, timeoutMs = COMMAND_WAIT_MS) {
  const file = statePath(root, session);
  if (!file) throw new Error('sessione non valida');
  return lock.withLock(`${file}.lock`, () => {
    const current = loadState(root, session);
    const next = change(current);
    if (!next) return null;
    const { migrated, ...fields } = next;
    const saved = { ...fields, version: VERSION, revision: (current ? current.revision : 0) + 1 };
    writeState(root, session, saved);
    return saved;
  }, { timeoutMs });
}

// Scrive solo se nessuno ha cambiato lo stato dopo la lettura: uno stop arrivato nel frattempo vince sempre.
function commitIf(root, session, seen, next) {
  const same = (cur) => Boolean(cur) && cur.revision === seen.revision && cur.stopEpoch === seen.stopEpoch;
  return transact(root, session, (cur) => (same(cur) ? next : null), STOP_WAIT_MS);
}

const stopState = (st, reason) => ({ ...st, status: 'off', reason, stopEpoch: st.stopEpoch + 1 });

// Identità dell'evento Stop: due notifiche dello stesso turno sono lo stesso evento. undefined se il transcript è ambiguo.
function eventId(event, records) {
  const answers = records.filter((r) => r.type === 'assistant');
  const last = answers.length ? answers[answers.length - 1].uuid : 'nessuna risposta';
  if (typeof last !== 'string' || !last) return undefined;
  return formal.digestOf([event.session_id, String(event.transcript_path), answers.length, last]);
}

function newState(root, event, cmd, fp, now) {
  return {
    worktree: worktreeOf(root), policyDigest: fp.policyDigest, lastEventId: null,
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
  if (fp.untracked.length) return untrackedText(fp.untracked);
  if (!fp.clean) return 'Git non pulito';
  return { fp };
}

function approve(root, event, cmd, now) {
  const res = refusal(root, event, cmd);
  if (typeof res === 'string') return { message: `Approvazione rifiutata: ${res}` };
  transact(root, event.session_id, (cur) => ({ ...newState(root, event, cmd, res.fp, now), stopEpoch: cur ? cur.stopEpoch : 0 }));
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
  return bindingProblem(root, state);
}

// L'approvazione vale per una sola coppia worktree e policy e per una sola impronta.
function bindingProblem(root, st) {
  const current = digest(root, st.manifest);
  if (st.policyDigest !== current.policyDigest || st.worktree !== worktreeOf(root)) return 'policy cambiata';
  return current.fingerprint === st.fingerprint ? null : 'impronta cambiata';
}

function confirmPending(root, state, event, now) {
  const refuse = (why) => {
    commitIf(root, event.session_id, state, { ...state, status: 'off', reason: why });
    return { ok: false, out: { systemMessage: `Approvazione rifiutata: ${why}` } };
  };
  let why, next, form;
  try {
    const records = readRecords(event.transcript_path);
    why = eventId(event, records) ? pendingProblem(root, state, records, now) : 'transcript ambiguo';
    next = activate(state, root, records, now);
    form = formLine(staticCheck(digest(root, state.manifest).data).formB);
  } catch { why = 'transcript o manifest illeggibili'; }
  if (why) return refuse(why);
  return { ok: true, state: next, banner: `Autopilota attivo su ${state.manifest} fino a ${next.expiresAt}.\n${form}\nPer fermarlo: autopilota stop` };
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

const V1_MESSAGE = {
  off: 'Approvazione v1 annullata: serve nuova conferma.',
  paused: 'Autopilota in pausa: stato v1, serve nuova conferma.',
};

function pausedByPrompt(event, st) {
  if (st.migrated) return { next: st, message: V1_MESSAGE[st.status] };
  if (st.status === 'pending') {
    const reason = 'approvazione superata da un altro prompt';
    return { next: { ...st, status: 'off', reason }, message: `Approvazione annullata: ${reason}.` };
  }
  if (interrupted(st, event.transcript_path)) {
    const next = { ...st, status: 'paused', reason: 'continuazione interrotta da Claude Code' };
    return { next, message: `Claude Code ha interrotto la continuazione automatica: autopilota in pausa. ${resumeHint(st)}` };
  }
  const reason = "prompt dell'utente";
  return { next: { ...st, status: 'paused', reason }, message: `Autopilota in pausa: ${reason}. ${resumeHint(st)}` };
}

function plainPrompt(root, event) {
  let message = null;
  transact(root, event.session_id, (st) => {
    if (!st || !(st.migrated || ACTIVE.includes(st.status))) return null;
    const paused = pausedByPrompt(event, st);
    message = paused.message;
    return paused.next;
  });
  return message && { message };
}

function stopPrompt(root, event) {
  const stopped = transact(root, event.session_id, (st) => st && stopState(st, "stop dell'utente"));
  return stopped && { message: 'Autopilota fermato.' };
}

function statoPrompt(root, event) {
  const st = loadState(root, event.session_id);
  if (!st) return { message: 'Autopilota: nessuno stato.' };
  return { message: `Autopilota ${st.status}: ${st.manifest}, continuazioni ${st.continuations}/${st.maxContinuations}, scadenza ${st.expiresAt}.` };
}

const PROMPT_HANDLERS = { stop: stopPrompt, stato: statoPrompt };

function onPrompt(root, event, now) {
  const text = String(event.prompt || '');
  if (isNonHumanPrompt(text)) return null;
  const cmd = parseCommand(text);
  if (cmd && cmd.kind === 'approve') return answering(() => approve(root, event, cmd, now));
  if (!statePath(root, event.session_id)) return null;
  const handler = cmd ? PROMPT_HANDLERS[cmd.kind] : plainPrompt;
  return answering(() => handler(root, event));
}

// Un comando che non ha potuto cambiare lo stato non va perso in silenzio.
function answering(action) {
  try { return action(); } catch (error) {
    if (error.code !== 'FV_BUSY') throw error;
    return { message: 'Autopilota: stato occupato, comando non eseguito. Ripetilo; per fermare subito usa Esc.' };
  }
}

function continuationReason(run, stageId, root, manifest, selectedProfile) {
  const s = run.data.stages.find((x) => x.id === stageId);
  const dir = stageDirs(s).dir;
  const lines = [
    `Autopilota: prosegui la catena ICM con la fase [ICM:${manifest}/${stageId}], profilo ${selectedProfile || s.profile || 'da scegliere con FSR'}, classe ${s.class || 'da stabilire'}.`,
    `1. Esegui node .claude/routing/icm.cjs gate ${manifest} ${stageId}.`,
    '2. Prepara il brief con le sei sezioni OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA, con ROUTING, ICM_RUN e ICM_STAGE e, per una delega di scrittura, RIUSO.',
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
// Se lo stato è cambiato durante i controlli, vale quello nuovo: nessuna scrittura e nessuna continuazione.
class Superseded extends Error {}
// Istanza privata creata esclusivamente quando il CAS della continuazione non scrive.
class ContinuationSuperseded extends Superseded {
  constructor() { super(); Object.defineProperty(this, 'budgetNotStarted', { value: true }); }
}
function commitContext(ctx) {
  return commitIf(ctx.root, ctx.event.session_id, ctx.st, { ...ctx.st, lastEventId: ctx.eventId || ctx.st.lastEventId });
}
function save(ctx) {
  if (!commitContext(ctx)) throw new Superseded();
}
function saveContinuation(ctx) {
  if (!commitContext(ctx)) throw new ContinuationSuperseded();
}
function guardedEmission(ctx, requestId) {
  try { return emit(ctx, requestId); } catch (error) {
    if (error instanceof ContinuationSuperseded) throw error;
    // Non propagare attestazioni di mancato avvio da errori I/O o dipendenze.
    const uncertain = new Error('Esito della continuazione incerto.', { cause: error });
    if (error?.code === 'FV_BUSY') uncertain.code = 'FV_BUSY';
    throw uncertain;
  }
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

const INVALID = {
  'policy cambiata': 'Autopilota fermato: policy cambiata.',
  'impronta cambiata': 'Autopilota fermato: manifest o contratti modificati.',
  'manifest non valido': 'Autopilota fermato: manifest non valido.',
};
function invalidReason(ctx) {
  try {
    const problem = bindingProblem(ctx.root, ctx.st);
    if (!problem) ctx.run = icm.loadRun(ctx.root, ctx.st.manifest);
    return problem;
  } catch { return 'manifest non valido'; }
}

function checkValidity(ctx) {
  if (ctx.now > Date.parse(ctx.st.expiresAt)) return end(ctx, 'off', 'scaduto', 'Autopilota scaduto: fermato.');
  const problem = invalidReason(ctx);
  return problem ? end(ctx, 'off', problem, INVALID[problem]) : undefined;
}

function checkTranscript(ctx) {
  try { ctx.records = readRecords(ctx.event.transcript_path); } catch { return pause(ctx, 'transcript illeggibile', 'Autopilota in pausa: transcript illeggibile.'); }
  ctx.eventId = eventId(ctx.event, ctx.records);
  if (!ctx.eventId) return pause(ctx, 'transcript ambiguo', 'Autopilota in pausa: transcript ambiguo.');
  // Evento ripetuto: la prima consegna ha già deciso.
  if (ctx.eventId === ctx.st.lastEventId) return { out: null };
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
  if (ctx.run.data.requireSchedule === true) {
    let waiting = false, blocked = null, failedDependency = null;
    for (const candidate of status.stages.filter(s => !s.ok)) {
      const decision = icm.consult(ctx.run, candidate.id, { requireAuthority: true });
      if (decision.outcome === 'ready') {
        ctx.next = candidate.id; ctx.stage = candidate; ctx.profile = decision.slot.profile;
        return undefined;
      }
      if (decision.outcome === 'waiting') {
        waiting = true;
        failedDependency ||= (decision.semanticStages || []).find(id => status.stages.find(stage => stage.id === id)?.evidence?.status === 'fail');
      }
      else blocked = decision.code;
    }
    if (blocked === 'FV_SCHEDULE_AUTHORITY_UNAVAILABLE') {
      const diagnostic = icm.consult(ctx.run, ctx.next);
      if (diagnostic.code === 'FV_PLAN_UNSAT') return pause(ctx, 'piano insolubile', 'Autopilota in pausa: FV_PLAN_UNSAT.');
      if (diagnostic.code !== 'FV_PLAN_SAT' && diagnostic.code !== null) blocked = diagnostic.code;
    }
    if (blocked) return pause(ctx, 'soluzione non disponibile', 'Autopilota in pausa: ' + blocked + '.');
    if (failedDependency) return pause(ctx, 'dipendenza fallita', `Autopilota in pausa: dipendenza ${failedDependency} fallita.`);
    if (waiting) { ctx.st.status = 'waiting'; ctx.st.reason = 'attesa precedenze o risorse'; save(ctx); return { out: null }; }
  }
  ctx.stage = status.stages.find((s) => s.id === ctx.next);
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

const STEPS = [checkValidity, checkTranscript, checkWaiting, checkNext, checkHuman, checkAttempts, checkStalls, checkLimits, checkInterruption];

// Consumo della continuazione precedente: i messaggi del coordinatore arrivati dopo il suo avvio.
function settleContinuation(ctx) {
  const last = ctx.st.lastBlock;
  if (!last || !last.request) return;
  const session = ctx.event.session_id;
  const answers = ctx.records.filter((r) => r.type === 'assistant').slice(last.assistantCount);
  const samples = answers.map((r) => sampleOf(r, session)).filter(Boolean);
  try {
    budget.observe(ctx.root, session, (ledger, idOf) => {
      const id = idOf(last.request);
      return samples.length ? budget.settle(ledger, { id, evidence: 'misurato', samples }) : budget.markUnknown(ledger, { id });
    });
  } catch { /* la quota resta trattenuta */ }
}

// Prenota la continuazione prima di emetterla; se nel frattempo lo stato è cambiato la prenotazione si annulla.
function block(ctx) {
  settleContinuation(ctx);
  const requestId = `continuazione:${ctx.st.stopEpoch}:${ctx.st.revision}`;
  const request = { session: ctx.event.session_id, requestId, requestDigest: ctx.eventId, kind: 'continuazione' };
  try { return budget.guarded(ctx.root, request, () => guardedEmission(ctx, requestId)).value; } catch (error) {
    if (!(error instanceof budget.BudgetError)) throw error;
    return pause(ctx, 'limite budget', `Autopilota in pausa: ${error.message}`).out;
  }
}

function emit(ctx, request) {
  const st = ctx.st;
  const ev = ctx.stage.evidence;
  st.continuations += 1;
  st.lastNext = ctx.next;
  st.lastAt = ev ? ev.at : null;
  st.lastBlock = { at: iso(ctx.now), assistantCount: ctx.assistantCount, request };
  saveContinuation(ctx);
  return { decision: 'block', reason: continuationReason(ctx.run, ctx.next, ctx.root, st.manifest, ctx.profile) };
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

function stopFlow(root, event, now, seen) {
  if (seen.migrated) {
    commitIf(root, event.session_id, seen, seen);
    return { systemMessage: V1_MESSAGE[seen.status] };
  }
  if (seen.status !== 'pending') return runSteps({ root, event, now, st: { ...seen } });
  const confirmed = confirmPending(root, seen, event, now);
  return confirmed.ok ? withBanner(runSteps({ root, event, now, st: confirmed.state }), confirmed.banner) : confirmed.out;
}

// Un errore non continua mai la catena: se possibile la mette in pausa.
function failedStop(root, event, seen, error) {
  if (error instanceof Superseded) return null;
  if (error.code === 'FV_BUSY') return { systemMessage: 'Autopilota: stato occupato, nessuna continuazione.' };
  try { commitIf(root, event.session_id, seen, { ...seen, status: 'paused', reason: 'errore interno' }); } catch { /* resta il messaggio */ }
  return { systemMessage: 'Autopilota in pausa: errore interno.' };
}

function onStop(root, event, now) {
  if (event.agent_id) return null;
  const seen = loadState(root, event.session_id);
  if (!seen || !(seen.migrated || ACTIVE.includes(seen.status))) return null;
  try { return stopFlow(root, event, now, seen); } catch (error) { return failedStop(root, event, seen, error); }
}

function cliFingerprint(root, manifest, out, err) {
  let fp;
  try { fp = fingerprint(root, manifest); } catch (e) { err(`errore: ${e.message}`); return 1; }
  out(`impronta: ${fp.fingerprint}`);
  out(formLine(fp.formB));
  fp.rejected.forEach((r) => err(`fase rifiutata ${r.id}: ${r.reason}`));
  if (fp.untracked.length) err(untrackedText(fp.untracked));
  if (!fp.clean) err('Git non pulito');
  if (fp.rejected.length || !fp.clean) return 1;
  out(`autopilota approva ${manifest} ${fp.short}`);
  return 0;
}

function cliStop(root, session, out, err) {
  try {
    const known = statePath(root, session) && transact(root, session, (st) => st && stopState(st, 'stop da CLI'));
    out(known ? 'Autopilota fermato.' : 'nessuno stato');
    return 0;
  } catch (e) { err(`Autopilota NON fermato: ${e.message}`); return 1; }
}

const COMMANDS = new Map([['fingerprint', cliFingerprint], ['stop', cliStop]]);

function main(argv, env = process.env, out = (s) => console.log(s), err = (s) => console.error(s)) {
  const fn = COMMANDS.get(argv[0]);
  if (!fn || !argv[1] || argv.length !== 2) { err(USAGE); return 2; }
  return fn(env.CLAUDE_PROJECT_DIR || process.cwd(), argv[1], out, err);
}

module.exports = {
  NON_HUMAN_PREFIXES, parseCommand, isNonHumanPrompt, isHumanRecord, lastHumanPrompt, openBackgroundDelegations,
  tokenUsage, isCodeStage, literalsOf, staticCheck, policyDigest, fingerprint, statePath, readState, writeState, migrate,
  transact, commitIf, eventId, approve,
  confirmPending, onPrompt, onStop, continuationReason, main,
};

if (require.main === module) process.exitCode = main(process.argv.slice(2));
