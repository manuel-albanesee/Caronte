------------------------ MODULE RequirementAcceptance ------------------------
(* Accettazione di un criterio di un file di requisiti. Il file ha un testo txt
   (digest astratto) e una revisione rev; Plan fotografa digest e revisione; Review
   prova il piano (proved raccoglie i digest provati); Accept stampa una riga di
   accettazione con il digest del PIANO se la review e' provata e il digest del
   piano e' uguale a quello del file; Paste incolla la riga nel file piu' tardi
   (azione separata, il testo puo' essere gia' cambiato); Edit cambia il testo in
   ogni momento, con o senza aumento di revisione. Status = accettato se il digest
   dell'accettazione incollata e' uguale a quello del testo corrente.
   Mutant: NONE = codice corretto; M1 status confronta la revisione invece del
   digest; M2 accept usa il digest del file corrente senza confrontarlo con il piano. *)
EXTENDS Naturals, FiniteSets
CONSTANT Mutant
VARIABLES txt, rev, plan, reviewed, proved, printed, filed
vars == <<txt, rev, plan, reviewed, proved, printed, filed>>
Texts == {"a", "b", "c"}
MaxRev == 3
NoPlan == [d |-> "none", r |-> 0]
NoAcc == [d |-> "none", r |-> 0]
Init == /\ txt = "a" /\ rev = 1 /\ plan = NoPlan /\ reviewed = FALSE
        /\ proved = {} /\ printed = NoAcc /\ filed = NoAcc
Edit == /\ txt' \in Texts \ {txt} /\ rev' \in {rev, IF rev < MaxRev THEN rev + 1 ELSE rev}
        /\ UNCHANGED <<plan, reviewed, proved, printed, filed>>
MakePlan == /\ plan' = [d |-> txt, r |-> rev] /\ reviewed' = FALSE
            /\ UNCHANGED <<txt, rev, proved, printed, filed>>
Review == /\ plan # NoPlan /\ ~reviewed /\ reviewed' = TRUE
          /\ proved' = proved \cup {plan.d}
          /\ UNCHANGED <<txt, rev, plan, printed, filed>>
Same == IF Mutant = "M2" THEN TRUE ELSE plan.d = txt
AcceptDigest == IF Mutant = "M2" THEN txt ELSE plan.d
Accept == /\ plan # NoPlan /\ reviewed /\ Same
          /\ printed' = [d |-> AcceptDigest, r |-> plan.r]
          /\ UNCHANGED <<txt, rev, plan, reviewed, proved, filed>>
Paste == /\ printed # NoAcc /\ filed' = printed
         /\ UNCHANGED <<txt, rev, plan, reviewed, proved, printed>>
Next == Edit \/ MakePlan \/ Review \/ Accept \/ Paste
Spec == Init /\ [][Next]_vars
Accepted == IF Mutant = "M1" THEN filed # NoAcc /\ filed.r = rev
            ELSE filed # NoAcc /\ filed.d = txt
TypeOK == /\ txt \in Texts /\ rev \in 1..MaxRev
          /\ plan \in [d: Texts \cup {"none"}, r: 0..MaxRev]
          /\ reviewed \in BOOLEAN /\ proved \subseteq Texts
          /\ printed \in [d: Texts \cup {"none"}, r: 0..MaxRev]
          /\ filed \in [d: Texts \cup {"none"}, r: 0..MaxRev]
\* accettato: il digest dell'accettazione e' quello del testo corrente e quel testo e' stato provato da un piano
Safe == Accepted => (filed.d = txt /\ txt \in proved)
NeverAccepted == ~Accepted
=============================================================================
