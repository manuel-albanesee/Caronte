# Fase 05 - docs-rules

Run: `.icm/percorso-leggero/run.json`. Base Git: `80d6f0e` più le fasi 01-04. Disegno: `input/disegno-consolidato.md`, sezioni 0, 5, 7, 8, 9, 10, 12 e 13.

## Obiettivo
Le regole e la documentazione descrivono:
- il percorso leggero predefinito, le soglie e l'interruttore `CARONTE_LIGHT`;
- il debito e il suo ciclo (disegno sezioni 7 e 8, criteri 28-44): nascita anche senza review quando un file di codice differisce dalla baseline della radice; `RIMEDIO` leggero e via ICM, con il piano del rimedio leggero che include l'unione dei file di codice della catena e i test del membro aperto; trasferimento; `light-path.cjs close <id>` (senza `--tests`, usa tutti i test del piano); decadenza con void quando nessun file differisce più, con `reason: 'deleted'` solo se tutti i file di codice sono eliminati; `light-path.cjs settle <id>` subito dopo il check della fase di rimedio;
- `quality-receipt.cjs check --plan <id>` (test ricavati dal piano; `--tests` solo come sottoinsieme, altrimenti «tests fuori piano»), le due forme di `light:<id>`: `review <dir-fase> --base light:<id>` per la fase di un rimedio via ICM e `review --plan <Y> --base light:<radice>` per un rimedio leggero; in modalità piano si misurano solo i file che differiscono dalla base e, se nessuno differisce, `review` risponde «niente da misurare»;
- il messaggio del piano mancante;
- il criterio c2 (qualità eseguibile): crapper e mutator sono sempre obbligatori sul codice consegnato; un piano con codice e un test non node, con codice fuori da `qualityExt` o con tool mancanti in `UB_TOOLS_DIR` è negato nel percorso leggero e passa a una catena ICM;
- i nuovi bracci del banco;
- la frase del limite, scritta parola per parola.

Inoltre `previous-files.json` riceve gli hash a `80d6f0e` dei file distribuiti e modificati dalla catena, perché le installazioni esistenti si aggiornino.

## Scelte confermate dall'utente
Le scelte della sezione 0 del disegno sono confermate dall'utente e l'implementazione ha il via libera:
1. ICM sempre nel repository Caronte (`.claude/settings.json` con `CARONTE_LIGHT=off`, file non distribuito);
2. soglie 4 file / 2 di codice in balanced, 2 / 1 in strict;
3. runner diversi da node: respinta. Crapper e mutator si eseguono sempre sul codice consegnato; un piano con codice che non può produrre la ricevuta di qualità è negato nel percorso leggero (criterio c2 della sezione 4 del disegno). Non esiste uno stato «non applicabile».

Valori diversi da questi riportano la fase ad architetto-icm prima di partire.

## Esenzione dai tool di qualità
Documentazione e configurazione senza logica: crapper, dryer e mutator non si eseguono su questa fase, per l'esenzione prevista da `CLAUDE.md`. Questa fase non ha `quality.json` né `review.json`. Il verify del manifest controlla in modo deterministico testi e hash e fallisce se mancano.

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
5. `CONSEGNA.md` descrive `light-path.cjs close <id>` senza `--tests`, `light-path.cjs settle <id>`, `quality-receipt.cjs check --plan` con «tests fuori piano», le due forme `review <dir-fase> --base light:<id>` e `review --plan <Y> --base light:<radice>`, il messaggio «niente da misurare» e il rifiuto «QUALITÀ: rigenera con review --plan <Y> --base light:<radice> e poi check --plan <Y>.» di `close` per un rimedio.
6. `doc/14-Benchmark.md` descrive i nuovi bracci (A vanilla senza variabile, B kit con `CARONTE_LIGHT=off`, C e default kit con `CARONTE_LIGHT=on`) e cita il commit con cui ripetere la misura vecchia (il commit di `bench-kit-001` già indicato nel file).
7. Le regole esistenti su ICM, routing, RTK e FSR non si indeboliscono: la catena ICM resta sempre ammessa; `ICM_SKIP` resta vietato.
8. `previous-files.json`: per ciascuno degli 8 file della tabella in sezione 12 del disegno (`quality-receipt.cjs`, `ub-quality.cjs`, `policy.cjs`, `policy.json`, `validate-agent-brief.cjs`, `CONSEGNA.md`, `implementa/SKILL.md`, `sviluppo-icm/SKILL.md`) l'hash del file a `80d6f0e` si aggiunge a `sidebarHashes[<percorso>]` come elenco: in coda se la voce esiste, altrimenti creandola. Gli hash già presenti restano. `light-path.cjs` è nuovo e non ha hash. Questa è una scelta dell'architetto da confermare: un gruppo nuovo sarebbe ignorato da `knownHashes` senza modificare `install.cjs`, quindi richiede di tornare ad architetto-icm.
9. Nessun identificativo di modello nei testi nuovi. Italiano semplice.
10. `CLAUDE.md` e `CONSEGNA.md` descrivono il criterio c2 citando il messaggio della sezione 5 del disegno, che contiene «crapper e mutator non si possono eseguire». Nessuno dei cinque file di documentazione introduce uno stato o un esito «non applicabile» per crapper e mutator: il verify fallisce se in uno di essi compare la sequenza `non applicabil` (senza distinzione di maiuscole). Per dire che non ci sono eccezioni si scrive «sempre obbligatori sul codice».

## Casi negativi
Il verify fallisce, elencando i motivi, se:
- un file manca;
- la frase manca o è spezzata su più righe;
- manca un marcatore (`LAVORO_LEGGERO`, `RIMEDIO`, `CARONTE_LIGHT`, `settle`, `check --plan`, `light:`, «repository Caronte», «crapper e mutator non si possono eseguire» in `CLAUDE.md` e `CONSEGNA.md`);
- in uno dei cinque file di documentazione compare `non applicabil`;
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
