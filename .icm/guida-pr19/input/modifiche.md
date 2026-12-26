# Modifiche definitive per GUIDA.md e CHANGELOG.md (run guida-pr19-001)

Testi decisi da decisione-opus. Le lacune L1-L6 sono già risolte in questo file. Applica ogni voce così com'è, senza riformulare.

Formato: **Prima** è il testo attuale da trovare in GUIDA.md (corrispondenza esatta); **Dopo** è il testo che lo sostituisce. I numeri di riga si riferiscono alla base 8a6ec4d e servono solo a orientarsi; cerca sempre il testo esatto.

## GUIDA.md

### G0 (L2). Riga 3, data

Prima:

```text
Aggiornato il 18 novembre 2026.
```

Dopo:

```text
Aggiornato il 26 dicembre 2026.
```

Il resto della riga 3 resta invariato.

### M1. Riga 349, ultima frase del paragrafo

Prima:

```text
I task minimi possono restare nel thread principale senza comandi dedicati.
```

Dopo:

```text
Anche i task minimi passano da una delega: il coordinatore non modifica file del progetto (in `.claude/routing/policy.json` `maxEditLines` e `maxEditFiles` valgono 0 sia in `balanced` sia in `strict`).
```

### M2. Blocco del Contratto di delega (righe 353-364)

Dentro il blocco ```` ```text ```` del Contratto di delega, subito dopo la riga `INPUT_FILES: ["src/cart.js", "tests/cart.test.cjs"]`, inserisci queste quattro righe (nel blocco, senza rientro):

```text
ICM_RUN: .icm/carrello/run.json
ICM_STAGE: 02_codice
ECC_QUERY: fix cart total discount
ECC_TOOLS: ["ecc-tdd-guide"]
```

Subito dopo la chiusura del blocco (riga vuota prima e dopo) aggiungi questo capoverso:

```text
Per un lavoro piccolo, entro le soglie del percorso leggero, sostituisci le righe ICM_RUN e ICM_STAGE con `LAVORO_LEGGERO: <motivo di almeno 20 caratteri>` (vedi «Percorso leggero»). Se l'indice FastSkillRetrieval non trova nulla scrivi `ECC_TOOLS: []`. Se trova strumenti pertinenti e non ne includi nessuno in ECC_TOOLS, motiva l'esclusione con `FSR_SKIP: <motivo di almeno 20 caratteri>`. Senza indice la delega è respinta: costruiscilo con `/fsr-init-index` e ripetila.
```

### M3. Riga 366, ultima frase del paragrafo

Prima:

```text
I metadati INPUT_FILES, ICM_RUN e ICM_STAGE devono stare fuori dai blocchi di codice, su righe proprie dentro INPUT; per i nomi riservati citati come esempio usa un blocco di codice.
```

Dopo:

```text
I metadati INPUT_FILES, ICM_RUN, ICM_STAGE, LAVORO_LEGGERO, RIMEDIO, ECC_QUERY, ECC_TOOLS e FSR_SKIP devono stare fuori dai blocchi di codice, su righe proprie dentro INPUT; per i nomi riservati citati come esempio usa un blocco di codice.
```

### M4. Riga 374, tratto tra parentesi

Prima:

```text
(`balanced` di default, `strict` vieta anche le modifiche dirette del coordinatore), il valore `off` è ignorato e senza il file ogni delega viene respinta.
```

Dopo:

```text
(`balanced` di default, `strict` con meno letture per turno e soglie più basse per il percorso leggero; in entrambe il coordinatore non modifica file del progetto), il valore `off` è ignorato e senza il file ogni delega viene respinta.
```

### M5. Riga 379, riga «ICM» della prima tabella

Prima:

```text
| ICM | Ogni delega di scrittura dichiara `ICM_RUN` e `ICM_STAGE`; `ICM_SKIP` non è ammesso |
```

Dopo:

```text
| ICM | Ogni delega di scrittura dichiara `ICM_RUN` e `ICM_STAGE` oppure, entro le soglie del percorso leggero, `LAVORO_LEGGERO`; non insieme. `ICM_SKIP` non è ammesso |
```

### L1. Riga 389, riga «Fasi ICM» della seconda tabella

Prima:

```text
| Fasi ICM | validatore | `profile` e `class` della fase vincolano la delega, il piano resta negli `outputs` della fase, ogni scrittura richiede `ICM_RUN` e `ICM_STAGE` |
```

Dopo:

```text
| Fasi ICM | validatore | `profile` e `class` della fase vincolano la delega, il piano resta negli `outputs` della fase, ogni scrittura richiede `ICM_RUN` e `ICM_STAGE` oppure, entro le soglie del percorso leggero, `LAVORO_LEGGERO` |
```

### M6. Riga 394, prima frase

Prima:

```text
I worker di sviluppo sono per default subagent Sonnet 5.5 con effort medium (implementazione-sonnet o ecc-tdd-guide) e lavorano sempre dentro una fase della catena ICM.
```

Dopo:

```text
I worker di sviluppo sono per default subagent Sonnet 5.5 con effort medium (implementazione-sonnet o ecc-tdd-guide) e lavorano dentro una fase della catena ICM, salvo un lavoro leggero entro le soglie del percorso leggero.
```

Il resto del paragrafo resta invariato.

### M7 (con L3 e L6). Nuova sezione prima di «## Copertura reale»

Inserisci dopo il paragrafo che inizia con «Lo stato delle soglie è in `<gitdir>/caronte-routing/`» (riga 396) e prima di `## Copertura reale`, con una riga vuota prima e dopo, esattamente questo testo:

````markdown
## Percorso leggero

Nei progetti installati è attivo per default. Si spegne con `CARONTE_LIGHT=off` o con `lightPath.enabled=false`; nel repository sorgente di Caronte lo spegne `.claude/settings.json`, che non viene distribuito. La catena ICM resta sempre ammessa.

Per un lavoro piccolo, al posto di ICM_RUN e ICM_STAGE scrivi in INPUT `LAVORO_LEGGERO: <motivo>`. Il motivo deve avere almeno 20 caratteri. Serve anche un piano `delivery.cjs plan` con REVIEW_ID, almeno un test mirato e i criteri di accettazione. Le soglie (numero di file e di file di codice per `balanced` e `strict`) e i percorsi sensibili sono in `.claude/routing/policy.json`, chiave `lightPath`. Oltre le soglie, su un percorso sensibile o con un OBIETTIVO ampio, il gate chiede una catena ICM.

Un piano che contiene codice richiede crapper, dryer e mutator in `UB_TOOLS_DIR` (default `~/.caronte/ub-tools`), test node e codice `.js`, `.cjs` o `.mjs`; altrimenti è negato. Un piano di sola documentazione passa anche senza questi tool.

Debito di qualità: un lavoro leggero che lascia un file di codice diverso dalla baseline apre un debito. Finché resta aperto, la delega di scrittura successiva è negata. Lo stato si vede con `node .claude/routing/light-path.cjs status`. Per chiuderlo:

1. `node .claude/routing/quality-receipt.cjs review --plan <id>`;
2. `node tools/ub-quality/ub-quality.cjs --run --receipt <git-dir>/claude-routing-work/<id>/quality --test-command "node --test <test>" <file>`, dove `<git-dir>` è l'output di `git rev-parse --absolute-git-dir`: il comando scrive `quality.json`, che il check legge;
3. `node .claude/routing/quality-receipt.cjs check --plan <id>`;
4. `node .claude/routing/light-path.cjs close <id>`.

In alternativa apri un rimedio con `RIMEDIO: <id>` in INPUT. Dopo il check di una fase ICM di rimedio lancia `node .claude/routing/light-path.cjs settle <id>`. La procedura completa è in [.claude/routing/CONSEGNA.md](.claude/routing/CONSEGNA.md).
````

Le quattro righe di fence (```` ````markdown ```` e ```` ```` ````) non vanno copiate: copia solo il contenuto.

### M8 (con L4). Nuova sezione prima di «## PTC locale»

Inserisci dopo il paragrafo che inizia con «Per controllare i link nascosti usa esplicitamente» (riga 429) e prima di `## PTC locale`, con una riga vuota prima e dopo, esattamente questo testo:

````markdown
## Autopilota ICM

L'autopilota fa avanzare da solo le fasi di un run ICM già approvato.

1. Il coordinatore esegue `node .claude/routing/autopilot.cjs fingerprint <manifest>` e mostra in chat l'impronta e la riga di approvazione.
2. Per avviarlo incolli `autopilota approva <manifest> <impronta8>` come unico contenuto del prompt. Solo tu puoi approvare: il coordinatore non lo fa al tuo posto.
3. `autopilota stato` mostra lo stato e `autopilota stop` lo ferma.

Un prompt qualsiasi che scrivi mentre l'autopilota è attivo o in attesa (stato `on` o `waiting`) lo mette in pausa.

Si ferma da solo quando:

- serve una tua scelta;
- un controllo fallisce per la seconda volta;
- non ci sono progressi;
- il manifest cambia;
- raggiunge un limite: 24 ore, oppure 3.000.000 di token del solo coordinatore.

Nessuna fase di codice si chiude senza una ricevuta di qualità valida. È stato provato con eventi simulati, non ancora in una sessione Claude reale. La guida completa è [docs/Caronte_Autopilota.md](docs/Caronte_Autopilota.md).
````

Anche qui non copiare le righe di fence.

### M9. Riga 433, paragrafo della PTC locale

Prima (tratto esatto dentro il paragrafo):

```text
Serve quando un singolo Read o Grep non basta e serve un'aggregazione locale ripetibile, e il modello non ha bisogno dei valori intermedi; per un lookup singolo si usano gli strumenti nativi. Nessuna soglia numerica: il benchmark A/B non ha mostrato risparmio di token. 
```

Il paragrafo va diviso in tre parti:

1. La prima frase resta come capoverso a sé: «Il runner `tools/ptc-local/ptc-local.cjs` esegue un piano JSON di sole letture e aggregazioni sul repository e restituisce solo il risultato finale.»
2. Il tratto **Prima** viene sostituito da questo testo (capoverso, elenco puntato, capoverso):

````markdown
Usalo solo da un agent di sola lettura senza Bash, e solo per tre operazioni:

- `icm_summary`: stato di un run ICM;
- `file_stats`: byte e righe di più file;
- `multi_grep`: conteggio di più stringhe o regex su più file.

Solo in quel caso la misura mostra un risparmio, dovuto in gran parte alle risposte corrette in più. Con Bash libero non c'è risparmio misurato. Per un lookup singolo e per leggere e capire il codice si usano gli strumenti nativi (Read, Grep, Glob). Nessuna soglia numerica. I dettagli sono in `docs/Caronte_PTC_Benchmark.md`.
````

3. Il resto del paragrafo originale, da «`ptc_run` valida il piano internamente» fino a «che descrive quando e come usarlo.», resta invariato come capoverso a sé dopo il testo del punto 2 (contiene ancora «opt-out con `CARONTE_PTC_MCP=off`» e deve restare).

### M10. Riga 441, misura v2

Prima:

```text
nella misura v2 la riduzione mediana è 63,8% sui byte e 82,9% sui token fatturati, e lo stato di più run costa 1 lettura invece di 24.
```

Dopo:

```text
nella misura v2 (3 compiti, una sola esecuzione, senza il costo di scrittura del piano) la riduzione mediana è 63,8% sui byte e 82,9% sui token fatturati, e lo stato di più run costa 1 lettura invece di 24. Il benchmark successivo in sessioni reali non ha trovato un punto di pareggio e non giustifica la PTC di default: da qui la regola limitata alle tre operazioni.
```

Il resto della riga 441 resta invariato (in particolare «1 lettura di budget per invocazione», `values`, `concat`, `token-usage.cjs`, che i test richiedono).

### Cosa non cambia in GUIDA.md

- La riga 1 («# Caronte — guida del kit 2.4.0») resta invariata: la versione non cambia.
- Nessuna altra sezione va modificata.
- Non scrivere mai soglie di letture per la PTC (vietate dal test `tests/ptc-run-policy.test.cjs`, per esempio «almeno 5 letture»).

## CHANGELOG.md

Le sezioni esistenti «## Correzioni del kit» e «## PTC v3» restano identiche byte per byte. In coda al file, dopo l'ultima riga di «## PTC v3» e una riga vuota, aggiungi esattamente questo testo (senza intestazioni di versione):

````markdown
## Percorso leggero e debito di qualità

- Per un lavoro piccolo ora basta `LAVORO_LEGGERO: <motivo>` in INPUT, insieme a un piano con REVIEW_ID, test mirati e criteri, al posto di una fase ICM. Le soglie e i percorsi sensibili sono in `.claude/routing/policy.json` (`lightPath`).
- È predefinito nei progetti installati e spento nel repository del kit (`CARONTE_LIGHT=off`).
- Un file di codice modificato apre un debito di qualità che blocca la scrittura successiva. Si chiude con `light-path.cjs close <id>` oppure con `RIMEDIO: <id>`; per un rimedio ICM si usa `settle <id>`. Vedi `.claude/routing/CONSEGNA.md`.

## Autopilota ICM

- Avanza da solo un run approvato dall'utente con `autopilota approva <manifest> <impronta8>`. Comandi `autopilota stato` e `autopilota stop`.
- Si ferma se serve una scelta, al secondo controllo fallito, se non ci sono progressi, se il manifest cambia o ai limiti (24 ore, 3.000.000 di token del coordinatore).
- Provato con eventi simulati. Guida: `docs/Caronte_Autopilota.md`.

## Ricevuta di qualità

- `quality-receipt.cjs` passa alla versione 2, con il dryer obbligatorio. Le ricevute v1 restano accettate.

## ub-quality

- Il mutator prova le funzioni che contengono le righe cambiate secondo `review.json`; se il diff manca o non individua le funzioni, prova tutto il file.
- Esclude i test che sicuramente non usano il file: la selezione è per file, non per riga.
- Se codice e test sono identici, o se si sono solo aggiunti test in fondo, riprova solo i mutanti sopravvissuti. `--full` disattiva riuso e limite alle funzioni modificate.
- Processi paralleli: i processori meno uno, regolabili con `--workers`.
- Nuove opzioni: `--workers` (oppure `UB_MUTATOR_WORKERS`), `--full`, `--all-tests`, `--compare`.
- Il kit distribuisce anche `tools/ub-quality/bail-runner.cjs`.

## Installazione

- `repository-setup.cjs`: `findExclude` ora funziona anche quando la root è raggiunta da un link o da un percorso breve di Windows.

## PTC dopo la v3

- `ptc_run` si usa solo da agent di sola lettura senza Bash e solo per `icm_summary`, `file_stats` e `multi_grep`. Il server `ptc` resta registrato di default (opt-out `CARONTE_PTC_MCP=off`).
- La descrizione di `ptc_run` contiene 14 ricette. I glob accettano le graffe. `file_headers` è uscito dal preambolo.

## Benchmark del kit

- Nuovo banco `tools/caronte-bench`, con gli esiti in `doc/14-Benchmark.md`.
````

Non copiare le righe di fence. Il file termina con un a capo finale.
