'use strict';
// Policy e verificatore simulati per test che isolano altre parti del routing.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { installPolicy } = require('../../.claude/routing/formal/config.cjs');
const effects = require('../../.claude/routing/formal/effects.cjs');
function protectedHost(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'formal-protected-test-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.mkdirSync(path.join(home, '.caronte/formal'), { recursive: true });
  fs.writeFileSync(path.join(home, '.caronte/formal/policy.json'), JSON.stringify(installPolicy()));
  t.mock.method(os, 'userInfo', () => ({ homedir: home }));
  t.mock.method(effects, 'ensureEffect', () => {});
  t.mock.method(effects, 'checkEffect', () => {}); // Fixture esplicita: isola il ricontrollo sotto lock.
  return home;
}
module.exports = { protectedHost };
