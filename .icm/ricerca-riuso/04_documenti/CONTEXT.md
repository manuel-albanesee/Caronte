# 04_documenti - documentazione e hash precedenti (F4)

Run `ricerca-riuso-001`. Base: c785fa4, o il commit che registra la catena. Precondizione: 03_misura valida. Disegno in `.icm/ricerca-riuso/input/decisione.md`: leggi i punti 1 e 8 (testi esatti) e il punto 9 (F4). Budget: 12 turni.

## Obiettivo

Documentare la ricerca dei componenti da riusare:
- nella riga Input di P1 di `.claude/skills/procedure/references/feature.md`;
- in `CHANGELOG.md`;
- registrare in `previous-files.json` l'hash precedente di feature.md, così che l'installer riconosca la copia non modificata.

## Scelte confermate

- feature.md: cambia solo la riga `- Input: richiesta, fatti della conversazione e codice esistente letto in modo mirato.` di P1, sostituita dal primo blocco `text` del punto 8, copiato alla lettera. Le altre righe Input (P2-P4) e il resto del file restano identici alla base.
- CHANGELOG.md: il secondo blocco `text` del punto 8, alla lettera e riga vuota finale compresa, va inserito subito dopo `# Changelog` e la riga vuota, prima di `## Procedure fisse`.
- previous-files.json: aggiungi lo sha256 di feature.md alla base c785fa4 (`682049a647a3fc2a2df265cb1a71d5330580a0d71c5bd92d317b1fa9bdf80b9d`) in `sidebarHashes[".claude/skills/procedure/references/feature.md"]`, come array, nel formato delle voci esistenti. Le altre voci non si toccano.
- La fase è esente da crapper, mutator e Dryer, perché contiene solo documentazione e dati di configurazione senza logica: niente quality.json, review.json o ricevuta di qualità.

## Chi scrive cosa

- Il worker (implementazione-sonnet) modifica solo `.claude/skills/procedure/references/feature.md`, `CHANGELOG.md` e `previous-files.json`. Restituisce il testo dell'handoff, `.icm/ricerca-riuso/04_documenti/output/ricerca-riuso-001/handoff.md`, con il log Keep a Log e l'esito dei test.
- Vietati, punto 1 «Non toccati»: delivery.cjs, light-path.cjs, quality-receipt.cjs, validate-agent-brief.cjs, install.cjs, ptc-local.cjs, js-deps.cjs, CLAUDE.md, refactoring.md e bug-fix.md. Anche il codice e i test delle fasi 01-03 restano invariati.

## File esatti

- Modificati: `.claude/skills/procedure/references/feature.md`, `CHANGELOG.md` e `previous-files.json`.
- Test mirati: `node --test tests/procedure-skill.test.cjs tests/kit-extra-assets.test.cjs tests/ptc-v3-install.test.cjs`.

## Criteri di accettazione

1. Il verify estrae i due blocchi dal punto 8 e controlla che:
   - feature.md, con i fine riga normalizzati, sia uguale a `git show c785fa4:` del file con la sola riga Input di P1 sostituita;
   - CHANGELOG contenga il blocco una sola volta, prima di `## Procedure fisse`;
   - lo sha256 della base di feature.md compaia in un gruppo di previous-files.json.
2. Passano i tre test mirati.

## Casi limite

- Se un test usa percorsi temporanei e li confronta con percorsi reali, usa `fs.realpathSync.native`: su Windows la cartella temporanea può avere un nome corto.
- Se un test mirato fallisce per un vincolo sul testo di feature.md, ad esempio un elenco di parole vietate, restituisci BLOCCATO con l'asserzione: il testo del punto 8 non si cambia.

## Criterio di arresto

Ti fermi quando il verify della fase passa con i tre test verdi.
