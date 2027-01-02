# M08.04 — documentazione operativa, stato parziale

Base del checkout `35872d6cab09417a1e60a67a822a4f2ede223b05`. Questa ricevuta accompagna la revisione documentale di `docs/Caronte_Formale.md` e `doc/14-Benchmark.md`; non costituisce una verifica di un kit installato pulito né la chiusura dell'integrazione.

## Esempio di profilo

Il log conservato `profile-test.log` riporta un caso passato, zero falliti e zero saltati per il test mirato descritto nella guida. Il test usa una HOME dedicata con strumenti formali, repository e host di fixture, e sostituisce `requireGrantReady`: verifica il rifiuto `FV_DISPATCH_PROFILE` del profilo differente, non l'ammissione host completa. L'esecuzione riportata è Linux nel checkout di sviluppo; il log non registra da solo il comando o la versione dell'ambiente. Il comando riproducibile e il rimedio sono nella guida.

## Stato e limiti

- La matrice separa modello Lean, esplorazione finita TLC, query Z3, test e misure; i risultati e le ipotesi sono limitati alle rispettive ricevute. La verifica Lean CI citata riguarda il commit specifico indicato nella ricevuta M07.03.
- M08.02 resta preparatoria: i percorsi misurati non sono comparabili; il pilota enforce è aperto.
- Il guard M08.03 rifiuta il rollback e la prova a vuoto per tutti i manifest versione 2; la ricevuta integrata ne descrive test e limiti. Non è una prova di downgrade sicuro: barriera condivisa, snapshot e compatibilità restano da realizzare.
- La procedura completa su installazione pulita Linux e Windows, inclusi migrazione e recupero, è rinviata. Windows non è stato verificato per questo task.

## SHA-256

```text
e14c5884a70bacec8299b386c48f77009de0e7d1a7f7c26cc214bde24b719a5e  evidence/M08.04/profile-test.log
235cb67fea92cf0aa53677eb94198a17d180eab58b244b745d622ee1522315f5  tests/dispatch-baseline.test.cjs
fc881ac76b459a8d3656fd4cee8be7639ee85c9e695331c45a2323ce579bec66  docs/Caronte_Formale.md
b22139c5ac2526bed7373ea6b6520878ace250627fdc50c4f764c517730dd143  doc/14-Benchmark.md
```
