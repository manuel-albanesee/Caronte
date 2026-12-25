# Fase 03 - policy-integration

Run: `.icm/percorso-leggero/run.json`. Base Git: `80d6f0e` più le fasi 01 e 02 applicate. Disegno: `input/disegno-consolidato.md`, sezioni 0, 2, 4, 5, 8 e 11.

## Obiettivo
Attivare il percorso leggero nel routing:
- `policy.cjs` (`checkRouting`) delega il gate di scrittura a `light-path.gate`;
- l'hook `validate-agent-brief.cjs` riconosce i metadati di INPUT `LAVORO_LEGGERO` e `RIMEDIO` e passa l'OBIETTIVO al gate;
- `policy.json` riceve il blocco `lightPath`;
- `.claude/settings.json` del repository Caronte imposta l'interruttore a `off` (scelta 1 della sezione 0, confermata dall'utente);
- i testi di `routingHint` e `blockReason` seguono la sezione 5.

## Scelte confermate dall'utente
Le scelte della sezione 0 del disegno sono confermate dall'utente e l'implementazione ha il via libera:
1. ICM sempre nel repository Caronte (`.claude/settings.json` con `CARONTE_LIGHT=off`, file non distribuito);
2. soglie 4 file / 2 di codice in balanced, 2 / 1 in strict;
3. runner diversi da node: respinta. Crapper e mutator si eseguono sempre sul codice consegnato; un piano con codice che non può produrre la ricevuta di qualità è negato nel percorso leggero (criterio c2 della sezione 4 del disegno). Non esiste uno stato «non applicabile».

Valori diversi da questi riportano la fase ad architetto-icm prima di partire.

## Chi scrive cosa
- Worker (implementazione-sonnet oppure ecc-tdd-guide, classe sviluppo, CAPABILITY: write) scrive nel clone candidato:
  - `.claude/routing/policy.cjs`
  - `.claude/hooks/validate-agent-brief.cjs`
  - `.claude/routing/policy.json`
  - `.claude/settings.json` (nuovo)
  - `tests/policy.test.cjs`
- Coordinatore:
  - legge il diff;
  - applica i file di controllo in questo ordine: `policy.cjs`, `validate-agent-brief.cjs`, `policy.json`, `settings.json`. Delivery rifiuta `.claude/settings*.json` in scrittura, quindi `settings.json` lo copia il coordinatore dal clone;
  - esegue la procedura di qualità;
  - scrive `output/quality.json`, `output/review.json` e `output/percorso-leggero-001/handoff.md`;
  - lancia `icm.cjs check`.

## File esatti
Modificabili:
- `.claude/routing/policy.cjs`
- `.claude/hooks/validate-agent-brief.cjs`
- `.claude/routing/policy.json`
- `.claude/settings.json`
- `tests/policy.test.cjs`

Sola lettura:
- `input/disegno-consolidato.md`
- `.claude/routing/delivery.cjs`
- gli output delle fasi 01 e 02, coperti da `dependsOn`

## Criteri di accettazione
1. Attraverso `checkRouting` e l'hook valgono i criteri 1-7, 14, 15, 17, 22, 23, 25 e 26 della sezione 11 del disegno, con i messaggi della sezione 5. Il criterio c2 (qualità eseguibile) si applica attraverso il routing: `checkRouting` passa al gate `UB_TOOLS_DIR` dall'ambiente, con il default di `ub-quality.cjs`.
2. Non regressione (criterio 14):
   - `ICM_SKIP` resta negato;
   - le deleghe ICM senza debito passano con lo stesso esito di oggi;
   - i test esistenti di `tests/policy.test.cjs` passano senza modifiche alle asserzioni, salvo i testi di `routingHint`/`blockReason` cambiati dalla sezione 5, da elencare nell'handoff.
3. Con un debito aperto, una delega di scrittura senza `RIMEDIO` e senza ICM del run di rimedio viene negata (criterio 8, visto dal routing).
4. Riconoscimento nell'hook:
   - `LAVORO_LEGGERO` e `RIMEDIO` sono metadati di INPUT: si aggiungono alla lista `inputMetadata` dell'hook (riga 39 alla base 80d6f0e, accanto a `'ICM_SKIP'`, `'FSR_SKIP'` e agli altri), non alle etichette di VINCOLI;
   - l'hook passa il testo dell'OBIETTIVO al gate.
   Un brief senza OBIETTIVO resta negato come oggi.
5. `policy.json` contiene `lightPath` con:
   - `enabled: true`
   - `minReason: 20`
   - `thresholds.balanced` con 4 file e 2 di codice
   - `thresholds.strict` con 2 file e 1 di codice
   - `sensitivePrefixes`
   - `qualityExt: [".js", ".cjs", ".mjs"]`
   - `docExt: [".md", ".txt", ".json", ".yml", ".yaml", ".toml"]`
   Questi sono i valori confermati delle sezioni 0 e 2. Le soglie stanno solo qui: il codice non ha valori di soglia propri, salvo predefiniti identici a questi.
6. `.claude/settings.json` contiene solo `{"env":{"CARONTE_LIGHT":"off"}}`. La scelta 1 è confermata dall'utente: il file si scrive in questa fase. Con `off` ogni delega leggera è negata, ma `close` e il rimedio via ICM funzionano (criteri 7, 9b e 16).
7. Piano mancante (criterio 17): `LAVORO_LEGGERO` senza `REVIEW_ID` o con piano non trovato è negato con reason `icm_gate`; il messaggio contiene «piano di consegna» e indica `REVIEW_ID` / `delivery.cjs plan` oppure `ICM_RUN`/`ICM_STAGE`.
8. Le funzioni nuove o modificate in `policy.cjs` e nell'hook hanno CRAP < 10. Le logiche si estraggono in funzioni piccole.
9. Propagazione dell'env: un test mostra che `CARONTE_LIGHT` arriva al gate dall'ambiente dell'hook. Se non è verificabile in un test, l'handoff lo dichiara «non verificato» (P5).
10. Banco (P1 deciso): `tests/caronte-bench-runner.test.cjs` può restare rosso dopo questa fase e torna verde nella fase 04. Fra la 03 e la 04 non si pubblica sul branch di lavoro. Il worker non lo esegue e non lo modifica.

## Casi negativi obbligatori
- `LAVORO_LEGGERO` più `ICM_RUN`;
- `LAVORO_LEGGERO` senza piano (reason `icm_gate`);
- motivo corto;
- piano oltre soglia, in balanced e in strict;
- percorso sensibile;
- interruttore spento;
- `ICM_SKIP`;
- debito aperto senza `RIMEDIO`;
- `LAVORO_LEGGERO` scritto in VINCOLI invece che in INPUT: non vale come metadato;
- piano con codice e un test vitest (messaggio c2);
- piano con un sorgente `.ts` o `.rb` (messaggio c2);
- `UB_TOOLS_DIR` vuoto e piano con codice (messaggio c2).

## Regole dei test
- Le fixture usano `mkdtempSync`.
- Le copie si fanno con `cpSync` e `dereference:true`.
- I test reggono una root con symlink.
- L'env si passa esplicitamente ai processi figli.
- Ogni test prepara un proprio `UB_TOOLS_DIR` temporaneo (tool finti per i casi ammessi, vuoto per il caso dei tool mancanti) e non dipende dai tool installati sulla macchina.
- Il worker esegue solo:
  `node --test tests/policy.test.cjs tests/light-path.test.cjs`

## Procedura di qualità (orchestratore)
1. `node tools/ub-quality/ub-quality.cjs --check`
2. `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/03_policy-integration`
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/03_policy-integration --test-command "node --test tests/policy.test.cjs tests/light-path.test.cjs" .claude/routing/policy.cjs .claude/hooks/validate-agent-brief.cjs
   ```
   `policy.json` e `settings.json` sono configurazione senza logica, quindi restano fuori dal mutator.
4. Se un mutante sopravvive o una funzione ha CRAP >= 10, il lavoro torna al worker.
5. Scrivi l'handoff, poi esegui `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 03_policy-integration`.

## Esclusioni
- `light-path.cjs`, salvo un difetto bloccante: in quel caso BLOCCATO, e si torna alla fase 02;
- `delivery.cjs`;
- `tools/caronte-bench` e `tests/caronte-bench-runner.test.cjs` (fase 04);
- la documentazione (fase 05);
- `.claude/settings.local.json` e `settings.routing.example.json`;
- gli altri run.

## Handoff (stile Keep a Log)
`output/percorso-leggero-001/handoff.md` contiene:
- le sezioni Aggiunto, Modificato e Motivi;
- i testi cambiati;
- lo stato di P5;
- i comandi con il loro esito;
- i mutanti equivalenti;
- la nota che il test del banco resta da sistemare nella fase 04.

## Da verificare
- P5: propagazione dell'env

## Criterio di arresto
Fermati quando i test mirati passano, la ricevuta di qualità è valida e il verify passa.
