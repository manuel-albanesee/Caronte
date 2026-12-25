# Fase 04 - banco

Run: `.icm/percorso-leggero/run.json`. Base Git: `80d6f0e` più le fasi 01, 02 e 03 applicate. Disegno: `input/disegno-consolidato.md`, sezioni 0, 11 (criterio 21) e 13.

## Obiettivo
Allineare il banco `tools/caronte-bench` al nuovo kit (P1 deciso):
- nessuna ancora letterale su `policy.cjs` o sull'hook resta nell'overlay del braccio B;
- braccio B = «kit con percorso leggero spento»: `CARONTE_LIGHT=off` esplicito;
- braccio C e default = kit con percorso leggero acceso, con `CARONTE_LIGHT=on` esplicito;
- ogni braccio con kit imposta `CARONTE_LIGHT` in modo esplicito e non lo eredita dall'ambiente;
- il braccio A resta vanilla e non riceve la variabile.
`tests/caronte-bench-runner.test.cjs`, rosso dopo la fase 03, torna verde.

## Scelte confermate dall'utente
Le scelte della sezione 0 del disegno sono confermate dall'utente e l'implementazione ha il via libera:
1. ICM sempre nel repository Caronte (`.claude/settings.json` con `CARONTE_LIGHT=off`, file non distribuito);
2. soglie 4 file / 2 di codice in balanced, 2 / 1 in strict;
3. runner diversi da node: respinta. Crapper e mutator si eseguono sempre sul codice consegnato; un piano con codice che non può produrre la ricevuta di qualità è negato nel percorso leggero (criterio c2 della sezione 4 del disegno). Non esiste uno stato «non applicabile».

Valori diversi da questi riportano la fase ad architetto-icm prima di partire.

## Chi scrive cosa
- Worker (implementazione-sonnet oppure ecc-tdd-guide, classe sviluppo, CAPABILITY: write) scrive nel clone candidato i soli file elencati sotto.
- Coordinatore: legge il diff, esegue la procedura di qualità, scrive `output/quality.json`, `output/review.json` e `output/percorso-leggero-001/handoff.md`, lancia `icm.cjs check`.

## File esatti
Modificabili:
- `tools/caronte-bench/bench.cjs`
- `tools/caronte-bench/arms/B/overlay.json`
- `tools/caronte-bench/arms/B/CLAUDE.append.md`
- `tests/caronte-bench-runner.test.cjs`

Ogni file elencato deve cambiare davvero: `quality-receipt.cjs check` richiede righe cambiate per ogni output. Se `overlay.json` diventa inutile si riduce al minimo coerente (per esempio `edits` vuoto con la nuova intestazione), non si elimina: l'eliminazione richiede di tornare ad architetto-icm.

Sola lettura:
- `input/disegno-consolidato.md`
- `tools/caronte-bench/review.cjs` (`KIT_TERMS` alla riga 35 resta; se servisse cambiarlo si torna ad architetto-icm)
- `.icm/bench-kit/01_protocollo/output/bench-kit-001/protocol.json` (cita l'overlay di `arms/B` e `bProcedure: leggera`; non si modifica)
- gli output delle fasi 01-03, coperti da `dependsOn`

## Fatti (base 80d6f0e)
- `bench.cjs` riga 32 `OVERLAY_PATH` (solo `.cjs` in hooks e routing); riga 33 `overlayHeadOk` con scope `icm-chain-light-work`; righe 121-126 `kitEnv(out, base, ctx)`; righe 127-134 `sessionEnvFor(arm, ctx)`, che chiama `kitEnv` se `arm !== 'A'` senza passargli il braccio; `sessionEnvFor` è chiamata anche alle righe 316, 351, 383, 678 e 830; righe 185-191 `applyArmB` agisce solo con `bProcedure === 'leggera'`; riga 103 `DROP_A` toglie già `CARONTE_*` al braccio A; riga 1426 esporta `applyOverlay`.
- `tests/caronte-bench-runner.test.cjs`: `copyKit` alle righe 31-40; pulizia dell'env alle righe 11-13; matrice degli agent alle righe 73-75; mutanti dell'overlay alle righe 1381-1397 e 1459-1472.

## Criteri di accettazione
1. `kitEnv` riceve il braccio; `out.CARONTE_LIGHT` vale `off` per B e `on` per C e per il default, anche se l'ambiente di partenza ha un valore diverso.
2. Per A, `sessionEnvFor('A', ...)` non contiene `CARONTE_LIGHT`, anche con `CARONTE_LIGHT=on` nell'ambiente di partenza.
3. `armAVanillaOk` resta vero solo se i settings di A hanno la sola chiave `permissions`. Nei bracci con kit i settings scritti dal banco hanno solo `permissions` ed eventualmente `env` con la sola chiave `CARONTE_LIGHT`; altre chiavi fanno fallire il controllo.
4. L'overlay di B non contiene più `find` letterali su `policy.cjs` o `validate-agent-brief.cjs`; `applyArmB`, `overlayHeadOk` e `OVERLAY_PATH` non dipendono da quei testi.
5. Test: `copyKit` esclude `.claude/settings.json`; accanto alle righe 11-13 si aggiunge `delete process.env.CARONTE_LIGHT`.
6. Accettazione funzionale:
   - copia del kit senza `settings.json` né env, brief con `LAVORO_LEGGERO` e piano leggero valido: esito ok;
   - stessa copia con `CARONTE_LIGHT=off`: throw con reason `icm_gate`;
   - con meta ICM valida, esito identico fra le due copie per tutta la matrice delle righe 73-75.
7. La misura vecchia resta ripetibile con il commit indicato in `doc/14-Benchmark.md`; il banco nuovo non pretende di riprodurla.
8. Le funzioni nuove o modificate in `bench.cjs` hanno CRAP < 10.

## Casi negativi obbligatori
- ambiente di partenza con `CARONTE_LIGHT=on` e braccio B: risultato `off`;
- ambiente con `CARONTE_LIGHT=off` e braccio C: risultato `on`;
- braccio A con la variabile nell'ambiente: assente;
- settings di un braccio con chiave estranea (per esempio `hooks`): controllo fallito;
- overlay con un `find` che non trova il testo: errore come oggi.

## Regole dei test
- Fixture con `mkdtempSync`; copie con `cpSync` e `dereference:true`; root con symlink supportata; env passato esplicitamente.
- Il worker esegue solo `node --test tests/caronte-bench-runner.test.cjs`.

## Procedura di qualità (orchestratore)
1. `node tools/ub-quality/ub-quality.cjs --check`
2. `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/04_banco`
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/04_banco --test-command "node --test tests/caronte-bench-runner.test.cjs" tools/caronte-bench/bench.cjs
   ```
   `overlay.json` e `CLAUDE.append.md` sono dati senza logica e restano fuori dal mutator. Crapper e mutator sono obbligatori su `bench.cjs`.
4. Se un mutante sopravvive nel codice toccato o una funzione ha CRAP >= 10, il lavoro torna al worker.
5. Scrivi l'handoff, poi esegui `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 04_banco`.

## Esclusioni
- `.icm/bench-kit` e il suo protocollo;
- `tools/caronte-bench/review.cjs` e gli altri file del banco non elencati;
- routing, hook, `light-path.cjs`, `quality-receipt.cjs` (un difetto lì dà BLOCCATO);
- la documentazione, compreso `doc/14-Benchmark.md` (fase 05);
- gli altri run.

## Handoff (stile Keep a Log)
`output/percorso-leggero-001/handoff.md`: Aggiunto, Modificato, Motivi; per ogni criterio il test che lo copre; i comandi con esito; i mutanti equivalenti; cosa cambia per chi ripete la misura vecchia.

## Criterio di arresto
Fermati quando `tests/caronte-bench-runner.test.cjs` passa, la ricevuta di qualità è valida e il verify passa.
