'use strict';
// Setup amministrativo esplicito, mai invocato da un hook o da un worker.
// Usa archivi originali: l'installer ufficiale verifica gli SHA256 fissati.
const fs = require('node:fs');
const path = require('node:path');
const tools = require('./formal-tools.cjs');
const { installPolicy } = require('../../.claude/routing/formal/config.cjs');
const source = path.resolve(__dirname, '../..');

function copyTree(from, to) {
  const stat = fs.lstatSync(from);
  if (stat.isSymbolicLink()) throw Error('Link simbolico non ammesso nel kit: ' + from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { mode: 0o755 });
    for (const name of fs.readdirSync(from)) copyTree(path.join(from, name), path.join(to, name));
  } else if (stat.isFile()) {
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(to, stat.mode & 0o111 ? 0o755 : 0o644);
  } else throw Error('Tipo file non ammesso nel kit: ' + from);
}
function bootstrap({ target = '/etc/caronte/formal', tla, z3 }) {
  if (process.platform !== 'linux' || typeof process.geteuid !== 'function' || process.geteuid() !== 0) throw Error('Setup host: è necessaria un’identità amministrativa Linux.');
  if (!path.isAbsolute(target) || !tla || !z3) throw Error('Indicare target assoluto e archivi TLA+ e Z3.');
  if (fs.existsSync(target)) throw Error('Target esistente: non viene sovrascritto.');
  const parent = path.dirname(target);
  fs.mkdirSync(parent, { recursive: true, mode: 0o755 });
  const parentStat = fs.lstatSync(parent);
  if (!parentStat.isDirectory() || parentStat.isSymbolicLink() || parentStat.uid !== 0 || (parentStat.mode & 0o022)) throw Error('Directory amministrativa non fidata.');
  // mkdir è esclusiva: non sostituiamo neppure una directory vuota creata nel frattempo.
  fs.mkdirSync(target, { mode: 0o700 });
  let completed = false;
  try {
    const runtime = path.join(target, 'runtime'); fs.mkdirSync(runtime, { mode: 0o755 });
    fs.mkdirSync(path.join(runtime, '.claude'), { mode: 0o755 });
    for (const dir of ['routing', 'hooks']) copyTree(path.join(source, '.claude', dir), path.join(runtime, '.claude', dir));
    // Le dipendenze del factory sono copie esplicite, senza importare risultati o report.
    for (const rel of ['formal/synthesis/check.cjs', 'formal/synthesis/reservation-check.cjs', 'formal/synthesis/budget-enumerate.cjs',
      'formal/synthesis/reservation.cjs', 'formal/synthesis/translation.cjs', 'formal/synthesis/core.cjs',
      'formal/synthesis/replay.cjs', 'formal/synthesis/b01.cjs', 'formal/synthesis/obligations.cjs',
      'formal/synthesis/spec.cjs', 'formal/synthesis/b01-source.json', 'formal/synthesis/scope.json',
      'evidence/F01.02.04/snapshot.json']) {
      const dest = path.join(runtime, rel); fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o755 });
      copyTree(path.join(source, rel), dest);
    }
    fs.mkdirSync(path.join(runtime, 'tools'), { mode: 0o755 });
    copyTree(path.join(source, 'tools', 'formal-tools'), path.join(runtime, 'tools', 'formal-tools'));
    for (const name of fs.readdirSync(source).filter(name => name.endsWith('.cjs'))) copyTree(path.join(source, name), path.join(runtime, name));
    const download = (url, dest) => fs.copyFileSync(url.endsWith('/tla2tools.jar') ? tla : z3, dest);
    tools.install({ root: path.join(target, 'tools'), download });
    const example = fs.readFileSync(path.join(source, '.claude/settings.routing.example.json'), 'utf8');
    const settings = JSON.parse(example.replaceAll('${CLAUDE_PROJECT_DIR}/.claude/hooks/', path.join(runtime, '.claude/hooks') + path.sep));
    settings.env = { ...settings.env, CARONTE_ISOLATION: '1', CARONTE_ISOLATION_MODULE: path.join(runtime, 'isolated-delivery.cjs'),
      CARONTE_ISOLATION_MODULE_SHA256: require('../../.claude/routing/isolation-guard.cjs').moduleDigest(runtime) };
    fs.writeFileSync(path.join(target, 'settings.host.json'), JSON.stringify(settings, null, 2) + '\n', { flag: 'wx', mode: 0o644 });
    // Il file della policy arriva per ultimo: il bootstrap incompleto resta chiuso.
    fs.writeFileSync(path.join(target, 'policy.json'), JSON.stringify(installPolicy(), null, 2) + '\n', { flag: 'wx', mode: 0o644 });
    fs.chmodSync(target, 0o755);
    completed = true;
    return { target, policy: path.join(target, 'policy.json'), settings: path.join(target, 'settings.host.json'), runtime: path.join(target, 'runtime'), tools: path.join(target, 'tools') };
  } finally { if (!completed) fs.rmSync(target, { recursive: true, force: true }); }
}
function main(args) {
  if (args.length !== 7 || args[0] !== 'install' || args[1] !== '--target' || args[3] !== '--tla' || args[5] !== '--z3') {
    throw Error('Uso: node host-bootstrap.cjs install --target /etc/caronte/formal --tla <jar> --z3 <zip>');
  }
  console.log(JSON.stringify(bootstrap({ target: args[2], tla: args[4], z3: args[6] })));
}
if (require.main === module) { try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; } }
module.exports = { bootstrap };
