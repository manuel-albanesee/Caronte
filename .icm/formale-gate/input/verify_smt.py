#!/usr/bin/env python3
"""Check bounded/symbolic *design models*, not the Caronte implementation.

The trusted inputs denote facts observed by the host at the actual effect
boundary. All booleans are unconstrained unless explicitly stated, so an
UNSAT safety query covers every truth assignment in the model. The variants
drop individual admission controls; a SAT result witnesses the omitted check.
"""
from __future__ import annotations

import ctypes as C
import ctypes.util
import hashlib
import json
import pathlib
import re
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass

HERE = pathlib.Path(__file__).resolve().parent
PIN = 'a5e3d1cc95df73bc476996b1d322475850488f9c'


def AND(*args):
    return '(and ' + ' '.join(args) + ')' if len(args) > 1 else (args[0] if args else 'true')


def OR(*args):
    return '(or ' + ' '.join(args) + ')' if len(args) > 1 else (args[0] if args else 'false')


def NOT(arg): return f'(not {arg})'


def EQ(a, b): return f'(= {a} {b})'


def IMP(a, b): return f'(=> {a} {b})'


def ITE(cond, yes, no): return f'(ite {cond} {yes} {no})'


@dataclass
class Query:
    id: str
    prop: str
    kind: str
    expected: str
    decls: dict[str, str]
    constraints: list[str]
    condition: str
    description: str

    def smt(self, model=False):
        decls = '\n'.join(f'(declare-const {v} {t})' for v,t in self.decls.items())
        assertions = '\n'.join(f'(assert {x})' for x in self.constraints + [self.condition])
        return (f'; {self.id}: {self.description}\n(set-option :produce-models true)\n'
                '(set-logic QF_LIA)\n' + decls + '\n' + assertions + '\n(check-sat)\n'
                + ('(get-model)\n' if model else ''))


QUERIES = []


def add(id, prop, kind, expected, decls, cond, description, constraints=()):
    assert not any(q.id == id for q in QUERIES)
    QUERIES.append(Query(id, prop, kind, expected, dict(decls), list(constraints), cond, description))


def guarded(prop, label, gates, required, description, decls=None, constraints=(),
            omit=None, prelude='true'):
    """Safety = guard permits effect AND independent effect invariant fails.
    Reachability checks the non-vacuity of each guard family."""
    decls = decls or {x: 'Bool' for x in gates.values()}
    gate = AND(prelude, *gates.values())
    add(f'{label}_safe', prop, 'safety', 'unsat', decls, AND(gate, NOT(required)),
        description, constraints)
    add(f'{label}_reachable', prop, 'nonvacuity', 'sat', decls, gate,
        'A permitted action exists', constraints)
    for name in (omit or list(gates)):
        mutant = AND(prelude, *(x for k,x in gates.items() if k != name))
        add(f'{label}_mut_{name}', prop, 'mutation', 'sat', decls,
            AND(mutant, NOT(required)), f'Omit {name}: violates effect invariant', constraints)


# F03: effect-level authorization across actual (not merely requested) target.
# The path gate explicitly relates resolved IDs, allowing aliases but not a
# symlink/TOCTOU substitution. Protected host resources are outside scope.
d = {x:'Bool' for x in ('profile_ok','plan_ok','host_ok','protected','executor_bound','known_identity','backend_healthy','write')}
d |= {'checked_target':'Int','effect_target':'Int'}
g3 = {'profile':'profile_ok','plan':'plan_ok','host':'host_ok',
      'protected':NOT('protected'),'executor':'executor_bound',
      'identity':'known_identity','backend':'backend_healthy',
      'same_target':EQ('checked_target','effect_target')}
req3 = AND('profile_ok','plan_ok','host_ok',NOT('protected'),
           'known_identity','backend_healthy','executor_bound',
           EQ('checked_target','effect_target'))
guarded('F03','F03_effect',g3,req3,'Effective write must lie in profile/plan/host intersection at use time',
        d,['(>= checked_target 0)','(>= effect_target 0)'],prelude='write')

# If a prechecked path changes before the underlying effect, a host check that
# observes the old ID can return allow. Counterexample uses two distinct IDs.
add('F03_mut_precheck_only','F03','mutation','sat',d,
    AND(*[x for k,x in g3.items() if k!='same_target'],'write',
        NOT(EQ('checked_target','effect_target'))),
    'No effect-bound check: identity of actual filesystem object differs')

# F04: four separately exercised routes. Strict workers continue to have no
# real-root PTC. "project_write" excludes bounded cache/log state writes.
common = {'allowed_tool':'allowed_tool','current_policy':'policy_current',
          'strict_worker':NOT('strict_worker'),'trusted_context':'trusted_context'}
db = {x:'Bool' for x in ('allowed_tool','policy_current','strict_worker','trusted_context',
                          'schema_ok','each_input_allowed','runtime_reader','project_write',
                          'coverage_complete','fingerprints_current','enumeration_current',
                          'binding_current','owner','not_expired','same_revision',
                          'validated_only','read_effect','project_mutation')}
for label, extras, req in [
    ('fresh',{'schema':'schema_ok','paths':'each_input_allowed','read_only':'runtime_reader'},
     AND('schema_ok','each_input_allowed','runtime_reader')),
    ('cache',{'schema':'schema_ok','binding':'binding_current','paths':'each_input_allowed',
              'coverage':'coverage_complete','fingerprints':'fingerprints_current',
              'enumeration':'enumeration_current','revision':'same_revision'},
     AND('schema_ok','binding_current','each_input_allowed','coverage_complete',
         'fingerprints_current','enumeration_current','same_revision')),
    ('handle_read',{'owner':'owner','binding':'binding_current','paths':'each_input_allowed',
                    'expiry':'not_expired','fingerprints':'fingerprints_current','revision':'same_revision'},
     AND('owner','binding_current','each_input_allowed','not_expired','fingerprints_current','same_revision')),
    ('handle_release',{'owner':'owner','binding':'binding_current','expiry':'not_expired','revision':'same_revision'},
     AND('owner','binding_current','not_expired','same_revision')),
]:
    req = AND('allowed_tool','policy_current',NOT('strict_worker'),'trusted_context',req,NOT('project_write'))
    guarded('F04',f'F04_{label}',common|extras|{'no_project_write':NOT('project_write')},req,
            f'{label} route: only authorized effect, no project write',db)

# Validation-only route returns structural result and performs no data access
# or project mutation. Compiler parsing itself can read its own configuration.
guarded('F04','F04_validate_only',
        common|{'schema':'schema_ok','no_data_read':NOT('read_effect'),'no_project_write':NOT('project_mutation')},
        AND('allowed_tool','policy_current',NOT('strict_worker'),'trusted_context',
            'schema_ok',NOT('read_effect'),NOT('project_mutation')),
        'validateOnly does not execute project reads or mutations',db,prelude='validated_only')

# F05: three dependent stages A->B->C plus independent D. Compare current
# values with receipt metadata at evaluation time, including dependency stamps.
# A local receipt comparison alone cannot make B/C pass after A goes stale.
stages = ('A','B','C','D')
dims = ('pass','input','contract','output','policy','signature','depstamp')
d5 = {f'{s}_{x}':'Bool' for s in stages for x in dims}
local = {s:AND(*(f'{s}_{x}' for x in dims)) for s in stages}
expected = {'A':local['A'],'B':AND(local['A'],local['B']),
            'C':AND(local['A'],local['B'],local['C']),'D':local['D']}
guarded('F05','F05_completion',
        {'ancestors':AND(local['A'],local['B']),
         **{f'C_{k}':f'C_{k}' for k in dims}},
        expected['C'], 'C can finish only with all recursive predecessor and self receipts current',
        d5)
for mutation, missing in [('ancestor_input','A_input'),('ancestor_policy','A_policy'),
                          ('depstamp_B','B_depstamp'),('ancestor_sig','A_signature')]:
    replacement=AND(*[s for s in d5 if s.startswith(('A_','B_','C_')) and s!=missing])
    add(f'F05_mut_{mutation}','F05','mutation','sat',d5,
        AND(replacement, NOT(expected['C'])),f'C completes despite omission of {missing}')
add('F05_independent_preserved','F05','safety','unsat',d5,
    AND(NOT(local['A']),local['D'],NOT(expected['D'])),
    'A becoming stale cannot by itself invalidate unrelated stage D')
add('F05_independent_witness','F05','nonvacuity','sat',d5,
    AND(NOT(local['A']),expected['D'],NOT(expected['C'])),
    'A stale, C blocked, unrelated D current')

# F06: evidence evaluated at the apply boundary inside a lock; policy match
# is host-observed, not trusted as a receipt-provided fact.
f6 = ('lock','base_commit','preimages','private_patch_matches','candidate_digest','patch_scope',
      'no_protected','receipt_signature','receipt_digest','receipt_run','receipt_attempt',
      'policy_digest','tests_pass','test_set','real_not_simulated','review_signature',
      'trusted_review_origin','review_approved','criteria_set','review_digest','confirmed',
      'worker_drained','journal_consistent','worktree_current','no_active_writer')
d6 = {k:'Bool' for k in f6}
guarded('F06','F06_apply',{k:k for k in f6},AND(*f6),
        'Apply effect requires same private patch, current signed evidence, scope, exclusive lock and confirmed approval',
        d6)

# F07: unbounded linear integer arithmetic (within mathematical model).
# No unsafe JS integer rounding is modeled; implementation must bound and
# serialize safely. Settlement releases a proven quota, never speculative.
d7 = {x:'Int' for x in ('L','C','R','q','q2','used')}
state = ['(>= L 0)','(>= C 0)','(>= R 0)','(<= (+ C R) L)']
def q7(id,kind,exp,pred,desc,assumptions=()):
    add('F07_'+id,'F07',kind,exp,d7,pred,desc,state+list(assumptions))
q7('reserve_safe','safety','unsat',
   AND('(>= q 0)','(<= (+ C R q) L)','(> (+ C R q) L)'),
   'An admitted atomic reservation preserves accounted limit')
q7('reserve_reachable','nonvacuity','sat',
   AND('(> q 0)','(<= (+ C R q) L)'),'Positive quota admitted')
q7('mut_nonatomic','mutation','sat',
   AND('(> q 0)','(> q2 0)','(<= (+ C R q) L)','(<= (+ C R q2) L)',
       '(> (+ C R q q2) L)'),
   'Two reservations checked against same old snapshot exceed limit')
q7('atomic_two_safe','safety','unsat',
   AND('(>= q 0)','(>= q2 0)','(<= (+ C R q) L)','(<= (+ C R q q2) L)',
       '(> (+ C R q q2) L)'),'Second reservation sees first commitment')
q7('settle_safe','safety','unsat',
   AND('(<= 0 q R)','(<= 0 used q)','(> (+ C used (- R q)) L)'),
   'Confirmed used tokens at or below quota preserve limit')
q7('settle_reachable','nonvacuity','sat',
   AND('(> used 0)','(<= used q R)'),'A successful nonzero settlement exists')
q7('cancel_safe','safety','unsat',
   AND('(<= 0 q R)','(> (+ C (- R q)) L)'),
   'Cancellation with proven nonuse preserves mathematical limit')
# Actual consumption can exceed allocation; this is a monitored breach, not a proof failure.
q7('provider_overshoot','boundary','sat',
   AND('(<= 0 q R)','(> used q)','(> (+ C used (- R q)) L)'),
   'Without provider interposition, measured usage can exceed quota')

# F09: formal enforcement can only restrict legacy permission. Model
# effective trusted mode transitions separately from the observe path.
d9={k:'Bool' for k in ('legacy_allow','formal_allow','formal_known','mode_enforce','locked_enforce')}
enforced=OR('mode_enforce','locked_enforce')
correct=AND('legacy_allow',OR(NOT(enforced),AND('formal_known','formal_allow')))
add('F09_monotonic','F09','safety','unsat',d9,AND(correct,NOT('legacy_allow')),
    'No old deny can become new allow')
add('F09_enforce_no_unknown','F09','safety','unsat',d9,
    AND(correct,enforced,OR(NOT('formal_known'),NOT('formal_allow'))),
    'No protected operation without a known formal allow in enforcement')
add('F09_observe_unchanged','F09','safety','unsat',d9,
    AND(NOT(enforced),NOT(EQ(correct,'legacy_allow'))),'Observe/off preserve legacy decision if grant not locked')
add('F09_allow_reachable','F09','nonvacuity','sat',d9,AND(correct,enforced),
    'Jointly authorized protected operation exists')
add('F09_mut_replace','F09','mutation','sat',d9,
    AND(enforced,'formal_known','formal_allow',NOT('legacy_allow')),'Replacing old guard with formal allow widens rights')
add('F09_mut_unknown_open','F09','mutation','sat',d9,
    AND(enforced,'legacy_allow',NOT('formal_known')),'Fail-open formal unknown admits protected operation')
add('F09_mut_downgrade','F09','mutation','sat',d9,
    AND('locked_enforce',NOT('mode_enforce'),'legacy_allow',NOT('formal_allow')),
    'Dropping locked enforcement allows protected grant to downgrade')

# F10: new autopilot uses prompt confirmation and bounded continuations.
# Formal continuation at dispatch time also validates policy digest and
# resource reservation as independent gates.
f10=('trusted_human','prompt_matches','active_state','not_revoked','session_match','manifest_current',
     'contracts_current','policy_current','transcript_readable','no_background_pending',
     'has_next','no_human_stage','attempts_remaining','not_stalled','continuations_remaining',
     'not_expired','not_interrupted','reservation_ok','commit_atomic')
d10={k:'Bool' for k in f10}
guarded('F10','F10_continue',{k:k for k in f10},AND(*f10),
        'Autopilot continuation authorized by current human approval and bounded dispatch gates',d10)
# Numeric limit check actual count, not just displayed count.
di10={k:'Int' for k in ('n','cap')}
add('F10_count_safe','F10','safety','unsat',di10,
    AND('(>= n 0)','(< n cap)','(> (+ n 1) cap)'),
    'Atomic increment after strict precheck cannot exceed integer continuation cap')
add('F10_mut_count_snapshot','F10','mutation','sat',di10,
    AND('(>= n 0)','(< n cap)','(> (+ n 2) cap)'),
    'Two continuations racing over same precheck can exceed cap')

# F11: quality debt obligation. Debt may be void after a verified no-diff/
# deletion. Transfer or supersede must preserve obligation while dirty.
f11=('dirty','reviewed','all_removed_or_baseline','tests_pass','tests_current','quality_pass',
     'quality_current','correct_base','trusted_receipts','policy_current','atomic_snapshot',
     'transferred','icm_valid','verify_executes_quality','transfer_scope_current','successor_open')
d11={k:'Bool' for k in f11}
close_gates={k:k for k in ('dirty','reviewed','tests_pass','tests_current','quality_pass',
    'quality_current','correct_base','trusted_receipts','policy_current','atomic_snapshot')}
settle_gates={k:k for k in ('dirty','transferred','icm_valid','verify_executes_quality',
    'quality_current','tests_current','trusted_receipts','transfer_scope_current','policy_current','atomic_snapshot')}
guarded('F11','F11_close',close_gates,AND(*close_gates.values()),
        'Direct dirty debt close needs current test and quality proof for the complete scope',d11)
guarded('F11','F11_settle',settle_gates,AND(*settle_gates.values()),
        'Transferred dirty debt settlement needs actual quality check and current transferred ICM receipt',d11)
guarded('F11','F11_void',{'reviewed':'reviewed','baseline':'all_removed_or_baseline',
                         'no_dirty':NOT('dirty'),'atomic_snapshot':'atomic_snapshot'},
        AND('reviewed','all_removed_or_baseline',NOT('dirty'),'atomic_snapshot'),
        'Void allowed only after verified no remaining obligation (not a quality pass)',d11)
guarded('F11','F11_transfer',{'dirty':'dirty','successor':'successor_open','scope':'transfer_scope_current'},
        AND('dirty','successor_open','transfer_scope_current'),
        'Transfer/supersede preserves open obligation while dirty',d11)


class Z3:
    """Use actual Z3 C API if the z3 executable is unavailable."""
    def __init__(self):
        exe=shutil.which('z3')
        self.exe=exe
        if exe:
            self.version=subprocess.check_output([exe,'-version'],text=True).strip()
            self.engine='cli'
            return
        libname=ctypes.util.find_library('z3')
        if not libname:
            raise RuntimeError('No genuine Z3 executable or shared library')
        self.lib=C.CDLL(libname)
        P=C.c_void_p
        self.lib.Z3_get_full_version.argtypes=[]
        self.lib.Z3_get_full_version.restype=C.c_char_p
        self.version=self.lib.Z3_get_full_version().decode()
        self.engine=f'c-api:{libname}'
        self.lib.Z3_mk_config.argtypes=[]
        self.lib.Z3_mk_config.restype=P
        self.lib.Z3_del_config.argtypes=[P]
        self.lib.Z3_mk_context.argtypes=[P]
        self.lib.Z3_mk_context.restype=P
        self.lib.Z3_del_context.argtypes=[P]
        self.lib.Z3_eval_smtlib2_string.argtypes=[P,C.c_char_p]
        self.lib.Z3_eval_smtlib2_string.restype=C.c_char_p

    def run(self,smt):
        if self.exe:
            r=subprocess.run([self.exe,'-in','-smt2'],input=smt,text=True,capture_output=True,timeout=10)
            if r.returncode or r.stderr.strip():
                raise RuntimeError(r.stdout+r.stderr)
            return r.stdout.strip()
        cfg=self.lib.Z3_mk_config()
        ctx=self.lib.Z3_mk_context(cfg)
        self.lib.Z3_del_config(cfg)
        try:
            return self.lib.Z3_eval_smtlib2_string(ctx,smt.encode()).decode().strip()
        finally:
            self.lib.Z3_del_context(ctx)


def main():
    sol=Z3()
    outdir=HERE/'smt'
    outdir.mkdir(exist_ok=True)
    results=[]
    for q in QUERIES:
        t=time.perf_counter()
        plain=q.smt()
        output=sol.run(plain)
        status=output.splitlines()[0].strip()
        # Query get-model only for SAT; preserve executable standalone files.
        smt=q.smt(status=='sat')
        raw=sol.run(smt) if status=='sat' else output
        if raw.splitlines()[0].strip()!=status:
            raise RuntimeError(f'{q.id}: unstable solver result')
        f=outdir/(q.id+'.smt2')
        f.write_text(smt)
        row={'id':q.id,'property':q.prop,'kind':q.kind,'expected':q.expected,
             'result':status,'ok':status==q.expected,'description':q.description,
             'smt_file':'smt/'+f.name,'sha256':hashlib.sha256(smt.encode()).hexdigest(),
             'solver_output':raw}
        results.append(row)
        print(f'{q.id:<43} {status:>5} (expected {q.expected})')
    summary={'main_commit':PIN,'engine':sol.engine,'version':sol.version,
             'scope':'proposed design models. Not runtime proofs.',
             'checks':len(results),'matched':sum(x['ok'] for x in results),
             'safety_unsat':sum(x['kind']=='safety' and x['result']=='unsat' for x in results),
             'mutants_sat':sum(x['kind']=='mutation' and x['result']=='sat' for x in results),
             'nonvacuity_sat':sum(x['kind']=='nonvacuity' and x['result']=='sat' for x in results),
             'boundary_sat':sum(x['kind']=='boundary' and x['result']=='sat' for x in results),
             'results':results}
    (HERE/'smt-results.json').write_text(json.dumps(summary,indent=2)+'\n')
    print(json.dumps({k:v for k,v in summary.items() if k!='results'},indent=2))
    if summary['checks']!=summary['matched']:
        raise SystemExit(1)


if __name__=='__main__': main()
