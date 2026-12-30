------------------------ MODULE ScheduleLifecycle ------------------------
EXTENDS Naturals, FiniteSets
CONSTANTS Requests, Revisions, Profiles, BadRevision
VARIABLES revision, chosenProfile, owner, revoked, pending, bad
vars == <<revision, chosenProfile, owner, revoked, pending, bad>>
Init == /\ revision = 0 /\ chosenProfile = 0 /\ owner = 0
        /\ revoked = FALSE /\ pending = FALSE /\ bad = FALSE
Publish(r, p) == /\ owner = 0 /\ revision = 0 /\ r \in Revisions /\ p \in Profiles
                 /\ revision' = r /\ chosenProfile' = p
                 /\ UNCHANGED <<owner, revoked, pending, bad>>
Admit(q, r, p) == /\ owner = 0 /\ ~revoked /\ revision # 0
                  /\ (r = revision \/ BadRevision) /\ p = chosenProfile
                  /\ owner' = q /\ pending' = TRUE /\ bad' = (r # revision)
                  /\ UNCHANGED <<revision, chosenProfile, revoked>>
Revoke == /\ owner # 0 /\ ~revoked /\ revoked' = TRUE
          /\ UNCHANGED <<revision, chosenProfile, owner, pending, bad>>
Stop == /\ pending /\ pending' = FALSE
        /\ UNCHANGED <<revision, chosenProfile, owner, revoked, bad>>
Reconcile == /\ revoked /\ ~pending /\ owner # 0 /\ owner' = 0
             /\ UNCHANGED <<revision, chosenProfile, revoked, pending, bad>>
Next == (\E r \in Revisions, p \in Profiles: Publish(r, p)) \/
        (\E q \in Requests, r \in Revisions, p \in Profiles: Admit(q, r, p)) \/ Revoke \/ Stop \/ Reconcile
Spec == Init /\ [][Next]_vars
SafeRevision == ~bad
=============================================================================
