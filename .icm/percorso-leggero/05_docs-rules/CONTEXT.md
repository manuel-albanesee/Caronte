# Fase 05 - docs-rules

Run: `.icm/percorso-leggero/run.json`. Base Git: `80d6f0e` più le fasi 01-04. Disegno: `input/disegno-consolidato.md`, sezioni 0, 5, 7, 8, 9, 10, 12 e 13.

## Obiettivo
Le regole e la documentazione descrivono:
- il percorso leggero predefinito, le soglie e l'interruttore `CARONTE_LIGHT`;
- il debito e il suo ciclo: nascita, `RIMEDIO` leggero e via ICM, trasferimento, `light-path.cjs close <id>` (senza `--tests`, usa tutti i test del piano), `light-path.cjs settle <id>` subito dopo il check della fase di rimedio;
- `quality-receipt.cjs check --plan <id>` (test ricavati dal piano; `--tests` solo come sottoinsieme, altrimenti «tests fuori piano») e `review --base light:<id>`;
- il messaggio del piano mancante;
- i nuovi bracci del banco;
- la frase del limite, scritta parola per parola.

Inoltre `previous-files.json` riceve gli hash a `80d6f0e` dei file distribuiti e modificati dalla catena, perché le installazioni esistenti si aggiornino.

## Scelte dell'utente in attesa
Le tre scelte della sezione 0 del disegno sono raccomandazioni in attesa dell'utente, nessuna è confermata:
1. ICM sempre nel repository Caronte (`.claude/settings.json` con `CARONTE_LIGHT=off`, file non distribuito);
2. soglie 4 file / 2 di codice in balanced, 2 / 1 in strict;
3. runner diversi da node ammessi, con «non applicabile» calcolato dal codice.

Se l'utente le conferma, si applicano i valori raccomandati scritti in questo contratto. L'implementazione di questa fase non parte prima della conferma e del via libera dell'utente. Se l'utente sceglie valori diversi, la fase torna ad architetto-icm prima di partire.

## Esenzione dai tool di qualità
Documentazione e configurazione senza logica: crapper, dryer e mutator non si applicano. Questa fase non ha `quality.json` né `review.json`. Il verify del manifest controlla in modo deterministico testi e hash e fallisce se mancano.

## Chi scrive cosa
- Worker (implementazione-sonnet, classe sviluppo, CAPABILITY: write) scrive nel clone candidato:
  - `CLAUDE.md`
  - `.claude/routing/CONSEGNA.md`
  - `.claude/skills/implementa/SKILL.md`
  - `.claude/skills/sviluppo-icm/SKILL.md`
  - `doc/14-Benchmark.md`
  - `previous-files.json`
- Coordinatore: legge il diff, applica `.claude/routing/CONSEGNA.md` (ultimo file di controllo dell'ordine), scrive `output/percorso-leggero-001/handoff.md`, lancia `icm.cjs check`.

## File esatti
Modificabili: i sei file sopra.

Sola lettura:
- `input/disegno-consolidato.md`
- `install.cjs`: `hashGroups` e `knownHashes` alle righe 67-68, `kitAsset` alla riga 23 (esclude `.claude/settings.json`), blocco di `CLAUDE.md` copiato dal `CLAUDE.md` del repository (riga 141)

## Criteri di accettazione
1. La frase del limite (disegno sezione 10) compare identica, su una sola riga, in `CLAUDE.md`, `.claude/routing/CONSEGNA.md` e `doc/14-Benchmark.md`.
2. `LAVORO_LEGGERO` compare in `CLAUDE.md`, `CONSEGNA.md` e nelle due SKILL.md, come metadato di INPUT, con la regola d'uso, le soglie lette da `policy.json` (nessun numero ripetuto come regola indipendente) e l'esclusione dei percorsi sensibili.
3. `RIMEDIO` compare in `CLAUDE.md` e nelle due SKILL.md, con le due vie: leggera e ICM.
4. `CLAUDE.md` nomina `CARONTE_LIGHT`. Il blocco di `CLAUDE.md` arriva anche ai progetti destinatari, quindi la regola sull'interruttore si formula così: «nel repository Caronte (sorgente del kit) `.claude/settings.json`, che non viene distribuito, imposta `CARONTE_LIGHT=off`». Nessuna regola impone ICM sempre ai progetti destinatari.
5. `CONSEGNA.md` descrive `light-path.cjs close <id>` senza `--tests`, `light-path.cjs settle <id>`, `quality-receipt.cjs check --plan` con «tests fuori piano» e `review --base light:<id>`.
6. `doc/14-Benchmark.md` descrive i nuovi bracci (A vanilla senza variabile, B kit con `CARONTE_LIGHT=off`, C e default kit con `CARONTE_LIGHT=on`) e cita il commit con cui ripetere la misura vecchia (il commit di `bench-kit-001` già indicato nel file).
7. Le regole esistenti su ICM, routing, RTK e FSR non si indeboliscono: la catena ICM resta sempre ammessa; `ICM_SKIP` resta vietato.
8. `previous-files.json`: per ciascuno degli 8 file della tabella in sezione 12 del disegno (`quality-receipt.cjs`, `ub-quality.cjs`, `policy.cjs`, `policy.json`, `validate-agent-brief.cjs`, `CONSEGNA.md`, `implementa/SKILL.md`, `sviluppo-icm/SKILL.md`) l'hash del file a `80d6f0e` si aggiunge a `sidebarHashes[<percorso>]` come elenco: in coda se la voce esiste, altrimenti creandola. Gli hash già presenti restano. `light-path.cjs` è nuovo e non ha hash. Questa è una scelta dell'architetto da confermare: un gruppo nuovo sarebbe ignorato da `knownHashes` senza modificare `install.cjs`, quindi richiede di tornare ad architetto-icm.
9. Nessun identificativo di modello nei testi nuovi. Italiano semplice.

## Casi negativi
Il verify fallisce, elencando i motivi, se:
- un file manca;
- la frase manca o è spezzata su più righe;
- manca un marcatore (`LAVORO_LEGGERO`, `RIMEDIO`, `CARONTE_LIGHT`, `settle`, `check --plan`, `light:`, «repository Caronte»);
- uno degli 8 hash non compare in `previous[g][percorso]` per un gruppo `g` letto da `hashGroups` in `install.cjs`;
- `install.cjs` non esclude più `'.claude/settings.json'`.

## Esclusioni
- il codice, cioè tutti i `.cjs`;
- `policy.json` e `settings.json` (fase 03), il banco (fase 04);
- `install.cjs`, da non modificare;
- gli altri run e i file di `docs/` o `doc/` diversi da `doc/14-Benchmark.md`.

## Handoff (stile Keep a Log)
`output/percorso-leggero-001/handoff.md`: Aggiunto, Modificato, Motivi; per ogni file le sezioni toccate; il motivo dell'esenzione dai tool di qualità; l'esito del verify.

## Nota sul vincolo dei file condivisi
`previous-files.json` sta solo in questa fase, perché nessun file può comparire in più fasi. Gli 8 hash si scrivono in un solo passaggio.

## Criterio di arresto
Fermati quando il verify del manifest passa.
