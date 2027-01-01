'use strict';
// Il chiamante host è responsabile dell'autenticità dei file preesistenti e dell'avvio.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const { distinguish, resolve } = require('./intent.cjs');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function run(generator, hostRoot) {
  const root = path.resolve(__dirname, '../..');
  const scope = JSON.parse(fs.readFileSync(path.join(__dirname, 'scope.json')));
  const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, 'requirements.json')));
  const corpus = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/synthesis/reserve-public.json')));
  // Non si accettano decisioni passate dal modello o flag approvati dal chiamante.
  const expected = 'suspended se sospeso; altrimenti denied se consumed + reserved + quota > limit, accepted negli altri casi';
  const clause = catalog.clauses?.find(x => x.id === 'B01-boundary');
  if (scope.expected !== expected || clause?.original !== expected || clause.provenance !== 'formal/synthesis/scope.json#/expected' || clause.resolution !== 'inclusive') throw Error('regola preesistente non riconosciuta');
  const witness = distinguish([{ consumed: 0, reserved: 0, quota: 10, limit: 10 }]);
  const examples = corpus.map(e => ({ consumed: 0, reserved: 0, quota: e.quota, limit: e.limit, accepted: e.expected === 'accepted' }));
  if (resolve(witness, examples).choice !== 'inclusive') throw Error('esempio preesistente insufficiente');
  const dir = fs.mkdtempSync(path.join(path.resolve(hostRoot || os.tmpdir()), 'caronte-frozen-'));
  const frozen = path.join(dir, 'frozen');
  const output = path.join(dir, 'output');
  fs.mkdirSync(frozen, { mode: 0o700 }); fs.mkdirSync(output, { mode: 0o700 });
  const bytes = Buffer.from(JSON.stringify({ version: 1, clause, witness, resolution: 'inclusive', basis: 'existing-rule-and-example' }) + '\n');
  const file = path.join(frozen, 'spec.json');
  fs.writeFileSync(file, bytes, { mode: 0o400, flag: 'wx' });
  const digest = hash(bytes);
  fs.chmodSync(frozen, 0o500);
  const result = cp.spawnSync('bwrap', ['--ro-bind', '/', '/', '--tmpfs', '/tmp', '--dir', '/tmp/frozen', '--dir', '/tmp/output', '--ro-bind', frozen, '/tmp/frozen', '--bind', output, '/tmp/output', '--cap-drop', 'ALL', '--unshare-user', '--die-with-parent', '--', process.execPath, path.resolve(generator)], { encoding: 'utf8', timeout: 10000, maxBuffer: 1024 * 1024 });
  if (result.error || result.status !== 0) throw Error('generatore confinato fallito: ' + (result.error?.message || result.stderr));
  if (hash(fs.readFileSync(file)) !== digest) throw Error('digest snapshot modificato');
  return { dir, snapshot: file, output, sha256: digest, stdout: result.stdout };
}
module.exports = { run };
