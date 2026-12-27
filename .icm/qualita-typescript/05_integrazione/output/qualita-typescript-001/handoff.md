# Handoff 05_integrazione: qualita-typescript-001

## Criteri di accettazione

- `node --test tests/light-path.test.cjs tests/kit-extra-assets.test.cjs`: verde. Esito: verificato.
- `policy.json` ammette node, vitest, jest e le otto estensioni; un piano con runner diversi è negato. Esito: verificato.
- La CI esegue la suite `formal/suites/ts-quality.json`. Esito: passo aggiunto, da vedere nella CI della PR.
- Prova dall'inizio alla fine su un progetto TypeScript nuovo, con strumenti veri. Esito: ricevuta valida (`OK`) con vitest 5.1.2 (11 s), jest 30.5.2 con ts-jest (34 s) e `node --test` (8 s). Stessi mutanti uccisi e sopravvissuti con i tre runner; i sopravvissuti sono confronti equivalenti sul valore limite, motivati nella revisione.

## Azioni e motivi

- Aggiunto: `runnerMotivi` in light-path.cjs. Motivo: la ricevuta ha un solo comando di test, quindi un piano con runner diversi non può avere una ricevuta.
- Cambiato: `nodeTests` diventa `receiptTests` e legge ogni runner del registro. Motivo: con i soli test node un debito aperto con vitest o jest non si sarebbe mai chiuso (C11).
- Aggiunto: registro `docs/confronto-formale.md` e due decisioni in `docs/decisioni/`.
- Aggiunti: hash precedenti dei file distribuiti in `previous-files.json`. Motivo: l'aggiornamento deve riconoscerli come file non personalizzati.
- Osservato nella prova con jest: il controllo dei tipi ha fermato la ricevuta quando mancavano i tipi di jest e con un import senza estensione sotto `nodenext`. È il comportamento voluto.
- Cambiati: `policy.cjs`, `tests/policy.test.cjs` e `tests/quality-receipt.test.cjs` per i runner nuovi. Motivo: restano allineati al registro dei runner.
- Aggiunti: tre test «c8 settle» in `tests/light-path.test.cjs`. Motivo: il mutator aveva lasciato 7 modifiche non scoperte in `settle`; ora sono tutte scoperte.

Dryer: 0 coppie toccate, 0 motivate, 119 non toccate, log 79519216caaf
