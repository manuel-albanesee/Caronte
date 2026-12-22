# Handoff 15_chiusura (ptc-v3-001)

Stato gruppi: A chiuso, B chiuso (test scritto, esecuzione a carico del check/orchestratore), C chiuso, D chiuso (fonte: coordinatore), E chiuso.

## Keep a Log (azioni e motivi)
- A: letti p15.json, CONTEXT.md, sezione 10 del piano (r.386-434). Handoff creato subito per limite di 12 turni.
- B: aggiunto in `tests/ptc-bench-v3.test.cjs` il test "B05 seed 1..300" subito prima del test `percentile`. Motivo: il mutante r.136 di `edgeSet` in `tools/ptc-bench/scenarios-v3.cjs` (`j < 20` -> `j <= 20`) produce destinazioni `m20`/`m21` inesistenti e sopravviveva; il test verifica con `strictEqual` che ogni `requires` sia in `spec.modules[*].name` (20 nomi), che ogni estremo degli archi dell'oracolo esista e che nessun arco contenga `m20`/`m21`.
- Il worker non ha eseguito il test direttamente: l'hook consente solo `delivery.cjs check`. Esito del test: vedi check (riferimento nel report del worker).
- Nessun codice di produzione, `.claude/` o altro file `.icm` modificato.

## Esito C1
Test aggiunto; il check della consegna lo ha eseguito con esito verde (exitCode 0). Il mutator su r.136 e stato eseguito dal coordinatore: vedi sotto.

## Esito mutator (coordinatore)
- `tools/ptc-bench/scenarios-v3.cjs`: 148 mutanti, 143 uccisi, 5 sopravvissuti (96.6%).
- r.119 (2) e r.231 (2): equivalenti, gia motivati.
- r.136 (1): il mutante `j <= 20` e ucciso (il test "B05 seed 1..300" fallisce su copia mutata, verificato dal coordinatore; genera m20 in 116 seed su 300). Il sopravvissuto e `rng() <= 0.5`, che non cambia la spec in nessuno dei 300 seed: equivalente in pratica.

## Checklist conclusiva (sezione 10)
| Voce | Stato | Evidenza |
|---|---|---|
| Nessun conteggio incompleto presentato come esatto | parziale | test di completezza fasi 01-02 (handoff 02_policy, 03_telemetria); non riverificato in questa fase oltre alla suite verde |
| Nessuna estensione dei permessi tramite ricette, cache, FSR o fallback | parziale | test di policy (fase 02) e cache con validazione per impronte (fase 10); nessuna prova nuova in fase 15 |
| Nessuna dipendenza da una validazione MCP separata nel percorso ordinario | parziale | `ptc_run` valida internamente (CLAUDE.md di Caronte); test di fase 08/09 |
| Output deterministico e compatibilita v1 sui risultati completi | verificata | matrice T01-T30 e 100 corpus differenziali (fase 12, seed 20260512); suite completa 1245 test, 0 fail |
| Installer, aggiornamento, disattivazione su copie temporanee | verificata | `tests/ptc-v3-install.test.cjs` (fase 14), CARONTE_PTC_MCP=off e reinstallazione; mutator install.cjs r.92: 6 sopravvissuti equivalenti |
| Test Windows e Linux documentati, inclusi i saltati | parziale | Windows eseguito; Linux non eseguito; 39 skip elencati sotto |
| Costo per successo con tutte le correzioni e i fallimenti | rinviata | benchmark non eseguiti, runner live assente (fase 13) |
| Ricette abilitate automaticamente solo per scenari misurati | rinviata | benchmark non eseguiti (fase 13) |
| Ripristino provato e istruzioni di supporto aggiornate | parziale | CARONTE_PTC_MCP=off e reinstallazione (`tests/ptc-v3-install.test.cjs`), rollback apprendimento (fase 11); nessuna prova di ripristino di revisione del kit |

Le voci "parziale" rimandano agli handoff di fase per i dettagli: non sono state riverificate riga per riga in questa fase (limite di turni); voci senza prova diretta restano non dichiarate verificate.

## Matrice ambienti ed esito regressione
Fonte: coordinatore, HEAD 8ece164, esecuzione seriale: 1245 test, 1206 pass, 0 fail, 39 skipped.
Skip per ambiente: 15 finti binari POSIX; symlink non permessi su Windows (EPERM); sandlock non utilizzabile su win32; permessi/mode POSIX; dotnet assente; pid 1; filesystem case-insensitive.

| Ambiente | Stato |
|---|---|
| Windows 11 | eseguito |
| Linux | suite non eseguita (WSL usato solo per il mutator) |
| Node 24 | non dichiarato eseguito: versione non verificata dal worker |
| Junction senza privilegi | copertura residua |

## Voci rinviate
- Benchmark Pilota (72) e Conferma (>=1200): richiedono abilitazione e budget dell'utente (fase 13).
- Runner live benchmark v3: la guardia esce con 2 senza `ctx.runRow` (fase 13).
- Promozione del router oltre l'osservazione (fase 08).
- Persistenza della cache (fase 10).
- 24 mutanti di structured-recipes non dimostrati equivalenti, `recipe-index` r.60, metriche FSR dev/test e latenza (fasi 06, 07).
- Mutator mai eseguito su tutto `ptc-local.cjs` ne sulle funzioni nuove di `ptc-bench.cjs`.
- `max_walk` senza prova end-to-end.
- Complessita 163 preesistente di `install()` in `install.cjs`.
- T16 saltato per symlink.
- `scenarios-v3.cjs` r.119 e r.231: equivalenti motivati. `install.cjs` r.92: 6 sopravvissuti equivalenti (fase 14).

## Incongruenza aperta (non corretta)
CARONTE_PTC_TELEMETRY=off: il contratto (`docs/Caronte_PTC_Locale_Contratto.md` r.270, sezione "Telemetria per tentativo") dice che non crea alcun file, ma r.257 e r.309 dicono che `runs.jsonl` e `calls.jsonl` restano un record per esecuzione; nessuna sezione afferma esplicitamente che con `off` questi due file siano comunque scritti. Se `runs.jsonl`/`calls.jsonl` vengono scritti con `off`, il contratto e ambiguo sul loro perimetro: voce aperta da chiarire, nessuna correzione fatta.

## Altro
- File di produzione toccati: nessuno (crapper non applicabile).
- File di controllo: nessuno.
- Per l'orchestratore: mutator su `tools/ptc-bench/scenarios-v3.cjs` con `tests/ptc-bench-v3.test.cjs`, atteso r.136 ucciso.
