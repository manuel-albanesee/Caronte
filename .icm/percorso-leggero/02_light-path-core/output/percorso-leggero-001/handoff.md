# Handoff 02_light-path-core

## Aggiunto
- `.claude/routing/light-path.cjs`: classificazione, gate del percorso leggero, debito di verifica ricavato dal contenuto, `close`, `settle`, `void`, rimedio leggero e rimedio via ICM, riga di comando `close|settle|status`.
- `tests/light-path.test.cjs`: 86 test. Il nome di ogni test inizia con il numero del criterio che copre.

| Criteri | Test |
|---|---|
| 1-7, 15, 17 | test omonimi su gate e classify |
| 8, 11, 12, 33, 34, 36, 41, 44 | test omonimi e T1a-T1d |
| 9, 10, 16, 26, 30, 31 | test omonimi e T2b-T2d |
| 18, 19, 37 | test 18, 18b, 19, 37, 9b e test A su `settled` |
| 13, 28, 32, 35, 38-40, 42, 43 | test omonimi con ricevuta reale e T2a |
| 22-25, 27 | test omonimi su `qualityReady` |
| radice non valida, CLI | c7, 13 CLI main, CLI processo |

## Modificato
- Nessun file preesistente. Il modulo non è ancora collegato alla policy: lo fa la fase 03.

## Corretto
- Dopo il primo mutator: test su messaggio d'errore di Git, identità e data del commit di riferimento, scrittura atomica dello stato. Tolta l'opzione `force` senza effetto in `treeOf`.
- `settled` chiude solo il proprio piano. Tolta la possibilità di passare dall'esterno un controllo di qualità alternativo.

## Motivi
- Il debito dipende dal contenuto dei file e non da ciò che dichiara chi consegna.
- Crapper e mutator sono sempre richiesti per il codice: nessuno stato li sostituisce. Dove non si possono eseguire, il gate nega.

## Comandi ed esiti (orchestratore)
- `node --test tests/light-path.test.cjs`: 86 riusciti, 0 falliti.
- crapper: massimo 9 (`lightGate`), sotto la soglia di 10.
- mutator, primo giro: 260 uccisi su 275, 15 sopravvissuti, ricevuta rifiutata. Secondo giro: 274 su 274, 0 sopravvissuti, 0 non coperti.
- `delivery.cjs handoff` e `review` su `6367593e-b825-454a-bbd6-c9718127fe7e` e `b8634214-4bd6-4d36-8668-c62569793735`: registrati, diff letto.
- `delivery.cjs check`: non eseguito, le modifiche sono avvenute nel clone candidato. I test sono coperti dal comando sopra e dal verify.
- Suite completa: non eseguita in questa fase (spetta alla 06).

## Mutanti
- Nessun sopravvissuto e nessuna equivalenza da motivare.

## Limiti e voci da verificare
- Una scrittura diretta senza delega dopo `void` o `close` non riapre il debito: la copre il controllo di fine turno.
- Dopo la chiusura di X, il debito di Y rimisura anche i file di X.
- `superseded.json` e `void.json` si scrivono durante la lettura dello stato; ripetere la lettura non cambia nulla.
- Parte dei test è stata scritta dopo la bozza del codice: l'ordine TDD non è stato rispettato del tutto.
- P2, P4, P6 e P8 del contratto restano limiti dichiarati. P9: misurato, massimo 9.

# Rivalidazione qualita-veloce-001 (2026-12-26)

Ricevuta rigenerata in v2, base `f6b9129c52f8d3a0d140ec021b1b76f69ec05226`, perché qualita-veloce 03b ha cambiato `tests/light-path.test.cjs` (W1).
- crapper: massimo 9 (`lightGate`).
- mutator, 29 minuti: 274 eliminati su 274, 0 non coperti, 0 timeout.
- Mutanti: nessun sopravvissuto.

Dryer: 1 coppie toccate, 1 motivate, 97 non toccate, log 872a9ac1d020
- 219b8637513a (`tests/light-path.test.cjs:33-36`, `tests/ptc-bench-real-cases.test.cjs:14-17`): helper di quattro righe che scrive un file di prova. Le suite sono autonome.
