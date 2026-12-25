# 02_rimisura - registrare la rimisura di C su T6 e T8

Un solo compito: registrare la rimisura già eseguita del braccio C sui lavori T6 e T8 dopo le correzioni di `01_correzioni`. Non si misura nulla di nuovo e non si ricalcola alcun verdetto. Run `kit-difetti-001`, profilo `implementazione-haiku`, classe `meccanica`. I percorsi fuori dalla sezione Inputs sono relativi alla root del repository; i comandi partono dalla root.

## Inputs
- Dato (sola lettura): `input/rimisura.json`. È la copia byte per byte della misura prodotta dal banco, sha256 `82e5a1ead289f16da71d4916eee4bc7b335698b14c2cc5c2b5c58564636b9abc`.
- Riferimento (sola lettura): `../../bench-kit/07_misura/output/bench-kit-001/results.json`, la misura congelata bench-kit-001 (`sessions`, `frozen`, `costs`).
- Riferimento (sola lettura): `../../bench-kit/01_protocollo/output/bench-kit-001/protocol.json` (tetto `budget.capsUsd.total` = 80, pilota compreso; revisione 5 voci da 0 a 2, cioè su 10).
- Da modificare: `../../../doc/14-Benchmark.md`, ma solo in coda (vedi Process 3).

Non caricare: `tools/caronte-bench/`, altre cartelle di `.icm/bench-kit/`, la fase `01_correzioni`, le cartelle `.state-*`.

## Fatti già verificati (non ricalcolarli)
- `prima` contiene le stesse 4 righe di `results.json` `sessions` per C-T6-r1, C-T6-r2, C-T8-r1 e C-T8-r2 (identiche anche nel JSON). `frozen` è uguale a quello di `results.json`.
- Oracolo al primo tentativo: prima 2 su 4 (C-T6-r2 e C-T8-r2 a 0, diff vuoto), ora 4 su 4. Tutte le righe di `ora` hanno `status` `ok` e 0 ripartenze.
- Mutanti eliminati, ora: T6 1 e 1, T8 0,714 e 0.
- `out_of_scope`, ora: 4, 4, 4 e 1 file. Prima: 0.
- `diff_size`, ora: tra 1,73 e 11,67. Prima: fino a 1,58.
- Revisione (somma delle 5 voci, su 10). Prima: C-T6-r1 10, C-T8-r1 9, C-T8-r2 0, C-T6-r2 0, media 4,75. Ora: C-T6-r1 9, C-T6-r2 10, C-T8-r1 7, C-T8-r2 7, media 8,25.
- Sessione interrotta: `C-T8-r2~a2`, annullata per il limite di utilizzo, 0,735248 USD, contata in `costiUsd.interrotte`.
- `costiUsd`: sessioni 7,299274, interrotte 0,735248, revisioni 0,125796 (somma dei `costUsd` di `revisioniOra`), totale 8,160318 USD.
- File fuori perimetro (verificato): sono `docs/Caronte_Autopilota.md`, ora installato dal kit (1 per sessione), e i 3 file `.metrics/` lasciati dagli strumenti di qualità che C ora può eseguire (3 sessioni su 4). Gonfiano anche `diff_size`; il codice sta solo nei file del lavoro.
- Mutanti 0% di C-T8-r2 (verificato): è un limite della metrica. I suoi 9 test passano sul suo codice ma falliscono tutti sulla soluzione di riferimento, perché controllano testi d'errore esatti e una scelta sui tassi; il banco quindi non li può usare. In quella sessione `ub-quality.cjs --check` tramite `rtk proxy` è stato negato dai permessi.
- Spesa cumulata: pilota 6,805323 + misura 45,999687 (`results.json` `costs`: 42,066874 + 1,128834 + 2,803979) + rimisura 8,160318 = 60,965328, cioè 60,97 USD su 80.

## Process
1. Se un input manca, fermati e dillo.
2. Copia `input/rimisura.json` così com'è in `output/kit-difetti-001/rimisura.json`, con `cp` o con una copia binaria. Non va riformattato né modificato.
3. In `doc/14-Benchmark.md` aggiungi in fondo, dopo l'ultima riga della sezione `## Note di lettura (bench-kit-001)`, una riga vuota e poi la sezione `## Rimisura dopo le correzioni (kit-difetti-001)`. Non toccare nessun byte prima di questa sezione. Contenuto, in italiano semplice e senza nomi di modello:
   - una frase d'apertura: rimisura separata di C su T6 e T8 dopo le correzioni del kit (commit `919582a`), stesso protocollo (`9ac127f98b93`), e la frase esatta «non modifica il verdetto» riferita a bench-kit-001;
   - una tabella per sessione (C-T6-r1, C-T6-r2, C-T8-r1, C-T8-r2) con le colonne oracolo prima/ora, mutanti eliminati prima/ora, revisione prima/ora (su 10), costo ora (USD) e tempo ora (s), con i valori di `rimisura.json` e la virgola decimale;
   - lettura: le due sessioni che prima si fermavano senza codice ora riescono. I file fuori perimetro (`out_of_scope`) salgono da 0 a 1-4 per sessione: sono `docs/Caronte_Autopilota.md`, ora installato dal kit (1 per sessione), e i 3 file `.metrics/` lasciati dagli strumenti di qualità che C ora può eseguire (3 sessioni su 4). Gonfiano anche `diff_size`; il codice sta solo nei file del lavoro. Lo 0% di mutanti di C-T8-r2 è un limite della metrica: i suoi 9 test passano sul suo codice ma falliscono tutti sulla soluzione di riferimento (controllano testi d'errore esatti e una scelta sui tassi), quindi il banco non li può usare; in quella sessione `ub-quality.cjs --check` tramite `rtk proxy` è stato negato dai permessi;
   - limiti: 2 lavori, 2 prove ciascuno, braccio C soltanto; la sessione `C-T8-r2~a2` interrotta per il limite di utilizzo e ripetuta;
   - spesa: la riga `Spesa: 60,97 USD su 80 USD disponibili, pilota e rimisura compresi.`, seguita dal dettaglio della rimisura (`costiUsd`).
4. Scrivi `output/kit-difetti-001/handoff.md` con i file toccati, le azioni e i motivi, e l'esito del check (se eseguito dall'orchestratore, altrimenti «non eseguito»).

## Criteri di accettazione
- R1 `output/kit-difetti-001/rimisura.json` è identico byte per byte a `input/rimisura.json`.
- R2 `ora` contiene esattamente C-T6-r1, C-T6-r2, C-T8-r1 e C-T8-r2, tutte con status `ok`. `prima` coincide con le stesse righe di `results.json` (id, `costUsd`, `metrics`). `frozen` è uguale a quello di `results.json`.
- R3 `costiUsd.sessioni` è la somma di `ora`, `costiUsd.interrotte` la somma di `interrotte`, `costiUsd.revisioni` la somma dei `costUsd` di `revisioniOra`, `totale` la somma delle tre voci. `results.json` `costs` somma 45,999687. Pilota, misura e totale stanno entro 80. `revisioniOra` ha 4 voci.
- R4 `doc/14-Benchmark.md` contiene la sezione una sola volta, dopo `## Note di lettura (bench-kit-001)`, e contiene ancora `## Misura del kit (bench-kit-001)`. Il testo prima della sezione, senza spazi finali, ha sha256 `29fc1394021439ddac3fe842ec84f348fd4e2a0886bcdc8467041570e68a98d4`, uguale al file attuale. La sezione contiene «non modifica il verdetto» e la spesa cumulata calcolata dai dati (`60,97`).
- R5 `handoff.md` esiste e non è vuoto.

## Esclusioni
- Non modificare `results.json`, `protocol.json`, `.icm/bench-kit/` né `tools/caronte-bench/`, e non ricalcolare verdetti o intervalli.
- Nessuna sezione di `doc/14-Benchmark.md` diversa da quella nuova. Nessun altro file oltre agli output del manifest.
- Tool di qualità (crapper, dryer, mutator) non applicabili: la fase produce solo dati copiati e documentazione, senza logica.

## Outputs
- `output/kit-difetti-001/rimisura.json`
- `output/kit-difetti-001/handoff.md`
- `doc/14-Benchmark.md` (sola sezione nuova in coda)

## Check
Dopo la revisione del diff, l'orchestratore esegue dalla root `node .claude/routing/icm.cjs check .icm/kit-difetti/run.json 02_rimisura`. Il comando lancia la verifica del manifest (`node -e`, sola lettura), che controlla R1-R5 e fallisce finché un output manca o un criterio non è soddisfatto.
