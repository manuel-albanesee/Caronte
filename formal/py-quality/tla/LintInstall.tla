------------------------- MODULE LintInstall -------------------------
(* Installazione concorrente di ruff e check. Due installatori, ciascuno con una
   propria cartella parziale (part): scarica il binario in part, scrive il manifest
   in part (binSha256 = sha del binario), poi rename verso la cartella finale.
   Il rename fallisce se la destinazione esiste: si riusa quella.
   Un check legge manifest, poi binario (con la sua sha), poi decide.
   Mutant: NONE = codice corretto; M1 manifest e binario scritti direttamente nella
   cartella finale, manifest prima; M2 l'installatore il cui rename fallisce toglie
   la cartella finale; M3 check non confronta binSha256 con il binario. *)
EXTENDS Naturals
CONSTANT Mutant
VARIABLES fin, pc, pBin, pMan, cpc, rm, rb, verdict
vars == <<fin, pc, pBin, pMan, cpc, rm, rb, verdict>>
Inst == {1, 2}
Direct == Mutant = "M1"
\* bin: none, part (scritto a meta), good (sha uguale a binSha256 del manifest), bad (alterato)
NoDir == [ex |-> FALSE, bin |-> "none", man |-> "none"]
Init == /\ fin = NoDir /\ pc = [i \in Inst |-> "init"]
        /\ pBin = [i \in Inst |-> "none"] /\ pMan = [i \in Inst |-> "none"]
        /\ cpc = "idle" /\ rm = "none" /\ rb = "none" /\ verdict = "none"
Start(i) == /\ pc[i] = "init"
            /\ pc' = [pc EXCEPT ![i] = IF Direct THEN "man" ELSE "dl1"]
            /\ fin' = IF Direct /\ ~fin.ex THEN [fin EXCEPT !.ex = TRUE] ELSE fin
            /\ verdict' = "none" /\ UNCHANGED <<pBin, pMan, cpc, rm, rb>>
\* M1: scritture dirette nella cartella finale, manifest prima del binario
DMan(i) == /\ Direct /\ pc[i] = "man" /\ fin.ex
           /\ fin' = [fin EXCEPT !.man = "ok"] /\ pc' = [pc EXCEPT ![i] = "dl1"]
           /\ verdict' = "none" /\ UNCHANGED <<pBin, pMan, cpc, rm, rb>>
DDl1(i) == /\ Direct /\ pc[i] = "dl1" /\ fin.ex
           /\ fin' = [fin EXCEPT !.bin = "part"] /\ pc' = [pc EXCEPT ![i] = "dl2"]
           /\ verdict' = "none" /\ UNCHANGED <<pBin, pMan, cpc, rm, rb>>
DDl2(i) == /\ Direct /\ pc[i] = "dl2" /\ fin.ex
           /\ fin' = [fin EXCEPT !.bin = "good"] /\ pc' = [pc EXCEPT ![i] = "done"]
           /\ verdict' = "none" /\ UNCHANGED <<pBin, pMan, cpc, rm, rb>>
\* codice corretto: binario in part, manifest in part, rename
PDl1(i) == /\ ~Direct /\ pc[i] = "dl1"
           /\ pBin' = [pBin EXCEPT ![i] = "part"] /\ pc' = [pc EXCEPT ![i] = "dl2"]
           /\ verdict' = "none" /\ UNCHANGED <<fin, pMan, cpc, rm, rb>>
PDl2(i) == /\ ~Direct /\ pc[i] = "dl2"
           /\ pBin' = [pBin EXCEPT ![i] = "good"] /\ pc' = [pc EXCEPT ![i] = "man"]
           /\ verdict' = "none" /\ UNCHANGED <<fin, pMan, cpc, rm, rb>>
PMan(i) == /\ ~Direct /\ pc[i] = "man"
           /\ pMan' = [pMan EXCEPT ![i] = "ok"] /\ pc' = [pc EXCEPT ![i] = "ren"]
           /\ verdict' = "none" /\ UNCHANGED <<fin, pBin, cpc, rm, rb>>
\* rename atomico: fallisce se la destinazione esiste, e allora si riusa quella
Rename(i) == /\ ~Direct /\ pc[i] = "ren"
             /\ IF ~fin.ex
                THEN /\ fin' = [ex |-> TRUE, bin |-> pBin[i], man |-> pMan[i]]
                     /\ pc' = [pc EXCEPT ![i] = "done"]
                ELSE /\ fin' = fin /\ pc' = [pc EXCEPT ![i] = "clean"]
             /\ verdict' = "none" /\ UNCHANGED <<pBin, pMan, cpc, rm, rb>>
Clean(i) == /\ ~Direct /\ pc[i] = "clean"
            /\ pBin' = [pBin EXCEPT ![i] = "none"] /\ pMan' = [pMan EXCEPT ![i] = "none"]
            /\ fin' = IF Mutant = "M2" THEN NoDir ELSE fin
            /\ pc' = [pc EXCEPT ![i] = "done"]
            /\ verdict' = "none" /\ UNCHANGED <<cpc, rm, rb>>
\* il binario installato viene alterato, ma mai con un check in corso
Tamper == /\ cpc = "idle" /\ fin.ex /\ fin.bin = "good"
          /\ fin' = [fin EXCEPT !.bin = "bad"] /\ verdict' = "none"
          /\ UNCHANGED <<pc, pBin, pMan, cpc, rm, rb>>
ReadMan == /\ cpc = "idle" /\ cpc' = "r1" /\ rm' = fin.man /\ verdict' = "none"
           /\ UNCHANGED <<fin, pc, pBin, pMan, rb>>
ReadBin == /\ cpc = "r1" /\ cpc' = "r2" /\ rb' = fin.bin
           /\ UNCHANGED <<fin, pc, pBin, pMan, rm, verdict>>
BinOk == IF Mutant = "M3" THEN rb \in {"good", "bad"} ELSE rb = "good"
Decide == /\ cpc = "r2" /\ cpc' = "idle"
          /\ verdict' = IF rm = "ok" /\ BinOk THEN "accepted" ELSE "refused"
          /\ rm' = "none" /\ rb' = "none"
          /\ UNCHANGED <<fin, pc, pBin, pMan>>
Next == \/ \E i \in Inst : Start(i) \/ DMan(i) \/ DDl1(i) \/ DDl2(i) \/ PDl1(i) \/ PDl2(i)
                           \/ PMan(i) \/ Rename(i) \/ Clean(i)
        \/ Tamper \/ ReadMan \/ ReadBin \/ Decide
Spec == Init /\ [][Next]_vars
TypeOK == /\ fin \in [ex: BOOLEAN, bin: {"none", "part", "good", "bad"}, man: {"none", "ok"}]
          /\ pc \in [Inst -> {"init", "man", "dl1", "dl2", "ren", "clean", "done"}]
          /\ pBin \in [Inst -> {"none", "part", "good"}] /\ pMan \in [Inst -> {"none", "ok"}]
          /\ cpc \in {"idle", "r1", "r2"} /\ rm \in {"none", "ok"}
          /\ rb \in {"none", "part", "good", "bad"}
          /\ verdict \in {"none", "accepted", "refused"}
\* check accettato: binario completo e manifest coerente (binSha256 = sha del binario);
\* un installatore che ha finito lascia una cartella finale completa
SafeCheck == verdict = "accepted" => (fin.ex /\ fin.man = "ok" /\ fin.bin = "good")
SafeInst == \A i \in Inst : pc[i] = "done" => (fin.ex /\ fin.man = "ok" /\ fin.bin \in {"good", "bad"})
Safe == SafeCheck /\ SafeInst
=======================================================================
