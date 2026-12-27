------------------------ MODULE QualityReceipt ------------------------
(* Ciclo modifica, ricevuta, check con piu runner di test.
   Mutant: NONE = codice corretto; M1 check rilancia sempre con node;
   M2 check non confronta la versione dei test; M3 runner mancante: si salta
   il rilancio e si accetta; M4 l'impronta non contiene il runner. *)
EXTENDS Naturals, FiniteSets
CONSTANT Mutant
VARIABLES src, tst, inst, rcpt, verdict, Pass, ran
vars == <<src, tst, inst, rcpt, verdict, Pass, ran>>
Runners == {"node", "vitest"}
\* sentinella: record con s fuori dominio (TLC non confronta stringa e record)
None == [s |-> 2, t |-> 2, r |-> "none", fp |-> "-"]
PassDom == [(0..1) \X (0..1) \X Runners -> BOOLEAN]
Avail(r) == r = "node" \/ r \in inst
\* impronta del codice corretto: contiene il runner richiesto
FP(r) == IF Mutant = "M4" THEN "-" ELSE r
Init == /\ src = 0 /\ tst = 0 /\ inst = {} /\ rcpt = None /\ verdict = "none"
        /\ Pass \in PassDom /\ ran = {}
EditSrc == /\ src' = 1 - src /\ verdict' = "none"
           /\ UNCHANGED <<tst, inst, rcpt, Pass, ran>>
EditTst == /\ tst' = 1 - tst /\ verdict' = "none"
           /\ UNCHANGED <<src, inst, rcpt, Pass, ran>>
Install == /\ inst = {} /\ inst' = {"vitest"} /\ verdict' = "none"
           /\ UNCHANGED <<src, tst, rcpt, Pass, ran>>
Uninstall == /\ inst # {} /\ inst' = {} /\ verdict' = "none"
             /\ UNCHANGED <<src, tst, rcpt, Pass, ran>>
\* ricevuta nuova: il runner viene eseguito davvero
Receipt(r) ==
  /\ Avail(r) /\ Pass[src, tst, r]
  /\ rcpt' = [s |-> src, t |-> tst, r |-> r, fp |-> FP(r)]
  /\ ran' = ran \cup {<<src, tst, r>>} /\ verdict' = "none"
  /\ UNCHANGED <<src, tst, inst, Pass>>
\* ricevuta che eredita la prova precedente senza rieseguire
Reuse(r) ==
  /\ rcpt # None /\ Avail(r)
  /\ rcpt.s = src /\ rcpt.t = tst /\ rcpt.fp = FP(r)
  /\ rcpt' = [s |-> src, t |-> tst, r |-> r, fp |-> FP(r)]
  /\ verdict' = "none"
  /\ UNCHANGED <<src, tst, inst, Pass, ran>>
RunnerOf == IF Mutant = "M1" THEN "node" ELSE rcpt.r
Check ==
  /\ rcpt # None
  /\ LET okVer == rcpt.s = src /\ (rcpt.t = tst \/ Mutant = "M2")
         okRun == IF Mutant = "M3" /\ ~Avail(RunnerOf) THEN TRUE
                  ELSE Avail(RunnerOf) /\ Pass[src, tst, RunnerOf]
     IN verdict' = IF okVer /\ okRun THEN "accepted" ELSE "refused"
  /\ UNCHANGED <<src, tst, inst, rcpt, Pass, ran>>
Next == EditSrc \/ EditTst \/ Install \/ Uninstall \/ Check
        \/ \E r \in Runners : Receipt(r) \/ Reuse(r)
Spec == Init /\ [][Next]_vars
TypeOK == /\ src \in 0..1 /\ tst \in 0..1 /\ inst \subseteq {"vitest"}
          /\ rcpt \in {None} \cup [s: 0..1, t: 0..1, r: Runners, fp: Runners \cup {"-"}]
          /\ verdict \in {"none", "accepted", "refused"}
          /\ Pass \in PassDom /\ ran \subseteq ((0..1) \X (0..1) \X Runners)
Safe == /\ verdict = "accepted" =>
            /\ rcpt # None /\ rcpt.s = src /\ rcpt.t = tst
            /\ Avail(rcpt.r) /\ Pass[src, tst, rcpt.r]
        \* una ricevuta attesta solo runner eseguiti con successo su quegli s, t
        /\ rcpt # None => <<rcpt.s, rcpt.t, rcpt.r>> \in ran
NeverVitestAccepted == ~(verdict = "accepted" /\ rcpt.r = "vitest")
=========================================================================
