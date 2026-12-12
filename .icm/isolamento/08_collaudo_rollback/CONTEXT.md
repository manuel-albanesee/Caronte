# 08_collaudo_rollback — P7: collaudo, migrazione, diagnostica, rollback, dossier

L'utente non è raggiungibile: annota le scelte nell'handoff.

## Da fare
1. Aggiungi `diagnose` a `isolate-cli.cjs`? NO: non è nei file autorizzati. Usa `status` esistente e documenta; se manca un campo diagnostico essenziale annotalo nell'handoff.
2. `tests/isolation-rollback.test.cjs`: prova di rollback end-to-end in cartella temporanea: stato iniziale senza isolamento, `enable` (probe iniettato), verifica che le variabili siano presenti, `disable`, verifica che `settings.local.json` torni identico (byte a byte) allo stato iniziale preservando altre chiavi; ripetibile; `install-project --dry-run` e `update` non attivano l'isolamento (guarda come i test esistenti invocano l'installer). Rimuovi le cartelle temporanee.
3. `docs/Caronte_Dossier_Accettazione_Isolamento.md`: tabella V01–V18 con esito reale per test (nome del test o file), classe di evidenza (eseguito su questo host, simulato, non attestato per assenza di backend/host), nessuna affermazione non provata; sezione backend e capacità effettivamente attestati (MXC su host build 26200 per le fasi 04, UI granulari non eseguita; Sandlock e Windows Sandbox non attestati), matrice CI esistente (Node 22/24, Windows/Linux, leggi `.github/workflows` se presente) e cosa non è stato possibile eseguire, migrazione, diagnostica, rollback, decisione sul supporto Node 22 e su Headroom (dichiara "non decisa/non provata" se manca evidenza).
4. Note in README.md, README.it.md e GUIDA.md: la modalità isolata è opt-in, NON attiva di default, come si sceglie (`caronte isolate enable --backend ...`), come si torna indietro (`caronte isolate disable`), limiti e stato di attestazione. Italiano in README.it.md e GUIDA.md, inglese in README.md, stile dei paragrafi vicini.

## Esito
Handoff con file, test, "Scelte" e non attestato.
