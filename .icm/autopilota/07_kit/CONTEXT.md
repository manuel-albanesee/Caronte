# Fase 07_kit: aggiornamento senza falsi conflitti, solo con dati

Comandi dalla root. Percorsi in backtick relativi alla root.
- Piano: [../01_piano/output/autopilota-001/piano.json](../01_piano/output/autopilota-001/piano.json), voce `stages["07_kit"]`. Per questa fase C1, C2 e C5 del piano sono sostituiti dalla decisione qui sotto (decisione-opus); `piano.json` non si modifica, è un output di 01.

## Decisione
La prima stesura cambiava una riga di `install()`: la ricevuta di qualità l'ha rifiutata (CRAP 258.3, 58 mutanti sopravvissuti preesistenti) e C5 vieta di abbassare la soglia. Quindi `install.cjs` resta identico a 9b69fd9. Le impronte a 9b69fd9 dei file kit cambiati dalla catena vanno come array in `previous.sidebarHashes`, che `planAsset` già legge per qualunque percorso. Nessuna chiave `autopilotHashes`. Provato in un clone: i 4 file si aggiornano e un file personalizzato dà ancora il conflitto.

## Obiettivo
Chi aggiorna Caronte riceve i file modificati dalla catena senza conflitti spuri, senza toccare `install.cjs`, e i test mirati sono verdi.

## Input
- `piano.json` (sopra)
- `install.cjs` (sola lettura: deve restare uguale a 9b69fd9)
- `previous-files.json`, `tests/ptc-v3-install.test.cjs` (anche output)
- `tests/routing.test.cjs` (sola lettura)

## Output (uniche scritture ammesse)
Worker `implementazione-sonnet`, TDD:
- `install.cjs`: ripristinare la versione di 9b69fd9 (`git checkout 9b69fd9 -- install.cjs`), nessun'altra modifica.
- `previous-files.json`: togliere `autopilotHashes`; in `sidebarHashes` aggiungere a ciascuno dei 4 file l'sha256 del contenuto a 9b69fd9 (CRLF normalizzato come negli altri test), dentro un array; se il file ha già un array, si accoda:
  `.claude/hooks/coordinator-stop.cjs`, `.claude/routing/policy.cjs`, `.claude/skills/sviluppo-icm/SKILL.md`, `.claude/skills/ub-mode/SKILL.md`.
- `tests/ptc-v3-install.test.cjs`: confronto fissato a `c6d3983..9b69fd9`.
- `tests/autopilot-install.test.cjs`: per i 4 file verifica che `sidebarHashes` contenga l'impronta a 9b69fd9; prova che un file con l'impronta rilasciata si aggiorna senza conflitto e che un file personalizzato dà conflitto. Saltato se il commit manca.

Orchestratore: `.icm/autopilota/07_kit/output/autopilota-001/handoff.md`.

Non toccare file di 01-06: ne farebbe decadere le ricevute.

## Test mirati
`node --test tests/autopilot-install.test.cjs tests/ptc-v3-install.test.cjs tests/routing.test.cjs`

## Esenzione dalla ricevuta di qualità
La fase cambia solo dati (`previous-files.json`) e test, senza logica di prodotto. Misurato: in questo caso ub-quality non lancia crapper né mutator e `quality-receipt check` rifiuta («crapper: exit mancante»). Vale l'esenzione di CLAUDE.md per i dati senza logica: niente `quality.json` né `review.json`, e `quality-receipt.cjs` non si tocca. L'orchestratore legge comunque il diff dei file della fase prima del check.

Senza ricevuta, il controllo statico di `autopilot.cjs` non accetterebbe questa fase: il run si chiude a mano, con `node .claude/routing/icm.cjs check .icm/autopilota/run.json 07_kit`.

## Handoff (orchestratore)
Registra azioni e motivi, esito dei test mirati e della suite completa (primo punto in cui deve tornare verde) e il debito di `install()`: CRAP 258.3, CC 151, copertura 83%, 58 mutanti sopravvissuti. Proposta: un run dedicato che estragga `planAsset`, `readTarget` e `plan` e rinomini `sidebarHashes`.

## Verifica (manifest)
`node -e` dalla root, senza shell. Fallisce se:
- `git diff --quiet 9b69fd9 -- install.cjs` non esce con 0;
- `previous-files.json` contiene `autopilotHashes`;
- per uno dei 4 file `sidebarHashes[file]` non è un array con almeno uno sha256 (64 esadecimali minuscoli);
- `tests/ptc-v3-install.test.cjs` non contiene `9b69fd9`;
- l'handoff manca o è sotto i 100 caratteri.

Poi esegue i test mirati senza `NODE_TEST_CONTEXT` nell'ambiente ed esce con il loro esito.

## Criterio di arresto
Verifica del manifest superata, `install.cjs` identico a 9b69fd9, scritture limitate agli output elencati.
