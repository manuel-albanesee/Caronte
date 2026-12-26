'use strict';
// Generatore delle 184 query Z3 (porting di verify_smt.py), una funzione per proprieta'.
const smt = require('./smt.cjs');
const { AND, OR, NOT, EQ } = smt;

const bools = (names) => Object.fromEntries(names.map((x) => [x, 'Bool']));
const ints = (names) => Object.fromEntries(names.map((x) => [x, 'Int']));
const same = (names) => Object.fromEntries(names.map((x) => [x, x]));

// Registro delle query: gli id devono essere unici.
function makeRegistry() {
  const list = [];
  function add(id, prop, kind, expected, decls, condition, description, constraints = []) {
    if (list.some((q) => q.id === id)) throw new Error(`id duplicato: ${id}`);
    list.push({ id, prop, kind, expected, decls: { ...decls }, constraints: [...constraints], condition, description });
  }
  // Safety, non vacuita' e mutanti per ogni controllo omesso.
  function guarded(prop, label, gates, required, description, opts = {}) {
    const { constraints = [], omit, prelude = 'true' } = opts;
    const decls = opts.decls || bools(Object.values(gates));
    const gate = AND(prelude, ...Object.values(gates));
    add(`${label}_safe`, prop, 'safety', 'unsat', decls, AND(gate, NOT(required)), description, constraints);
    add(`${label}_reachable`, prop, 'nonvacuity', 'sat', decls, gate, 'A permitted action exists', constraints);
    for (const name of omit || Object.keys(gates)) {
      const rest = Object.entries(gates).filter(([k]) => k !== name).map(([, x]) => x);
      add(`${label}_mut_${name}`, prop, 'mutation', 'sat', decls, AND(AND(prelude, ...rest), NOT(required)),
        `Omit ${name}: violates effect invariant`, constraints);
    }
  }
  return { list, add, guarded };
}

function f03({ add, guarded }) {
  const d = {
    ...bools(['profile_ok', 'plan_ok', 'host_ok', 'protected', 'executor_bound', 'known_identity', 'backend_healthy', 'write']),
    checked_target: 'Int', effect_target: 'Int',
  };
  const g3 = {
    profile: 'profile_ok', plan: 'plan_ok', host: 'host_ok', protected: NOT('protected'),
    executor: 'executor_bound', identity: 'known_identity', backend: 'backend_healthy',
    same_target: EQ('checked_target', 'effect_target'),
  };
  const req3 = AND('profile_ok', 'plan_ok', 'host_ok', NOT('protected'), 'known_identity', 'backend_healthy',
    'executor_bound', EQ('checked_target', 'effect_target'));
  guarded('F03', 'F03_effect', g3, req3, 'Effective write must lie in profile/plan/host intersection at use time',
    { decls: d, constraints: ['(>= checked_target 0)', '(>= effect_target 0)'], prelude: 'write' });
  const others = Object.entries(g3).filter(([k]) => k !== 'same_target').map(([, x]) => x);
  add('F03_mut_precheck_only', 'F03', 'mutation', 'sat', d,
    AND(...others, 'write', NOT(EQ('checked_target', 'effect_target'))),
    'No effect-bound check: identity of actual filesystem object differs');
}

const F04_COMMON = {
  allowed_tool: 'allowed_tool', current_policy: 'policy_current',
  strict_worker: NOT('strict_worker'), trusted_context: 'trusted_context',
};
const F04_DECLS = bools(['allowed_tool', 'policy_current', 'strict_worker', 'trusted_context',
  'schema_ok', 'each_input_allowed', 'runtime_reader', 'project_write',
  'coverage_complete', 'fingerprints_current', 'enumeration_current',
  'binding_current', 'owner', 'not_expired', 'same_revision',
  'validated_only', 'read_effect', 'project_mutation']);

// Rotte F04: etichetta, controlli aggiuntivi e requisito specifico.
function f04Routes() {
  return [
    ['fresh', { schema: 'schema_ok', paths: 'each_input_allowed', read_only: 'runtime_reader' },
      AND('schema_ok', 'each_input_allowed', 'runtime_reader')],
    ['cache', {
      schema: 'schema_ok', binding: 'binding_current', paths: 'each_input_allowed',
      coverage: 'coverage_complete', fingerprints: 'fingerprints_current',
      enumeration: 'enumeration_current', revision: 'same_revision',
    }, AND('schema_ok', 'binding_current', 'each_input_allowed', 'coverage_complete',
      'fingerprints_current', 'enumeration_current', 'same_revision')],
    ['handle_read', {
      owner: 'owner', binding: 'binding_current', paths: 'each_input_allowed',
      expiry: 'not_expired', fingerprints: 'fingerprints_current', revision: 'same_revision',
    }, AND('owner', 'binding_current', 'each_input_allowed', 'not_expired', 'fingerprints_current', 'same_revision')],
    ['handle_release', { owner: 'owner', binding: 'binding_current', expiry: 'not_expired', revision: 'same_revision' },
      AND('owner', 'binding_current', 'not_expired', 'same_revision')],
  ];
}

function f04({ guarded }) {
  for (const [label, extras, route] of f04Routes()) {
    const req = AND('allowed_tool', 'policy_current', NOT('strict_worker'), 'trusted_context', route, NOT('project_write'));
    guarded('F04', `F04_${label}`, { ...F04_COMMON, ...extras, no_project_write: NOT('project_write') }, req,
      `${label} route: only authorized effect, no project write`, { decls: F04_DECLS });
  }
  const gates = {
    ...F04_COMMON, schema: 'schema_ok', no_data_read: NOT('read_effect'), no_project_write: NOT('project_mutation'),
  };
  const req = AND('allowed_tool', 'policy_current', NOT('strict_worker'), 'trusted_context',
    'schema_ok', NOT('read_effect'), NOT('project_mutation'));
  guarded('F04', 'F04_validate_only', gates, req, 'validateOnly does not execute project reads or mutations',
    { decls: F04_DECLS, prelude: 'validated_only' });
}

function f05({ add, guarded }) {
  const stages = ['A', 'B', 'C', 'D'];
  const dims = ['pass', 'input', 'contract', 'output', 'policy', 'signature', 'depstamp'];
  const names = stages.flatMap((s) => dims.map((x) => `${s}_${x}`));
  const d5 = bools(names);
  const local = Object.fromEntries(stages.map((s) => [s, AND(...dims.map((x) => `${s}_${x}`))]));
  const exp = {
    A: local.A, B: AND(local.A, local.B), C: AND(local.A, local.B, local.C), D: local.D,
  };
  guarded('F05', 'F05_completion',
    { ancestors: AND(local.A, local.B), ...same(dims.map((k) => `C_${k}`)) },
    exp.C, 'C can finish only with all recursive predecessor and self receipts current', { decls: d5 });
  const mutations = [['ancestor_input', 'A_input'], ['ancestor_policy', 'A_policy'],
    ['depstamp_B', 'B_depstamp'], ['ancestor_sig', 'A_signature']];
  for (const [mutation, missing] of mutations) {
    const replacement = AND(...names.filter((s) => /^[ABC]_/.test(s) && s !== missing));
    add(`F05_mut_${mutation}`, 'F05', 'mutation', 'sat', d5, AND(replacement, NOT(exp.C)),
      `C completes despite omission of ${missing}`);
  }
  add('F05_independent_preserved', 'F05', 'safety', 'unsat', d5,
    AND(NOT(local.A), local.D, NOT(exp.D)), 'A becoming stale cannot by itself invalidate unrelated stage D');
  add('F05_independent_witness', 'F05', 'nonvacuity', 'sat', d5,
    AND(NOT(local.A), exp.D, NOT(exp.C)), 'A stale, C blocked, unrelated D current');
}

const F06_KEYS = ['lock', 'base_commit', 'preimages', 'private_patch_matches', 'candidate_digest', 'patch_scope',
  'no_protected', 'receipt_signature', 'receipt_digest', 'receipt_run', 'receipt_attempt',
  'policy_digest', 'tests_pass', 'test_set', 'real_not_simulated', 'review_signature',
  'trusted_review_origin', 'review_approved', 'criteria_set', 'review_digest', 'confirmed',
  'worker_drained', 'journal_consistent', 'worktree_current', 'no_active_writer'];

function f06({ guarded }) {
  guarded('F06', 'F06_apply', same(F06_KEYS), AND(...F06_KEYS),
    'Apply effect requires same private patch, current signed evidence, scope, exclusive lock and confirmed approval',
    { decls: bools(F06_KEYS) });
}

function f07({ add }) {
  const d7 = ints(['L', 'C', 'R', 'q', 'q2', 'used']);
  const state = ['(>= L 0)', '(>= C 0)', '(>= R 0)', '(<= (+ C R) L)'];
  const q7 = (id, kind, exp, pred, desc) => add(`F07_${id}`, 'F07', kind, exp, d7, pred, desc, state);
  q7('reserve_safe', 'safety', 'unsat',
    AND('(>= q 0)', '(<= (+ C R q) L)', '(> (+ C R q) L)'),
    'An admitted atomic reservation preserves accounted limit');
  q7('reserve_reachable', 'nonvacuity', 'sat',
    AND('(> q 0)', '(<= (+ C R q) L)'), 'Positive quota admitted');
  q7('mut_nonatomic', 'mutation', 'sat',
    AND('(> q 0)', '(> q2 0)', '(<= (+ C R q) L)', '(<= (+ C R q2) L)', '(> (+ C R q q2) L)'),
    'Two reservations checked against same old snapshot exceed limit');
  q7('atomic_two_safe', 'safety', 'unsat',
    AND('(>= q 0)', '(>= q2 0)', '(<= (+ C R q) L)', '(<= (+ C R q q2) L)', '(> (+ C R q q2) L)'),
    'Second reservation sees first commitment');
  q7('settle_safe', 'safety', 'unsat',
    AND('(<= 0 q R)', '(<= 0 used q)', '(> (+ C used (- R q)) L)'),
    'Confirmed used tokens at or below quota preserve limit');
  q7('settle_reachable', 'nonvacuity', 'sat',
    AND('(> used 0)', '(<= used q R)'), 'A successful nonzero settlement exists');
  q7('cancel_safe', 'safety', 'unsat',
    AND('(<= 0 q R)', '(> (+ C (- R q)) L)'),
    'Cancellation with proven nonuse preserves mathematical limit');
  q7('provider_overshoot', 'boundary', 'sat',
    AND('(<= 0 q R)', '(> used q)', '(> (+ C used (- R q)) L)'),
    'Without provider interposition, measured usage can exceed quota');
}

function f09({ add }) {
  const d9 = bools(['legacy_allow', 'formal_allow', 'formal_known', 'mode_enforce', 'locked_enforce']);
  const enforced = OR('mode_enforce', 'locked_enforce');
  const correct = AND('legacy_allow', OR(NOT(enforced), AND('formal_known', 'formal_allow')));
  const q = (id, kind, exp, cond, desc) => add(`F09_${id}`, 'F09', kind, exp, d9, cond, desc);
  q('monotonic', 'safety', 'unsat', AND(correct, NOT('legacy_allow')), 'No old deny can become new allow');
  q('enforce_no_unknown', 'safety', 'unsat',
    AND(correct, enforced, OR(NOT('formal_known'), NOT('formal_allow'))),
    'No protected operation without a known formal allow in enforcement');
  q('observe_unchanged', 'safety', 'unsat', AND(NOT(enforced), NOT(EQ(correct, 'legacy_allow'))),
    'Observe/off preserve legacy decision if grant not locked');
  q('allow_reachable', 'nonvacuity', 'sat', AND(correct, enforced),
    'Jointly authorized protected operation exists');
  q('mut_replace', 'mutation', 'sat', AND(enforced, 'formal_known', 'formal_allow', NOT('legacy_allow')),
    'Replacing old guard with formal allow widens rights');
  q('mut_unknown_open', 'mutation', 'sat', AND(enforced, 'legacy_allow', NOT('formal_known')),
    'Fail-open formal unknown admits protected operation');
  q('mut_downgrade', 'mutation', 'sat',
    AND('locked_enforce', NOT('mode_enforce'), 'legacy_allow', NOT('formal_allow')),
    'Dropping locked enforcement allows protected grant to downgrade');
}

const F10_KEYS = ['trusted_human', 'prompt_matches', 'active_state', 'not_revoked', 'session_match', 'manifest_current',
  'contracts_current', 'policy_current', 'transcript_readable', 'no_background_pending',
  'has_next', 'no_human_stage', 'attempts_remaining', 'not_stalled', 'continuations_remaining',
  'not_expired', 'not_interrupted', 'reservation_ok', 'commit_atomic'];

function f10({ add, guarded }) {
  guarded('F10', 'F10_continue', same(F10_KEYS), AND(...F10_KEYS),
    'Autopilot continuation authorized by current human approval and bounded dispatch gates',
    { decls: bools(F10_KEYS) });
  const di10 = ints(['n', 'cap']);
  add('F10_count_safe', 'F10', 'safety', 'unsat', di10, AND('(>= n 0)', '(< n cap)', '(> (+ n 1) cap)'),
    'Atomic increment after strict precheck cannot exceed integer continuation cap');
  add('F10_mut_count_snapshot', 'F10', 'mutation', 'sat', di10, AND('(>= n 0)', '(< n cap)', '(> (+ n 2) cap)'),
    'Two continuations racing over same precheck can exceed cap');
}

const F11_KEYS = ['dirty', 'reviewed', 'all_removed_or_baseline', 'tests_pass', 'tests_current', 'quality_pass',
  'quality_current', 'correct_base', 'trusted_receipts', 'policy_current', 'atomic_snapshot',
  'transferred', 'icm_valid', 'verify_executes_quality', 'transfer_scope_current', 'successor_open'];

function f11({ guarded }) {
  const decls = bools(F11_KEYS);
  const close = same(['dirty', 'reviewed', 'tests_pass', 'tests_current', 'quality_pass',
    'quality_current', 'correct_base', 'trusted_receipts', 'policy_current', 'atomic_snapshot']);
  const settle = same(['dirty', 'transferred', 'icm_valid', 'verify_executes_quality',
    'quality_current', 'tests_current', 'trusted_receipts', 'transfer_scope_current', 'policy_current', 'atomic_snapshot']);
  guarded('F11', 'F11_close', close, AND(...Object.values(close)),
    'Direct dirty debt close needs current test and quality proof for the complete scope', { decls });
  guarded('F11', 'F11_settle', settle, AND(...Object.values(settle)),
    'Transferred dirty debt settlement needs actual quality check and current transferred ICM receipt', { decls });
  guarded('F11', 'F11_void',
    { reviewed: 'reviewed', baseline: 'all_removed_or_baseline', no_dirty: NOT('dirty'), atomic_snapshot: 'atomic_snapshot' },
    AND('reviewed', 'all_removed_or_baseline', NOT('dirty'), 'atomic_snapshot'),
    'Void allowed only after verified no remaining obligation (not a quality pass)', { decls });
  guarded('F11', 'F11_transfer',
    { dirty: 'dirty', successor: 'successor_open', scope: 'transfer_scope_current' },
    AND('dirty', 'successor_open', 'transfer_scope_current'),
    'Transfer/supersede preserves open obligation while dirty', { decls });
}

// Tutte le query nell'ordine di verify_smt.py, con il testo salvato (get-model solo se sat).
function queries() {
  const reg = makeRegistry();
  [f03, f04, f05, f06, f07, f09, f10, f11].forEach((fn) => fn(reg));
  return reg.list.map((q) => ({
    id: q.id, property: q.prop, kind: q.kind, expected: q.expected,
    text: smt.render(q, q.expected === 'sat'),
  }));
}

module.exports = { queries };
