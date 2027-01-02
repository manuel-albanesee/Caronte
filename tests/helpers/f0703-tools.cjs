'use strict';
const fs = require('node:fs');
const os = require('node:os');
const { toolsRoot, resolveZ3 } = require('../../tools/formal-tools/formal-tools.cjs');
function verifiedTools(env = process.env, home = os.homedir()) {
  const root = fs.realpathSync(toolsRoot(env, home));
  const z3 = resolveZ3({ root });
  if (!z3.file) throw Error('Z3 formale non disponibile o alterato: ' + z3.code);
  return root;
}
module.exports = { verifiedTools };
