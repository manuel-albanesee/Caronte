------------------------ MODULE ScheduleLifecycle ------------------------
EXTENDS Naturals, FiniteSets
CONSTANTS Requests, Revisions, Profiles, BadRevision
VARIABLES revision, chosenProfile, owner, grantRevision, grantProfile,
          revoked, pending, started, badRevision, badBegin
vars == <<revision, chosenProfile, owner, grantRevision, grantProfile,
          revoked, pending, started, badRevision, badBegin>>
None == 0
Init == /\ revision = None /\ chosenProfile = None /\ owner = None
        /\ grantRevision = None /\ grantProfile = None
        /\ revoked = FALSE /\ pending = FALSE /\ started = FALSE
        /\ badRevision = FALSE /\ badBegin = FALSE
Publish(r, p) == /\ ~started /\ r = revision + 1 /\ r \in Revisions /\ p \in Profiles
 /\ revision' = r /\ chosenProfile' = p
 /\ UNCHANGED <<owner, grantRevision, grantProfile, revoked, pending, started, badRevision, badBegin>>
Admit(q, r, p) == /\ owner = None /\ revision # None /\ ~started
 /\ r <= revision /\ (r = revision \/ BadRevision) /\ p = chosenProfile
 /\ owner' = q /\ grantRevision' = r /\ grantProfile' = p
 /\ revoked' = FALSE /\ started' = TRUE /\ badRevision' = (badRevision \/ (r # revision))
 /\ UNCHANGED <<revision, chosenProfile, pending, badBegin>>
Begin(q) == /\ owner = q /\ ~revoked /\ ~pending
 /\ pending' = TRUE /\ badBegin' = (badBegin \/ revoked)
 /\ UNCHANGED <<revision, chosenProfile, owner, grantRevision, grantProfile, revoked, started, badRevision>>
Revoke == /\ owner # None /\ ~revoked /\ revoked' = TRUE
 /\ UNCHANGED <<revision, chosenProfile, owner, grantRevision, grantProfile, pending, started, badRevision, badBegin>>
Stop == /\ pending /\ pending' = FALSE
 /\ UNCHANGED <<revision, chosenProfile, owner, grantRevision, grantProfile, revoked, started, badRevision, badBegin>>
Reconcile == Stop
Release == /\ owner # None /\ revoked /\ ~pending
 /\ owner' = None /\ grantRevision' = None /\ grantProfile' = None
 /\ UNCHANGED <<revision, chosenProfile, revoked, pending, started, badRevision, badBegin>>
Next == (\E r \in Revisions, p \in Profiles: Publish(r, p)) \/
 (\E q \in Requests, r \in Revisions, p \in Profiles: Admit(q, r, p)) \/
 (\E q \in Requests: Begin(q)) \/ Revoke \/ Stop \/ Reconcile \/ Release
Spec == Init /\ [][Next]_vars
TypeOK == /\ revision \in Revisions \cup {None} /\ chosenProfile \in Profiles \cup {None}
 /\ owner \in Requests \cup {None} /\ grantRevision \in Revisions \cup {None}
 /\ grantProfile \in Profiles \cup {None} /\ revoked \in BOOLEAN /\ pending \in BOOLEAN
 /\ started \in BOOLEAN /\ badRevision \in BOOLEAN /\ badBegin \in BOOLEAN
UniqueGrant == owner \in Requests \cup {None}
ResourceExclusion == Cardinality({q \in Requests: owner = q}) <= 1
ProfileConsistency == owner # None => grantProfile = chosenProfile
SafeRevision == ~badRevision
NoAfterRevocation == ~badBegin
PendingHasGrant == pending => owner # None
=============================================================================
