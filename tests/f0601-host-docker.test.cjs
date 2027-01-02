'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), {spawnSync} = require('node:child_process');
test('lettura protetta e ricontrollo con identità OS separate', {timeout:300000}, t => {
 if (process.platform !== 'linux') return t.skip('Linux richiesto');
 const probe = spawnSync('docker',['--version'],{encoding:'utf8'});
 if (probe.error?.code === 'ENOENT' && !process.env.CI) return t.skip('Docker non installato');
 assert.equal(probe.status,0,probe.stderr);
 const kit=path.resolve(__dirname,'..');
 const tools=fs.realpathSync(process.env.CARONTE_FORMAL_TOOLS || path.join(os.homedir(),'.caronte','formal-tools'));
 assert.ok(require('../.claude/routing/formal/z3.cjs').locateZ3({root:tools}).file);
 const r=spawnSync('docker',['run','--rm','--network','none','--read-only','--tmpfs','/etc/caronte:rw,exec,nosuid,nodev,mode=755','--tmpfs','/work:rw,mode=777','--tmpfs','/tmp:rw,mode=1777','--mount',`type=bind,src=${kit},dst=/source,readonly`,'--mount',`type=bind,src=${tools},dst=/tools,readonly`,'node:22-bookworm','node','/source/tests/fixtures/f0601-host/container.cjs','host'],{encoding:'utf8',timeout:290000});
 assert.equal(r.status,0,`${r.error || ''}\n${r.stdout}\n${r.stderr}`);
 for (const phase of ['fresh','stale','substituted','refuted','z3fresh','z3mutant','z3stale']) assert.match(r.stdout,new RegExp(phase+': ok'));
});
