# Decisione PR 19 (P09; T19, T21, T22): distribuzione, ripristino e scenario completo

Decisione di decisione-opus. Vincolo di manuel: TLA+ e Z3 obbligatori, installati sulla macchina, sempre usati.

## 1. Asset e strumenti
- `extraAssets` di install.cjs: aggiunti `tools/formal-tools/formal-tools.cjs`, `tools/formal-tools/zip.cjs` e
  `docs/Caronte_Formale.md`. `formal/` (modelli, gate) resta fuori: serve solo allo sviluppo di Caronte.
- `formal-setup.cjs`: `planFormal` e `setupFormal`, con `tools` iniettabile. Lo chiamano solo la CLI di install-project e
  di update; mai un hook, mai l'avvio di una sessione.
- Errore di scaricamento: riepilogo con l'errore ed exitCode 1, i file del kit restano installati.
- `--verify` richiede Z3 e il jar di TLA+. Java assente è solo un avviso. `--dry-run` riporta `planned`.

## 2. Ripristino
- `caronte rollback [<backup>] [--dry-run]`, modulo `rollback.cjs`.
- Manifest del backup v2: `{version: 2, createdAt, entries: [{path, existed, installed}]}`; `installed` è l'impronta del
  file scritto dall'installazione.
- Rifiuti, prima di ogni scrittura: ROLLBACK_NONE, ROLLBACK_PATH, ROLLBACK_LEGACY, ROLLBACK_CHANGED, ROLLBACK_ACTIVE.
  Nessun `--force`. Già ripristinato: uscita 0.
- Non ripristina le dipendenze sulla macchina né lo stato di deleghe, budget e autopilota.

## 3. Test (tests/install-distribution.test.cjs)
- F09 T19: seconda installazione idempotente; aggiornamento da v1 che preserva hook personalizzati e file locali, con la PTC
  spenta; asset presenti nel progetto consumatore e `formal/` assente; ripristino e rifiuti; formal-setup senza rete.
- F09 T21: la telemetria che fallisce non cambia la decisione; ENOSPC durante il commit della delega non lascia alcun
  permesso e lo stato resta incerto fino a prova; dati canarino assenti da audit, telemetria, budget, journal e risultati
  del planner.
- T22: un solo scenario A, B, C in un repository Git temporaneo, ogni passo in un nuovo processo Node: B fallisce, viene
  corretto e revisionato, si riavvia, C parte solo dopo il pass valido di B. Undici controlli, uno per proprietà F01-F11.
- tests/kit-extra-assets.test.cjs: i test che fissavano la distribuzione precedente seguono la nuova decisione.

## 4. Documenti
Codici d'errore, capacità per backend, installazione e ripristino in docs/Caronte_Formale.md; README italiano e inglese;
CONSEGNA.md e skill sviluppo-icm per il ricontrollo dell'autorizzazione prima di ogni nuova delega.
Decisione registrata in docs/decisioni/.
