----------------------------- MODULE Lifecycle -----------------------------
EXTENDS Integers, FiniteSets
CONSTANTS Agents, Sessions, MaxGen, Mutant
VARIABLE s
vars == <<s>>
NoOwner == 0
Active == {"OPEN", "BOUND", "DRAINING", "FROZEN", "REVIEWED", "APPLYING"}
Terminal == {"APPLIED", "ABORTED", "SUSPENDED"}
Phases == Active \cup Terminal \cup {"IDLE"}

Fresh(g, p, sess) ==
  [ gen |-> g, phase |-> IF g = 0 THEN "IDLE" ELSE "OPEN",
    session |-> sess, grantPolicy |-> p, owner |-> NoOwner, observed |-> {}, admitted |-> {}, pending |-> {},
    badReplay |-> FALSE, badSession |-> FALSE, badPhase |-> FALSE,
    badPolicy |-> FALSE, badScope |-> FALSE, policy |-> p, receipt |-> -1,
    journal |-> "NONE", effects |-> 0, proofOK |-> TRUE, recovered |-> FALSE ]

Init == s = Fresh(0, 0, 0)
Start(sess) == /\ s.phase \in {"IDLE", "ABORTED", "APPLIED"}
         /\ s.gen < MaxGen
         /\ s' = Fresh(s.gen + 1, s.policy, sess)

Observe(a) == /\ Mutant = "SPLIT"
              /\ s.phase = "OPEN"
              /\ s.owner = NoOwner
              /\ a \notin s.observed
              /\ s' = [s EXCEPT !.observed = @ \cup {a}]

Admit(a, requestGen, requestSession, scoped) ==
  /\ (s.phase \in {"OPEN", "BOUND"} \/
      (Mutant = "REVOKE" /\ s.phase = "DRAINING"))
  /\ a \notin s.pending
  /\ (requestGen = s.gen \/ Mutant = "REPLAY")
  /\ (requestSession = s.session \/ Mutant = "SESSION")
  /\ (s.grantPolicy = s.policy \/ Mutant = "POLICY")
  /\ (scoped \/ Mutant = "SCOPE")
  /\ (s.owner = NoOwner \/ s.owner = a \/
       (Mutant = "SPLIT" /\ a \in s.observed))
  /\ s' = [s EXCEPT !.phase = "BOUND", !.owner = a,
            !.observed = @ \ {a},
            !.admitted = @ \cup {a}, !.pending = @ \cup {a},
            !.badReplay = @ \/ (requestGen # s.gen),
            !.badScope = @ \/ ~scoped,
            !.badSession = @ \/ (requestSession # s.session),
            !.badPolicy = @ \/ (s.grantPolicy # s.policy),
            !.badPhase = @ \/ (s.phase = "DRAINING")]

Complete(a) == /\ s.phase \in {"BOUND", "DRAINING"}
               /\ a \in s.pending
               /\ s' = [s EXCEPT !.pending = @ \ {a}]
Revoke == /\ s.phase \in {"OPEN", "BOUND"}
          /\ s' = [s EXCEPT !.phase = "DRAINING"]
Freeze == /\ s.phase = "DRAINING"
          /\ (s.pending = {} \/ Mutant = "FREEZE")
          /\ s' = [s EXCEPT !.phase = "FROZEN"]
Receipt == /\ s.phase = "FROZEN"
           /\ s.grantPolicy = s.policy
           /\ s' = [s EXCEPT !.phase = "REVIEWED", !.receipt = s.policy]
Reject == /\ s.phase = "FROZEN"
          /\ s' = [s EXCEPT !.phase = "ABORTED"]
PolicyChange == /\ s.policy = 0
                /\ s' = [s EXCEPT !.policy = 1]
PrepareApply ==
  /\ s.phase = "REVIEWED"
  /\ (s.receipt = s.policy \/ Mutant = "EVIDENCE")
  /\ s' = [s EXCEPT !.phase = "APPLYING", !.journal = "PREPARED"]
Effect ==
  /\ s.phase = "APPLYING"
  /\ s.journal = "PREPARED"
  /\ s.effects < 2
  /\ (s.receipt = s.policy \/ Mutant = "EVIDENCE")
  /\ s' = [s EXCEPT !.journal = "EFFECT", !.effects = @ + 1,
            !.proofOK = @ /\ (s.receipt = s.policy)]
Finalize ==
  /\ s.phase = "APPLYING"
  /\ s.journal = "EFFECT"
  /\ s' = [s EXCEPT !.phase = "APPLIED", !.journal = "CLOSED"]
Crash ==
  /\ s.phase \in {"OPEN", "BOUND", "DRAINING", "APPLYING"}
  /\ s' = [s EXCEPT !.phase = "SUSPENDED"]
(* Abstract deadline/supervisor step. Suspended is an explicit terminal
   outcome for progress, NOT a grant release or proof of cessation. *)
Timeout ==
  /\ s.phase \in Active
  /\ s' = [s EXCEPT !.phase = "SUSPENDED"]
(* Only this event supplies independent proof that an in-flight operation
   terminated. No pending record is discarded on timeout alone. *)
Reconcile(a) ==
  /\ s.phase = "SUSPENDED"
  /\ a \in s.pending
  /\ s' = [s EXCEPT !.pending = @ \ {a}]
Recover ==
  /\ s.phase = "SUSPENDED"
  /\ s.pending = {}
  /\ IF s.journal = "EFFECT"
       THEN IF Mutant = "RECOVERY"
              THEN s' = [s EXCEPT !.phase = "APPLYING", !.journal = "PREPARED"]
              ELSE s' = [s EXCEPT !.phase = "APPLIED", !.journal = "CLOSED", !.recovered = TRUE]
       ELSE /\ s.journal \in {"NONE", "PREPARED"}
            /\ s' = [s EXCEPT !.phase = "ABORTED", !.journal = "NONE"]

TerminalStutter == /\ s.phase \in Terminal /\ UNCHANGED s
Next == (\E sess \in Sessions : Start(sess)) \/ (\E a \in Agents : Observe(a) \/ Complete(a) \/ Reconcile(a))
        \/ (\E a \in Agents, r \in 1..s.gen, sess \in Sessions, scoped \in BOOLEAN : Admit(a,r,sess,scoped))
        \/ Revoke \/ Freeze \/ Receipt \/ Reject \/ PolicyChange
        \/ PrepareApply \/ Effect \/ Finalize \/ Crash \/ Timeout \/ Recover \/ TerminalStutter

Spec == Init /\ [][Next]_vars
LiveSpec == Spec /\ WF_vars(Timeout)

TypeOK ==
  s \in [gen: 0..MaxGen, phase: Phases, session: Sessions \cup {0},
         grantPolicy: 0..1, owner: Agents \cup {NoOwner},
         observed: SUBSET Agents, admitted: SUBSET Agents, pending: SUBSET Agents,
         badReplay: BOOLEAN, badSession: BOOLEAN, badPhase: BOOLEAN,
         badPolicy: BOOLEAN, badScope: BOOLEAN, policy: 0..1, receipt: -1..1,
         journal: {"NONE", "PREPARED", "EFFECT", "CLOSED"}, effects: 0..2,
         proofOK: BOOLEAN, recovered: BOOLEAN]
UniqueOwner == /\ Cardinality(s.admitted) <= 1
               /\ (s.owner = NoOwner => s.admitted = {})
               /\ (s.owner # NoOwner => s.admitted = {s.owner})
NoReplay == ~s.badReplay
NoForeignSession == ~s.badSession
NoAfterRevocation == ~s.badPhase
CurrentPolicy == ~s.badPolicy
ScopeOK == ~s.badScope
Drained == s.phase \in {"FROZEN", "REVIEWED", "APPLYING", "APPLIED", "ABORTED"}
           => s.pending = {}
ApplyEvidence == s.proofOK
ApplyOnce == s.effects <= 1
JournalOK == /\ (s.journal = "PREPARED" => s.effects = 0)
             /\ (s.journal \in {"EFFECT", "CLOSED"} => s.effects = 1)
             /\ (s.phase = "APPLIED" => s.journal = "CLOSED")
             /\ (s.phase = "ABORTED" => s.effects = 0)
NeverApplied == s.phase # "APPLIED"
NeverRecovered == ~s.recovered
NeverSuspendedWithPending == ~(s.phase = "SUSPENDED" /\ s.pending # {})
NeverSecondGen == s.gen < 2
Progress == (s.phase \in Active) ~> (s.phase \in Terminal)
=============================================================================
