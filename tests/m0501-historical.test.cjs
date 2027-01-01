'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

test('due catene storiche ICM valide nel loro snapshot Git', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'icm-historical-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const revision = 'ce78ab2a876c8006e362aa6a3aa4b5f68cddaf5b';
  const archive = cp.execFileSync('git', ['archive', revision], { maxBuffer: 128 * 1024 * 1024 });
  cp.execFileSync('tar', ['-x', '-C', root], { input: archive });
  const icm = require(path.join(root, '.claude/routing/icm.cjs'));
  for (const name of ['m01-profili', 'm01-schedule']) {
    const run = icm.loadRun(root, `.icm/${name}/run.json`);
    assert.equal(run.data.stages.length, 4);
    for (const stage of run.data.stages) assert.equal(icm.valid(run, stage.id).ok, true, `${name}/${stage.id}`);
  }
});
