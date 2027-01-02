'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { RECIPES, READ_DAG } = require('../.claude/routing/factory/recipes.cjs');
const { schema, parseIntent } = require('../.claude/routing/factory/intent-schema.cjs');
const { capability, localSession } = require('../.claude/routing/factory/intent-output.cjs');
const valid = JSON.stringify({ recipe: 'analysis', version: 1, files: ['a'], expected: 'result', verify: 'test' });
const invalid = JSON.stringify({ ...JSON.parse(valid), extra: true });
test('schema deriva nomi, versioni e campi dal catalogo versionato', () => {
  const branches = schema().oneOf;
  assert.deepEqual(branches.map(x => x.properties.recipe.const), [...Object.keys(RECIPES), 'analysis']);
  for (const branch of branches) {
    const recipe = branch.properties.version.const === 2 ? READ_DAG : RECIPES[branch.properties.recipe.const];
    assert.equal(branch.properties.version.const, recipe.version);
    assert.deepEqual(branch.required, ['recipe', 'version', ...recipe.required]);
    assert.equal(branch.additionalProperties, false);
  }
});
test('capacità percorso osservato e sconosciuto fail closed', () => {
  assert.deepEqual(capability('claude-code-agent-task'), { schemaConstrained: false, status: 'unverified', strategy: 'strict-local', evidence: 'M00.02.01' });
  assert.equal(capability('unknown').schemaConstrained, false);
});
test('parsing rigoroso, una proposta correttiva, poi diagnosi', () => {
  const session = localSession();
  assert.equal(session.submit(invalid).status, 'correction_proposed');
  assert.equal(session.submit(invalid).code, 'INTENT_INVALID_AFTER_CORRECTION');
  assert.equal(session.submit(valid).code, 'INTENT_SESSION_CLOSED');
  const corrected = localSession();
  corrected.submit('{"recipe":"analysis","recipe":"analysis"}');
  assert.equal(corrected.submit(valid).status, 'accepted');
  assert.throws(() => parseIntent(invalid));
});
test('fixture schema vincolato simulata: stesso output invalido respinto anche dopo generazione', () => {
  // Simulates a schema-aware provider returning a malformed result; no provider call.
  const simulatedProviderOutput = invalid;
  assert.throws(() => parseIntent(simulatedProviderOutput));
  assert.equal(localSession().submit(simulatedProviderOutput).status, 'correction_proposed');
});

test('schema e parsing v2 accettano DAG espliciti e rifiutano JSON o fasi invalidi', () => {
  const intent = { recipe: 'analysis', version: 2, files: ['a'], expected: 'inspect', verify: 'a.test.cjs', stages: [{ id: 'a', dependsOn: [], reservation: 'device' }, { id: 'b', dependsOn: ['a'] }] };
  const branch = schema().oneOf.find(x => x.properties.version.const === 2);
  assert.equal(branch.properties.stages.items.additionalProperties, false);
  assert.equal(branch.properties.stages.maxItems, 32);
  assert.deepEqual(parseIntent(JSON.stringify(intent)), intent);
  assert.throws(() => parseIntent('{"recipe":"analysis","recipe":"analysis"}'));
  for (const stages of [[{id:'a',dependsOn:[],extra:true}], [{id:'a',dependsOn:['b']}], [{id:'a',dependsOn:[],reservation:'../bad'}]]) assert.throws(() => parseIntent(JSON.stringify({ ...intent, stages })));
});
