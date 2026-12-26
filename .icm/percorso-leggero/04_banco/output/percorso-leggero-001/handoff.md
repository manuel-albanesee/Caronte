# Handoff 04_banco

BASE_04: `445187497b50a0308ab11820424f4bf9bc05596f` (dopo la chiusura di qualita-veloce 04_rivalidazione).

## Aggiunto
- `bench.cjs`: `kitSettingsOk` e `sharedSettingsOk`, usate dal controllo `configIsolation` del preflight sui settings condivisi della copia di prova.
- Test: percorso leggero reale su una copia del kit, `CARONTE_LIGHT` per braccio, settings condivisi, overlay vuoto, regressione W4.

## Modificato
- `kitEnv` riceve il braccio e imposta sempre `CARONTE_LIGHT`: `off` per B, `on` per gli altri bracci con kit; le varianti di maiuscole della chiave vengono tolte prima.
- Overlay di B: scope `light-path-off`, `files` vuoto. Il motore accetta da 0 a 4 file; le altre validazioni restano.
- `arms/B/CLAUDE.append.md`: B è il kit con percorso leggero spento.
- Test dell'overlay: fixture sintetiche al posto delle ancore su `policy.cjs` e sull'hook. Il confronto fra kit e copia modificata è sostituito dal test funzionale del criterio 6.

## Corretto
- W4: `git apply` in `rebuildProject` ignora `core.autocrlf` dell'ambiente.
- Test «CLI: home fuori dal repo...»: controllava tutto il percorso, compresa la TMPDIR di chi lancia i test. Il wrapper di qualità usa `caronte-ubq-*`, quindi lì falliva sempre. Ora controlla la parte scelta dal banco; con `homeRootFor` mutata in `Caronte-home-` il test fallisce (prova del worker).

## Motivi
- Il percorso leggero è ora nel kit: il confronto si ottiene con la variabile, senza modificare una copia.

## Criteri e test
| Criterio | Copertura |
|---|---|
| 1, 2 | «kitEnv: CARONTE_LIGHT off per B, on per C, assente per A, una sola chiave» |
| 3 | «kitSettingsOk: solo permissions ed env...»; test esistenti di `armAVanillaOk` |
| 4 | «overlay B: forma dichiarata» e lettura del diff |
| 5 | «copyKit senza settings.json condiviso...» |
| 6 | «percorso leggero del kit: ok senza variabile, icm_gate con CARONTE_LIGHT=off, matrice identica con ICM» |
| 7 | rinviato a 05_docs-rules, che scrive il commit in `doc/14-Benchmark.md` |
| 8, 11 | ricevuta `output/quality.json` |
| 9 | «--remeasure: la ricostruzione ignora core.autocrlf dell'ambiente Git»; gli altri due test `--remeasure` sono invariati |
| 10 | nessuna occorrenza nuova di skip, todo, only o process.platform nel diff |

## Comandi ed esiti
- W4 prima della correzione (worker): rosso, atteso `export const x = 1;\n`, ottenuto `export const x = 1;\r\n`; 21 falliti su 129, di cui 20 già presenti.
- `node --test tests/caronte-bench-runner.test.cjs` (orchestratore): 132 riusciti, 0 falliti; stesso esito con `--preserve-symlinks` e con una TMPDIR che contiene «caronte».
- Primo giro di qualità: fermato alla copertura per il test della home, nessuna ricevuta. Secondo giro: completato.
- crapper: massimo 8,1 nel file (`preflightChecks`, non toccata); funzioni toccate sotto 10.
- mutator: 43 eliminati su 43 nelle righe toccate di `bench.cjs`, 0 sopravvissuti, 0 non coperti, 0 timeout.
- `delivery.cjs check`: non eseguito, le modifiche sono avvenute nel clone candidato; i test sono coperti dai comandi sopra.
- Suite completa: non eseguita in questa fase (spetta alla 06).

## Mutanti equivalenti
Nessuno.

## Dryer
Dryer: 0 coppie toccate, 0 motivate, 98 non toccate, log a65582fa2989

## Voci aperte
- CI Windows: vedi «Riapertura F4».

## Per chi ripete la misura vecchia
- I risultati già pubblicati si riferiscono al vecchio braccio B (copia del kit con ICM saltato). Per ripeterli serve il commit che la fase 05 indica in `doc/14-Benchmark.md`: il banco nuovo misura un confronto diverso.

## Limiti
- Il benchmark non è stato rieseguito con i bracci nuovi.
- Le ricevute di altri run che dichiarano `bench.cjs` o il test del runner (per esempio `.icm/bench-kit`) non si rigenerano qui.

## Riapertura F4 (2026-12-26)
- CI Windows prima della correzione. Commit: d76d5c1. Run: 51896133186. Esito: 7 falliti con Node 22 e gli stessi 7 con Node 24, di cui uno di questa fase («percorso leggero del kit»).
- Causa: `os.devNull` su Windows vale `\\.\nul`, che Git non accetta come file di configurazione.
- Correzione: costante `NULL_DEVICE` (`NUL` su Windows, `os.devNull` altrove), usata nei due punti. Nessun test saltato o indebolito.
- Test mirati su Linux: 132 riusciti su 132. crapper: nessuna funzione toccata a 10 o più.
- mutator su tutto `bench.cjs`: 798 eliminati su 802, 0 non coperti, 8 timeout; 4 sopravvissuti in funzioni non toccate (`buildPilot`, `sumOf`, `readPilotCap`, `capUsdOf`).
- Conferma su Windows: aperta, si legge sulla CI dopo la pubblicazione; l'esito va nell'handoff della fase 06.
