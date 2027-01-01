# F05.01 — ambito e limiti

Preparazione locale; prerequisito M07.04.04 non acquisito e integrazione non certificata. Nessuna attivazione e nessuna prova end-to-end.

La sintassi Lean separa espressioni naturali e booleane; il significato usa naturali matematici. Sono stati scritti enunciati e dimostrazioni per accordo, limiti per induzione e limite numerico con al più 64 foglie. **Compilazione, controllo del kernel e degli assiomi pendenti**: `node formal/lean/check.cjs` non può avviarsi localmente perché `lake` non è installato. Le affermazioni sul modello non sono quindi ancora prove ricontrollate. La CI deve eseguire il comando con la toolchain fissata.

Node valida struttura, tipi e dimensioni, copia e congela l'AST e i valori primitivi prima della valutazione. Le proprietà accessorie sono rifiutate senza invocare getter; Proxy JavaScript e le primitive del runtime sono nella base fidata, non sandboxate. Il test confronta il calcolo su confini, stati fuori dominio e mutanti con un riferimento aritmetico. Non prova la corrispondenza universale Lean–Node né la traduzione JS, la proiezione del ledger o gli effetti; tali legami richiedono F05.02–F05.03 e i prerequisiti M07.

Il test `f05-core` include anche funzionalità sperimentali F05.02/F05.03 preesistenti: il loro esito non costituisce certificazione o accettazione di tali fasi.
