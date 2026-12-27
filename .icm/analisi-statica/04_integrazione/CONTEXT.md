# 04_integrazione — passo lint di solo avviso, elenco in Git, testi e misure

Run `analisi-statica-001`, base in `../input/base.txt`. Precondizione: la fase 03 è valida. Decisione: `../input/decisione.md`, punti 1, 4, 9 e 10 (fase 4), caso A17, prova A18 reale, correzioni E2, E3, E4 ed E6. Percorsi relativi a questa cartella; i comandi si lanciano dalla root.

## Obiettivo
Aggiungere a `ub-quality` il passo lint di solo avviso, dopo types e prima di coverage, crapper, dryer e mutator, senza cambiare né l'esito né la ricevuta. L'elenco di Caronte va generato e messo in Git. Vanno aggiornati i testi e gli hash precedenti, e vanno raccolte le misure che servono a decidere il blocco nella PR B.

## Input
- `../input/base.txt`, `../input/decisione.md`, `../03_scansione/output/analisi-statica-001/handoff.md`
- dalla root, in sola lettura: `tools/static-analysis/lint.cjs`, `tools/static-analysis/lint-tools.cjs`, `tools/static-analysis/eslint-rules.cjs`, `install.cjs` (riga 68 per i gruppi, riga 116 per il confronto degli hash), `tests/kit-extra-assets.test.cjs` (A13 sui require statici, D1), `.claude/routing/quality-receipt.cjs`; `tests/ub-quality.test.cjs` si legge e si modifica (vedi «Chi scrive cosa»)

## Chi scrive cosa
- Il worker scrive il codice, il test, i testi, l'elenco, `output/misure.md` e l'handoff `output/analisi-statica-001/handoff.md`, con la riga Dryer.
- `previous-files.json` è ammesso al coordinatore. Se lo scrive lui, il worker lo indica nell'handoff.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta (`--tests tests/ub-quality-lint.test.cjs`), lancia crapper e mutator ed esegue `check`.

## File esatti (dalla root)
- `tools/ub-quality/ub-quality.cjs`:
  - Esporta `lintStep(ctx)`. Il passo trova `tools/static-analysis/lint.cjs` per percorso, senza `require` statici di `tools/static-analysis` (A13: ub-quality è un extraAsset).
  - Se lo strumento manca stampa `lint non eseguito: <messaggio>`. Altrimenti stampa i nuovi problemi come avviso e scrive il log in `ctx.logDir`, come gli altri passi (`saveLog`).
- `tests/ub-quality-lint.test.cjs` (nuovo, veloce, separato da `tests/ub-quality.test.cjs`, che dura circa 25 s). Copre A17 con `spawn` finto:
  - ordine dei passi;
  - esito e ricevuta invariati con problemi presenti;
  - strumento mancante.
- `tests/ub-quality.test.cjs`: il passo lint gira prima della copertura (A17), quindi il primo processo node lanciato da `--receipt` ora è `lint.cjs`. Tre test leggono `calls[0]` pensando alla copertura e un caso conta un solo processo: si adattano solo nell'aiuto `receiptRun`, che risponde al lint senza registrarlo. Nessuna asserzione cambia, nessun test si toglie.
- `.caronte/lint/eslint-baseline.json`: generato con `node tools/static-analysis/lint.cjs scan` e messo in Git.
- `.gitignore`: oggi `/.caronte/` è ignorato. Va riammesso solo `/.caronte/lint/eslint-baseline.json` (per esempio con `/.caronte/*`, `!/.caronte/lint/`, `/.caronte/lint/*`, `!/.caronte/lint/eslint-baseline.json`), mentre il resto di `.caronte/` resta ignorato.
- Testi: `CHANGELOG.md` e `GUIDA.md` devono contenere `node tools/static-analysis/lint-tools.cjs install`. Vanno aggiornati anche `.claude/skills/ub-mode/SKILL.md` (passo lint) e `docs/decisioni/analisi-statica-eslint-ruff-spotbugs.md` (stato della PR A).
- `previous-files.json`: nel gruppo `sidebarHashes` esistente si aggiunge lo sha256 della versione base di `tools/ub-quality/ub-quality.cjs` e di `.claude/skills/ub-mode/SKILL.md`, così `install.cjs` resta invariato.
- `output/misure.md`, con una riga valorizzata per ciascuna etichetta:
  - `Scansione completa:` (durata e numero di voci)
  - `Dieci file con la base:` (durata del check)
  - `Falsi positivi:` (regola, conteggio, motivo)
  - `Nuovi per consegna:` (E3, ultime 10 PR di codice)
  - `Righe inserite in cima:` (id invariati)
  - `Non eseguito spurio:`
  - `A18:` (esito della prova reale)

## Casi
- A17: il passo lint precede coverage, ed esito e ricevuta restano invariati.
- A18: prova reale in locale con lo strumento installato (E6). Il verify la esegue se `lint-tools.cjs check` esce con 0.
- E2: i problemi già presenti nei file toccati si correggono in questa fase, con modifiche separate e senza bloccare. L'handoff elenca correzioni ed eccezioni.
- Nessuna voce dell'elenco nei file nuovi della PR A (`tools/static-analysis/*.cjs`, i cinque test nuovi). I problemi vanno corretti.

## Limiti
- `install.cjs`, `tests/kit-extra-assets.test.cjs`, `formal-tools.cjs`, il `package.json` della root, CI e routing restano invariati. A13 e D1 devono restare verdi.
- In `tests/ub-quality.test.cjs` cambia solo l'aiuto `receiptRun`: il verify fallisce se, rispetto alla base, il file ha meno righe con `assert.` o meno occorrenze di `test(`.
- Se il kit deve distribuire `tools/static-analysis`, restituisci BLOCCATO: serve una decisione.
- Le misure richiedono lo strumento reale. Senza rete, restituisci BLOCCATO con l'errore di `lint-tools.cjs install`.
- In `tests/ub-quality-lint.test.cjs` non sono ammessi `skip`, `todo` né `only`.

## Criteri di accettazione
- `node --test` è verde su `tests/ub-quality-lint.test.cjs tests/ub-quality.test.cjs tests/kit-extra-assets.test.cjs` e sui quattro test delle fasi 01-03; `tests/ub-quality.test.cjs` risulta modificato rispetto alla base senza meno righe con `assert.` né meno `test(`.
- Il verify della fase passa, senza eseguire ESLint, su:
  - elenco valido e ordinato, con `rulesSha256` uguale a `rulesSha256()`;
  - elenco tracciabile in Git;
  - hash precedenti;
  - testi;
  - `misure.md`;
  - A18 condizionale.
- L'handoff contiene la riga Dryer e l'elenco E2. La ricevuta è valida con `tests/ub-quality-lint.test.cjs`.

## Criterio di arresto
Fermati quando il verify passa, oppure con BLOCCATO per distribuzione o rete.
