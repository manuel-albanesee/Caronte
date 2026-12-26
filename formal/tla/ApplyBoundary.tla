--------------------------- MODULE ApplyBoundary ---------------------------
EXTENDS Naturals
CONSTANT Mutant
VARIABLE s
vars == <<s>>
Init == s = [phase |-> "APPLYING", journal |-> "PREPARED", tree |-> "BASE",
             policy |-> 0, receipt |-> 0, starts |-> 0,
             proofOK |-> TRUE, foreignUnchanged |-> TRUE, rearmed |-> FALSE]
(* PREPARED is durable; the tree can change before recording the effect.
   "tree" describes ground truth, which is not assumed available to recovery
   without inspection. A partial write is deliberately modelled. *)
FirstWrite ==
  /\ s.phase = "APPLYING" /\ s.journal = "PREPARED"
  /\ (s.tree = "BASE" \/ s.rearmed) /\ s.starts < 2
  /\ (s.receipt = s.policy \/ Mutant = "STALE")
  /\ s' = [s EXCEPT !.tree = "PARTIAL", !.starts = @ + 1, !.rearmed = FALSE,
            !.proofOK = @ /\ (s.receipt = s.policy),
            !.foreignUnchanged = @ /\ Mutant # "FOREIGN"]
LastWrite ==
  /\ s.phase = "APPLYING" /\ s.journal = "PREPARED"
  /\ s.tree = "PARTIAL"
  /\ (s.receipt = s.policy \/ Mutant = "STALE")
  /\ s' = [s EXCEPT !.tree = "TARGET",
            !.proofOK = @ /\ (s.receipt = s.policy)]
Commit ==
  /\ s.phase = "APPLYING" /\ s.journal = "PREPARED"
  /\ (s.tree = "TARGET" \/ (Mutant = "PARTIAL" /\ s.tree = "PARTIAL"))
  /\ s' = [s EXCEPT !.journal = "COMMITTED", !.phase = "APPLIED"]
PolicyChange == /\ s.policy = 0 /\ s' = [s EXCEPT !.policy = 1]
Crash ==
  /\ s.phase = "APPLYING"
  /\ s' = [s EXCEPT !.phase = "SUSPENDED"]
(* Verified rollback and exact-target adoption are single abstract actions.
   Real implementation must demonstrate their preconditions with evidence. *)
RecoverBase ==
  /\ s.phase = "SUSPENDED" /\ s.tree = "BASE"
  /\ s' = [s EXCEPT !.journal = "ABORTED", !.phase = "ABORTED"]
RecoverTarget ==
  /\ s.phase = "SUSPENDED" /\ s.tree = "TARGET"
  /\ s' = [s EXCEPT !.journal = "COMMITTED", !.phase = "APPLIED"]
RecoverPartial ==
  /\ s.phase = "SUSPENDED" /\ s.tree = "PARTIAL"
  /\ s' = [s EXCEPT !.tree = IF Mutant = "ROLLBACK" THEN @ ELSE "BASE",
            !.journal = "ABORTED", !.phase = "ABORTED"]
BlindRestart ==
  /\ Mutant = "BLIND" /\ s.phase = "SUSPENDED" /\ s.tree # "BASE"
  /\ s' = [s EXCEPT !.phase = "APPLYING", !.rearmed = TRUE]
TerminalStutter == /\ s.phase \in {"SUSPENDED", "APPLIED", "ABORTED"} /\ UNCHANGED s
Next == FirstWrite \/ LastWrite \/ Commit \/ PolicyChange \/ Crash
        \/ RecoverBase \/ RecoverTarget \/ RecoverPartial \/ BlindRestart \/ TerminalStutter
Spec == Init /\ [][Next]_vars
TypeOK == s \in [phase: {"APPLYING", "SUSPENDED", "APPLIED", "ABORTED"},
                   journal: {"PREPARED", "COMMITTED", "ABORTED"},
                   tree: {"BASE", "PARTIAL", "TARGET"}, policy: 0..1, receipt: 0..1,
                   starts: 0..2, proofOK: BOOLEAN, foreignUnchanged: BOOLEAN, rearmed: BOOLEAN]
ApplyOnce == s.starts <= 1
AppliedExact == s.phase = "APPLIED" => (s.tree = "TARGET" /\ s.journal = "COMMITTED")
AbortExact == s.phase = "ABORTED" => (s.tree = "BASE" /\ s.journal = "ABORTED")
CurrentProof == s.proofOK
ForeignUnchanged == s.foreignUnchanged
NeverSuspendedPartial == ~(s.phase = "SUSPENDED" /\ s.tree = "PARTIAL")
NeverSuspendedTarget == ~(s.phase = "SUSPENDED" /\ s.tree = "TARGET")
=============================================================================
