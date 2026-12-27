------------------------ MODULE CoverageFreshness ------------------------
(* Copertura Java del lancio corrente. Ogni lancio fa: clean, mvn test, lettura.
   Il clean toglie i report surefire e jacoco dei lanci precedenti. Maven esce con 0
   anche se nessun test e stato eseguito (emendamento E1): l'esito non basta, si
   leggono i report surefire e jacoco. La copertura e accettata solo se entrambi i
   report esistono. I report di un lancio finiscono "old" all'inizio del successivo.
   Mutant: NONE = codice corretto; M1 niente clean; M2 il clean non toglie il report
   surefire, che resta vecchio e viene accettato anche senza report jacoco. *)
EXTENDS Naturals
CONSTANT Mutant
VARIABLES launch, pc, surefire, jacoco, cleaned, mvn, ran, verdict
vars == <<launch, pc, surefire, jacoco, cleaned, mvn, ran, verdict>>
Age(r) == IF r = "new" THEN "old" ELSE r
Init == /\ launch = 0 /\ pc = "idle" /\ surefire = "none" /\ jacoco = "none"
        /\ cleaned = FALSE /\ mvn = "none" /\ ran = FALSE /\ verdict = "none"
Start == /\ pc \in {"idle", "done"} /\ launch < 2
         /\ launch' = launch + 1 /\ pc' = "started"
         /\ surefire' = Age(surefire) /\ jacoco' = Age(jacoco)
         /\ cleaned' = FALSE /\ mvn' = "none" /\ ran' = FALSE /\ verdict' = "none"
Clean == /\ pc = "started" /\ pc' = "cleaned"
         /\ cleaned' = (Mutant /= "M1")
         /\ jacoco' = IF Mutant = "M1" THEN jacoco ELSE "none"
         /\ surefire' = IF Mutant \in {"M1", "M2"} THEN surefire ELSE "none"
         /\ UNCHANGED <<launch, mvn, ran, verdict>>
Maven == /\ pc = "cleaned" /\ pc' = "tested"
         /\ mvn' = "zero" /\ ran' \in BOOLEAN
         /\ surefire' = IF ran' THEN "new" ELSE surefire
         /\ jacoco' = IF ran' THEN "new" ELSE jacoco
         /\ UNCHANGED <<launch, cleaned, verdict>>
Read == /\ pc = "tested" /\ pc' = "done"
        /\ verdict' = IF mvn = "zero" /\ surefire /= "none" /\ (jacoco /= "none" \/ Mutant = "M2")
                      THEN "accepted" ELSE "refused"
        /\ UNCHANGED <<launch, surefire, jacoco, cleaned, mvn, ran>>
Finished == launch = 2 /\ pc = "done" /\ UNCHANGED vars
Next == Start \/ Clean \/ Maven \/ Read \/ Finished
Spec == Init /\ [][Next]_vars
TypeOK == /\ launch \in 0..2
          /\ pc \in {"idle", "started", "cleaned", "tested", "done"}
          /\ surefire \in {"none", "old", "new"} /\ jacoco \in {"none", "old", "new"}
          /\ cleaned \in BOOLEAN /\ mvn \in {"none", "zero"} /\ ran \in BOOLEAN
          /\ verdict \in {"none", "accepted", "refused"}
\* copertura accettata: report surefire e jacoco del lancio corrente e almeno un test eseguito
Safe == verdict = "accepted" => (surefire = "new" /\ jacoco = "new" /\ ran)
=======================================================================
