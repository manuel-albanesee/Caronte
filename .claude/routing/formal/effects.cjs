'use strict';
const fs = require('node:fs');
const path = require('node:path');
const HOST_ROOT = '/etc/caronte/formal';
// La classificazione usa i nomi del canale host, non il testo arbitrario dei comandi.
// La shell resta protetta anche quando sembra eseguire un test o una lettura.
const kinds = Object.freeze({
  Read: 'read', Glob: 'read', Grep: 'read',
  Write: 'edit', Edit: 'edit', MultiEdit: 'edit', NotebookEdit: 'edit',
  Bash: 'shell', PowerShell: 'shell',
  'host.test': 'test', 'host.apply': 'patch', 'host.commit': 'commit', 'host.deploy': 'deploy',
});
function classifyEffect(name) {
  const kind = Object.hasOwn(kinds, name) ? kinds[name] : 'unknown';
  return { kind, protected: kind !== 'read' };
}
function assertEffect(policy, verifier, name) {
  if (!classifyEffect(name).protected) return;
  if (!policy?.canWrite) throw Object.assign(Error('Operazione protetta negata: policy host non valida o non in enforce.'), { code: 'FV_WRITE_POLICY' });
  if (!verifier?.file || verifier.code) throw Object.assign(Error('Operazione protetta negata: verificatore non disponibile.'), { code: 'FV_WRITE_VERIFIER' });
}
// POSIX: l'intera catena deve essere controllata da root e non scrivibile da
// gruppo/altri. Con UID 0 non esiste separazione dal worker: bloccare.
function trustedHostPath(file) {
  if (process.platform === 'win32' || typeof process.geteuid !== 'function' || process.geteuid() === 0 || !path.isAbsolute(file)) return false;
  const resolved = path.resolve(file);
  const parts = resolved.slice(1).split(path.sep).filter(Boolean);
  let current = path.parse(resolved).root;
  try {
    for (const part of ['', ...parts]) {
      if (part) current = path.join(current, part);
      const stat = fs.lstatSync(current);
      if (stat.isSymbolicLink() || stat.uid !== 0 || (stat.mode & 0o022) !== 0) return false;
    }
    return true;
  } catch { return false; }
}
function trustedHostTree(dir) {
  if (!trustedHostPath(dir)) return false;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (!trustedHostPath(file) || (entry.isDirectory() && !trustedHostTree(file))) return false;
    }
    return true;
  } catch { return false; }
}
function checkEffect(root, name) {
  const { loadPolicy } = require('./config.cjs');
  const { locateZ3 } = require('./z3.cjs');
  const policyFile = path.join(HOST_ROOT, 'policy.json');
  const toolsRoot = path.join(HOST_ROOT, 'tools');
  const isolationFile = path.join(HOST_ROOT, 'runtime', 'isolated-delivery.cjs');
  // Il controllo non può essere affidato a un file del kit modificabile dal worker.
  const runtimeFiles = [__filename, ...['config.cjs', 'z3.cjs', '../delivery.cjs', '../state.cjs',
    '../isolation-guard.cjs', '../../hooks/validate-agent-brief.cjs'].map(file => path.resolve(__dirname, file))];
  if (!runtimeFiles.every(trustedHostPath) || !trustedHostPath(policyFile) || !trustedHostPath(path.join(toolsRoot, 'manifest.json')) ||
      process.env.CARONTE_ISOLATION !== '1' || process.env.CARONTE_ISOLATION_MODULE !== isolationFile || !trustedHostTree(path.dirname(isolationFile))) {
    throw Object.assign(Error('Operazione protetta negata: host e verificatore non separati dal worker.'), { code: 'FV_WRITE_HOST_UNTRUSTED' });
  }
  const isolation = require('../isolation-guard.cjs').loadIsolation(root);
  if (!isolation.active || isolation.error) {
    throw Object.assign(Error('Operazione protetta negata: isolamento non verificato.'), { code: 'FV_WRITE_ISOLATION' });
  }
  const policy = loadPolicy({ root, hostPath: policyFile, env: {} });
  const verifier = locateZ3({ env: { CARONTE_FORMAL_TOOLS: toolsRoot } });
  const relative = verifier.file && path.relative(toolsRoot, verifier.file);
  if (!relative || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) || !trustedHostPath(verifier.file)) {
    throw Object.assign(Error('Operazione protetta negata: verificatore non affidabile.'), { code: 'FV_WRITE_HOST_UNTRUSTED' });
  }
  assertEffect(policy, verifier, name);
}
function ensureEffect(root, name) {
  try { checkEffect(root, name); }
  catch (error) {
    const state = require('../state.cjs');
    let dir;
    try { dir = state.stateDir(root); } catch { throw error; }
    state.revoke(dir);
    throw error;
  }
}
function inspectEffect(root, name) {
  if (!classifyEffect(name).protected) return { allowed: true, requiredVerifiers: [], code: null };
  try { ensureEffect(root, name); return { allowed: true, requiredVerifiers: ['Z3'], code: null }; }
  catch (error) { return { allowed: false, requiredVerifiers: ['Z3'], code: error.code || 'FV_WRITE_UNKNOWN' }; }
}
module.exports = { classifyEffect, assertEffect, ensureEffect, checkEffect, inspectEffect, trustedHostPath };
