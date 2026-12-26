# PTC locale attiva di default

Stato: dossier del run ICM `ptc-default`. Ogni riga dice cosa è stato eseguito davvero; i numeri vengono dagli handoff delle fasi e dalla misura del run `ptc-locale`. Dove manca una prova c'è scritto "non attestato".

## Cosa è attivo di default

- Un server MCP stdio, `tools/ptc-local/ptc-mcp-server.cjs`, con due tool: `ptc_run` e `ptc_validate`. Sono di sola lettura, usano come root la cwd del progetto e passano dal runner `runPlan`.
- L'installazione registra il server come `ptc` in `.mcp.json` (comando `node`, percorso assoluto del server nel progetto) e aggiunge in `settings.local.json` solo l'allow di lettura. La registrazione passa da `ptc-mcp.cjs` e dal modulo condiviso `mcp-register.cjs`, usato anche da `fsr-mcp.cjs`.
- `mcp__ptc__ptc_run` è negato sempre al coordinatore (`ptc_scope`); `ptc_validate` costa 0 per il coordinatore. Il CLI costa 1 lettura di budget, qualunque sia il numero di chiamate interne del piano.
- Solo i profili di sola lettura senza Bash elencano i due tool nella riga `tools:`.
- Il server accetta solo le ricette `icm_summary`, `file_stats` e `multi_grep` (e gli handle dei loro risultati); altre ricette e piani liberi danno `E_SCOPE`. Il CLI resta invariato.
- La regola di CLAUDE.md richiama `mcp__ptc__ptc_run` solo per agent di sola lettura senza Bash e solo per `icm_summary`, `file_stats` e `multi_grep`, dove la misura mostra risparmio; per il resto valgono gli strumenti nativi, senza soglia numerica; `ptc_run` valida il piano internamente, quindi `ptc_validate` non va chiamato prima (resta per debug). La scrittura del piano e della catena ICM spetta a Opus.

## Come funziona

1. A costruire la richiesta è l'agent di sola lettura, con una delle tre ricette, e chiama `mcp__ptc__ptc_run`.
2. Il server esegue il piano con `runPlan` nella root del progetto e restituisce solo il risultato finale, non le letture intermedie.
3. Il hook `coordinator-budget` include `mcp__ptc__ptc_run` nel matcher e lo nega sempre al coordinatore. `ptc_validate` non consuma budget.
4. Decisione: nessun suggerimento automatico alla terza lettura. Era stato provato e rimosso perché rompeva 8 test esistenti del budget. Il richiamo sta nel messaggio di blocco del budget e nella regola di CLAUDE.md.
5. L'installazione è idempotente. Gli hash delle versioni precedenti dei profili sono in `previous-files.json` (`ptcDefaultHashes`), così l'aggiornamento non genera conflitti.

## Come si disattiva

Impostare `CARONTE_PTC_MCP=off` prima di installare o aggiornare: il server `ptc` non viene registrato e l'allow non viene aggiunto. Il kit non disattiva altro. La skill locale `ptc-locale` e il suo CLI restano opt-in come prima.

## Matrice dei profili

| Contesto | `mcp__ptc__ptc_run` / `ptc_validate` | Note |
|---|---|---|
| coordinatore | `ptc_run` negato sempre (`ptc_scope`); `ptc_validate` costa 0 | negato |
| implementazione-haiku | negato | ha Bash: negato |
| implementazione-sonnet | negato | ha Bash: negato |
| ecc-tdd-guide | negato | ha Bash: negato |
| ecc-build-error-resolver | negato | ha Bash: negato |
| ecc-java-build-resolver | negato | ha Bash: negato |
| ricerca-web-haiku | negato | non è nell'allowlist: negato |
| ricerca-haiku | ammessi (`ptc_run` e `ptc_validate`) | subagent non isolati: sola lettura, senza Bash, solo le tre ricette |
| Explore | ammessi (`ptc_run` e `ptc_validate`) | sola lettura, senza Bash, solo le tre ricette |
| decisione-opus | ammessi | sola lettura, solo le tre ricette |
| reviewer ECC (ecc-code-reviewer, ecc-typescript-reviewer, ecc-java-reviewer, ecc-csharp-reviewer) | ammessi | sola lettura, solo le tre ricette |
| agent sconosciuti | negato | l'allowlist è per nome |
| isolamento strict | negato a tutti i worker | il server legge la root reale, non la copia candidata; qualsiasi altro `mcp__ptc__*` è negato |

## Limiti noti

- Sola lettura: nessuna scrittura.
- L'allowlist è per nome e blocca anche un agent dell'utente senza Bash.
- ReDoS di `grep`: mitigato, non eliminato (vedi `docs/Caronte_PTC_Locale_Contratto.md`).
- TOCTOU residuo sui percorsi (stesso contratto).
- Il testo letto è dato, non istruzione.
- Il server gira con `process.cwd()` come root.
- In isolamento strict non è disponibile.
- Pilota V18 e task aperti restano nelle issue GitHub 15-18, non legate a questo run. La catena `mxc-ptc` ha le fasi 03-05 da rieseguire.

## Evidenze

Test mirati del run (da lanciare uno alla volta, in serie):

- `node --test tests/ptc-mcp-server.test.cjs`
- `node --test tests/ptc-mcp-install.test.cjs`
- `node --test tests/ptc-mcp-policy.test.cjs`
- `node --test tests/ptc-default-doc.test.cjs`

Esiti misurati dal coordinatore:

- Suite completa del repository: 756 test, 719 pass, 0 fail, 37 skip (Windows 11, Node 22).
- Qualità (crapper senza copertura): server MCP CC massimo 7; `mcp-register.cjs` CC massimo 4; le funzioni nuove in `install.cjs` (`mcpSteps`, `planMcp`), `policy.cjs` e `delivery.cjs` sotto 9. Le funzioni preesistenti `install`, `cli`, `enforceWorker` restano sopra soglia (issue 16).
- Dryer: nessun duplicato dopo l'estrazione del modulo condiviso; prima c'era un duplicato di punteggio 1,00 tra `fsr-mcp.cjs` e `ptc-mcp.cjs`.
- Mutator (in WSL, uccisi su totale): server 60/61 (prima 52/63; il sopravvissuto è `useWorker true->false`, equivalente perché l'output non cambia); `mcp-register.cjs` 20/20; righe PTC di `policy.cjs` tutte uccise; righe PTC di `delivery.cjs` 10/11 (il sopravvissuto è la concatenazione nel testo di un messaggio d'errore).
- Prova dal vivo con `claude -p` in un progetto temporaneo con il kit installato: il coordinatore ha chiamato `mcp__ptc__ptc_run` con un piano glob più 6 readFile e ha risposto correttamente (6 documenti); il registro del runner ha una riga con `calls: 7` (1 invocazione, 7 chiamate interne). Questo è il comportamento precedente al run `ptc-solo-conveniente`: oggi la chiamata del coordinatore è negata. Il primo tentativo con `ricerca-haiku` prima dell'aggiunta dei tool ai profili ha mostrato lo strumento non disponibile al subagent (limite dell'elenco `tools:`); dopo la correzione `ricerca-haiku` ha chiamato `mcp__ptc__ptc_run` una volta e ha ottenuto 6. La prova richiede un indice FSR (FSR_HOME), perché senza indice le deleghe sono bloccate.
- Misura dei byte (run `ptc-locale`, fase 03, file `.icm/ptc-locale/03_misura/output/ptc-locale-001/misura.md`): soglia di riduzione 20%, mediana dei tre compiti 68,3%, soglia superata. Il benchmark successivo in token reali (`docs/Caronte_PTC_Benchmark.md`) non ha mostrato risparmio: per questo la regola d'uso non fissa una soglia di letture.

## Cosa non è di default

La PTC dell'API Anthropic non è attiva: richiede chiave, rete e costo separato, usa un container ospitato senza ZDR e con retention fino a 30 giorni da verificare. Resta il PoC `tools/ptc-poc/ptc-runner.cjs`, opt-in, mai provato con una chiave reale: non attestato.
