'use strict';
// Profilo Windows Sandbox (.wsb) assistito, opt-in (fase ICM 07_windows_sandbox, P6).
// Genera solo il file XML. Non avvia mai la VM e non esegue nulla: l'esito resta NON_VERIFICATO (V16).
const fs = require('node:fs');
const path = require('node:path');

const NON_VERIFICATO = 'NON_VERIFICATO';
const PROFILE_NAME = 'caronte-sandbox.wsb';
const GUEST_INPUT = 'C:\\Users\\WDAGUtilityAccount\\Desktop\\caronte-input';
const GUEST_OUTPUT = 'C:\\Users\\WDAGUtilityAccount\\Desktop\\caronte-output';

class SandboxError extends Error {
  constructor(category, message) { super(message); this.category = category; }
}

function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const fold = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
function sameOrInside(child, parent) {
  const c = fold(path.resolve(child)); const p = fold(path.resolve(parent));
  if (c === p) return true;
  const rel = path.relative(p, c);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Presenza passiva di Windows Sandbox: solo esistenza del file, nessun avvio. */
function detectWindowsSandbox(env = process.env, platform = process.platform, exists = fs.existsSync) {
  if (platform !== 'win32') return { present: false, reason: 'host non Windows: Windows Sandbox non disponibile' };
  const sysRoot = env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows';
  const exe = path.win32.join(sysRoot, 'System32', 'WindowsSandbox.exe');
  if (exists(exe)) return { present: true, reason: `trovato ${exe} (rilevamento passivo, la VM non e stata avviata)` };
  return { present: false, reason: `${exe} assente: funzionalita Windows Sandbox non abilitata o edizione non idonea` };
}

function checkPath(label, p, repoRoot) {
  if (typeof p !== 'string' || !p) throw new SandboxError('percorso-non-valido', `${label}: percorso mancante`);
  if (/[\0-\x1f]/.test(p)) throw new SandboxError('percorso-non-valido', `${label}: caratteri di controllo non ammessi`);
  if (/^[\\/]{2}/.test(p)) throw new SandboxError('percorso-unc-rifiutato', `${label}: i percorsi UNC (\\\\server\\share) non sono ammessi`);
  const abs = process.platform === 'win32' ? path.win32.isAbsolute(p) && /^[A-Za-z]:[\\/]/.test(p) : path.isAbsolute(p);
  if (!abs) throw new SandboxError('percorso-relativo', `${label}: il percorso deve essere assoluto`);
  const norm = path.resolve(p);
  let st;
  try { st = fs.lstatSync(norm); } catch { throw new SandboxError('percorso-inesistente', `${label}: la cartella non esiste`); }
  // lstat di ogni componente: link simbolici e giunzioni (reparse point) rifiutati
  for (let cur = norm; ; cur = path.dirname(cur)) {
    let s;
    try { s = fs.lstatSync(cur); } catch { throw new SandboxError('percorso-inesistente', `${label}: componente inesistente`); }
    if (s.isSymbolicLink()) throw new SandboxError('link-rifiutato', `${label}: contiene un link o reparse point (${cur})`);
    if (path.dirname(cur) === cur) break;
  }
  if (!st.isDirectory()) throw new SandboxError('non-cartella', `${label}: deve essere una cartella`);
  let real;
  try { real = fs.realpathSync.native(norm); } catch { throw new SandboxError('percorso-inesistente', `${label}: non risolvibile`); }
  if (fold(real) !== fold(norm)) throw new SandboxError('link-rifiutato', `${label}: percorso non canonico (link o reparse point)`);
  const segs = norm.split(/[\\/]+/).map((s) => s.toLowerCase());
  if (segs.includes('.git')) throw new SandboxError('git-rifiutato', `${label}: non ammesso un percorso con .git`);
  if (fs.existsSync(path.join(norm, '.git'))) throw new SandboxError('git-rifiutato', `${label}: contiene .git (radice di un repository)`);
  if (repoRoot && sameOrInside(repoRoot, norm)) throw new SandboxError('radice-repo-rifiutata', `${label}: coincide con o contiene la radice del repository`);
  if (repoRoot && (label === 'output' || label === 'out') && sameOrInside(norm, repoRoot)) throw new SandboxError('output-nel-repo', `${label}: non puo stare dentro la radice del repository`);
  return norm;
}

function buildXml(input, output) {
  const folder = (host, guest, ro) => `    <MappedFolder>\n      <HostFolder>${xmlEscape(host)}</HostFolder>\n      <SandboxFolder>${xmlEscape(guest)}</SandboxFolder>\n      <ReadOnly>${ro ? 'true' : 'false'}</ReadOnly>\n    </MappedFolder>`;
  return `<Configuration>
  <vGPU>Disable</vGPU>
  <Networking>Disable</Networking>
  <ClipboardRedirection>Disable</ClipboardRedirection>
  <PrinterRedirection>Disable</PrinterRedirection>
  <AudioInput>Disable</AudioInput>
  <VideoInput>Disable</VideoInput>
  <ProtectedClient>Enable</ProtectedClient>
  <MappedFolders>
${folder(input, GUEST_INPUT, true)}
${folder(output, GUEST_OUTPUT, false)}
  </MappedFolders>
</Configuration>
`;
}

/**
 * Genera il file .wsb. Non avvia nulla. Lancia SandboxError sui rifiuti.
 * opts: { input, output, outDir, repoRoot, env, platform, exists }
 */
function generateProfile(opts) {
  const repoRoot = opts.repoRoot ? path.resolve(opts.repoRoot) : null;
  const input = checkPath('input', opts.input, repoRoot);
  const output = checkPath('output', opts.output, repoRoot);
  if (fold(input) === fold(output)) throw new SandboxError('input-uguale-output', 'input e output devono essere cartelle distinte');
  if (sameOrInside(output, input)) throw new SandboxError('output-dentro-input', 'output non puo stare dentro input');
  if (sameOrInside(input, output)) throw new SandboxError('input-dentro-output', 'input non puo stare dentro output');
  const outDir = checkPath('out', opts.outDir, repoRoot);
  if (sameOrInside(outDir, input) || sameOrInside(input, outDir)) throw new SandboxError('out-sovrapposto', 'la cartella del profilo non puo sovrapporsi all\'input');
  if (sameOrInside(outDir, output) || sameOrInside(output, outDir)) throw new SandboxError('out-sovrapposto', 'la cartella del profilo non puo sovrapporsi all\'output');
  const detection = detectWindowsSandbox(opts.env, opts.platform, opts.exists);
  const xml = buildXml(input, output);
  const file = path.join(outDir, PROFILE_NAME);
  try { fs.writeFileSync(file, xml, { flag: 'wx', encoding: 'utf8' }); } catch (e) {
    if (e.code === 'EEXIST') throw new SandboxError('profilo-esistente', `${file} esiste gia: non sovrascritto`);
    throw e;
  }
  const reason = detection.present
    ? 'profilo generato; la VM non e stata avviata e V16 non e stata eseguita'
    : `profilo generato; ${detection.reason}; V16 non eseguita`;
  return { status: NON_VERIFICATO, file, input, output, sandboxPresent: detection.present, reason, detection };
}

module.exports = { generateProfile, detectWindowsSandbox, xmlEscape, buildXml, SandboxError, NON_VERIFICATO, PROFILE_NAME, GUEST_INPUT, GUEST_OUTPUT };
