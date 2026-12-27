------------------------- MODULE CriteriaRed -------------------------
(* Prova red-green di un criterio. Il test corrente tst e' "red" (rosso alla base
   per un'asserzione) oppure "triv" (banale, verde alla base). Check (verde) registra
   il test controllato in chk e produce la prova rossa: la riusa se il suo digest
   coincide con il test corrente, altrimenti rieseguendo la base ne ricalcola l'esito.
   Review accetta solo con un check fresco e una prova rossa.
   Mutant: NONE = codice corretto; M1 check non confronta il digest e riusa la prova
   vecchia; M2 il check vecchio basta per la review. *)
EXTENDS Naturals
CONSTANT Mutant
VARIABLES tst, chk, proof, verdict
vars == <<tst, chk, proof, verdict>>
Tests == {"red", "triv"}
NoProof == [digest |-> "none", red |-> FALSE]
Init == /\ tst = "none" /\ chk = "none" /\ proof = NoProof /\ verdict = "none"
WriteTest == /\ tst = "none" /\ tst' \in Tests /\ verdict' = "none"
             /\ UNCHANGED <<chk, proof>>
ReplaceTest == /\ tst # "none" /\ tst' \in Tests \ {tst} /\ verdict' = "none"
               /\ UNCHANGED <<chk, proof>>
Reuse == IF Mutant = "M1" THEN proof # NoProof ELSE proof.digest = tst
Check == /\ tst # "none" /\ chk' = tst /\ verdict' = "none"
         /\ proof' = IF Reuse THEN proof ELSE [digest |-> tst, red |-> tst = "red"]
         /\ UNCHANGED tst
Fresh == IF Mutant = "M2" THEN chk # "none" ELSE chk = tst
Review == /\ Fresh /\ proof.red /\ verdict' = "accepted"
          /\ UNCHANGED <<tst, chk, proof>>
Next == WriteTest \/ ReplaceTest \/ Check \/ Review
Spec == Init /\ [][Next]_vars
TypeOK == /\ tst \in Tests \cup {"none"} /\ chk \in Tests \cup {"none"}
          /\ proof \in [digest: Tests \cup {"none"}, red: BOOLEAN]
          /\ verdict \in {"none", "accepted"}
\* accettato: la prova rossa riguarda il test corrente e il suo esito alla base e' rosso
Safe == verdict = "accepted" => (proof.digest = tst /\ proof.red /\ tst = "red")
NeverAccepted == verdict # "accepted"
=======================================================================
