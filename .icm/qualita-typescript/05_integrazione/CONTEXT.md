# 05_integrazione — percorso leggero, CI, testi, registro del confronto

Run `qualita-typescript-001`, base `573104e`. Precondizione: la fase 04 è valida. Decisione: `../input/decisione.md`, punti 5, 8, 10, 11 (fase 5) e 12 (C5); caso 20 del punto 9. Il punto 12 prevale. Percorsi relativi a questa cartella; i comandi si lanciano dalla root.

## Obiettivo
Integrare il lavoro. Il percorso leggero accetta i runner e le estensioni TS e la CI lancia la suite. I testi del punto 10 vanno aggiornati, la decisione registrata e `previous-files.json` aggiornato secondo C5. Il registro `docs/confronto-formale.md` si chiude con i tempi. Serve una prova reale end-to-end con vitest e jest.

## Input
- `../input/decisione.md`, `../04_ricevuta/output/qualita-typescript-001/handoff.md`. Contiene i dati D5 e D-check della fase 01 tramite la catena degli handoff; se mancano, rileggi l'handoff della fase 01.
- dalla root, in sola lettura: `.claude/routing/rules.cjs`, `.claude/routing/runners.cjs`, `.claude/routing/quality-receipt.cjs`, `tools/ub-quality/ub-quality.cjs`, `install.cjs`, `tests/kit-extra-assets.test.cjs` (già copre il controllo di C5 sul `Conflitto, file personalizzato`).

## Chi scrive cosa
- Il worker scrive il codice, i testi, il test e l'handoff `output/qualita-typescript-001/handoff.md`.
- I file di controllo (`.claude/routing/*`, `.github`) e `previous-files.json` sono ammessi al coordinatore. Se li scrive lui, il worker li elenca nell'handoff.
- L'orchestratore scrive `output/quality.json`, `output/review.json`, la ricevuta, crapper, mutator e `check`.

## File esatti (dalla root)
- `.claude/routing/light-path.cjs`, `.claude/routing/policy.json` (`lightPath.qualityRunners` e `lightPath.qualityExt` come al punto 5), `tests/light-path.test.cjs`
- `.github/workflows/tests.yml`: aggiunge il passo `node formal/gate.cjs --suite formal/suites/ts-quality.json`.
- Testi del punto 10: `CHANGELOG.md`, `GUIDA.md`, `.claude/routing/CONSEGNA.md`, `.claude/skills/ub-mode/SKILL.md`, `docs/decisioni/controllo-qualita-typescript-registro-runner.md` (nuovo).
- `docs/confronto-formale.md` (nuovo, punto 8): righe D5 e D-check con le colonne del punto 8 e i tempi misurati.
- `previous-files.json`: gli hash precedenti vanno nel gruppo `sidebarHashes` esistente (C5).

## Casi
1. Caso 20: il percorso leggero ammette un piano TS con runner `vitest` o `jest`, e rifiuta un runner fuori dall'elenco.
2. C5: installando sopra la versione precedente non compare `Conflitto, file personalizzato`. La verifica è `tests/kit-extra-assets.test.cjs`.
3. Prova reale con vitest e jest in una cartella temporanea fuori dal repository. Esito e versioni vanno nell'handoff; se manca la rete, la prova resta aperta con BLOCCATO.
4. Registro del confronto: D5 e D-check con i tempi della fase 01 e della suite `--strict`.

## Limiti
- Non modificare i file di codice delle fasi 01-04. Se serve, restituisci BLOCCATO.
- I file Non toccati del punto 1 restano invariati: `install.cjs`, `icm.cjs`, `delivery.cjs`, `validate-agent-brief.cjs`, `CLAUDE.md`, i modelli formali esistenti e i loro test.
- Nessun nuovo file di test oltre a quelli indicati. In `tests/light-path.test.cjs` non sono ammessi `only` né `todo`.

## Criteri di accettazione
- `node --test tests/light-path.test.cjs tests/kit-extra-assets.test.cjs` è verde.
- `policy.json` ha `qualityRunners` e `qualityExt` come al punto 5, e `tests.yml` contiene il comando della suite.
- `docs/confronto-formale.md` ha le righe D5 e D-check.
- L'handoff contiene la riga Dryer. La ricevuta è valida con `tests/light-path.test.cjs`.

## Criterio di arresto
Fermati con i criteri verdi, oppure con BLOCCATO se la prova reale non si può eseguire o se serve toccare file delle fasi precedenti.
