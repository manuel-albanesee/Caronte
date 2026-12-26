# Handoff 01_modulo (stop-correzioni-001)

Base 553e31a. Test e codice di ecc-tdd-guide in TDD (primo rosso: modulo assente), in una copia di lavoro. Il coordinatore ha riportato i due file nel repository, perché `.claude/routing` è riservato all'orchestratore, e ha letto il diff.

## Azioni e motivi

- `attempts.cjs` legge plan.json e review.json già salvati: nessuno stato nuovo.
- Secondo giro del worker: tolti i ripieghi ridondanti (`norm`, campi iniziali, controlli già garantiti da delivery) e aggiunti i test sull'ordine a parità di mtime e sui JSON non oggetto, per i mutanti sopravvissuti.
- Il coordinatore ha tolto una riga ridondante in `guard` (`deps.platform` ha già il valore predefinito nelle funzioni chiamate).

## Verifiche

- `node --test tests/attempts.test.cjs`: 21 test superati, rieseguiti nella ricevuta.
- Crapper: massimo 9,1 (`verdicts`), sotto 10.
- Mutator: 58 eliminati su 59. Sopravvissuto equivalente 0b56beb24a81: `windowsHide` nasconde solo la finestra della console su Windows.
- Suite completa: non eseguita qui, la esegue la CI della PR.
- `delivery.cjs check` non disponibile: gli hook del kit non sono attivi nel container.

## Dopo la prima CI della PR 30

- Su Windows il test 16 confrontava un percorso temporaneo corto (`RUNNER~1`) con quello lungo di Git. Ora usa `fs.realpathSync.native`; `attempts.cjs` non cambia.
- Ripetuti i 21 test e il mutator: ancora 58 su 59, stesso superstite equivalente. Ricevuta di qualità aggiornata.
- La ricevuta ICM di questa fase risulta superata dal nuovo test. Il suo verify non si può ripetere: ammette un solo file di test diverso dalla base 553e31a e ora ce ne sono altri, della fase 02 e della PR 27.

## Dryer

`stateDir` ripete in piccolo `delivery.locate`, non esportato e non modificabile ora: resta sotto la soglia 0,8 e non produce coppie.

Dryer: 0 coppie toccate, 0 motivate, 102 non toccate, log bd269c018f68
