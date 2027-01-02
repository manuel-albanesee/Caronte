# Verifica mirata successiva — accettazione ancora rifiutata

Run locale nel worktree integrato `8d768a1`, prima dell'aggiornamento della ricevuta Z3 F05.03, Node 24.24.0, Linux. Il comando usa il manifest del kit formal-tools-dedicated (Z3 4.13.3); non usa autorità host simulata per le prove che richiedono effetti reali. Alcuni test storici di sola policy usano fixture esplicitamente simulate. Log `corrective-regression.log`.

```
CARONTE_FORMAL_TOOLS=../formal-tools-dedicated node --test tests/f0503-sequences.test.cjs tests/f0503-projection.test.cjs tests/f0603-invalidation.test.cjs tests/dispatch-traces.test.cjs tests/m02-dispatch.test.cjs tests/formal-models.test.cjs tests/formal-coverage.test.cjs tests/formal-revocation.test.cjs tests/formal-real-solver-recovery.test.cjs tests/formal-effects.test.cjs tests/m03-admission.test.cjs tests/delivery-equivalence.test.cjs tests/drain.test.cjs tests/inflight.test.cjs tests/routing.test.cjs tests/architect-profile.test.cjs tests/brief-reuse.test.cjs tests/isolation-candidate.test.cjs tests/isolation-boundary.test.cjs tests/isolation-enforce.test.cjs
```

350 test: 338 pass, 9 fail, 3 skip. I nove fallimenti residui sono sette prove di isolamento e due di esecuzione dei test delegati, i cui percorsi richiedono ammissione/host effettivamente attendibili. Restano fallimenti, non successi di sicurezza; i tre skip riguardano il replay broker o Windows. Nessuna prova del trasporto nativo né accettazione integrata. Non è la suite completa e non è una code review.

## Successivo collaudo mirato (8873b83)

Linux Node 24, Z3 dal manifest verificato. `next-scoped-tests.log`: 45 test, 42 pass, 0 fail, 3 skip (Docker non disponibile: fixture host F06.01, pubblicazione host e trasporto multi-UID M03). Include F05.02/.03, F06.01/.02/.03, budget v2 con baseline storica preservata, generazione installata e mutante, dispatch e copertura. Non sostituisce le prove obbligatorie CI multi-UID o la suite complessiva; la decisione di accettazione resta rifiutata.

## Verifica batch 9493cbe

Suite mirata inventario F06.02, promozione/revoca F07.03, matrice F09, autopilot, guardie e trasporto: 54 test, 51 pass, 2 fail, 1 skip. I due fallimenti sono F10 T29 stop durante continuazione (`unknown` anziché `cancelled`) e Docker F07.03 non disponibile (ENOENT); lo skip è fixture multi-UID M03 assente in locale. Log `next-batch-tests.log`. I casi host mancanti non sono considerati pass, il rilascio resta negato.

## Batch successivo (5097b2c, 2 gennaio 2027)

Comando eseguito dal worktree integrato con Z3 4.13.3 dal manifest dedicato:

```
CARONTE_FORMAL_TOOLS=../formal-tools-dedicated node --test tests/f0701-paired.test.cjs tests/f0702-offline-quality.test.cjs tests/f0701-typed-contract.test.cjs tests/f0702-typed-measure.test.cjs tests/autopilot-v2.test.cjs tests/formal-effects.test.cjs tests/admission-budget-safety.test.cjs tests/m0603-heldout.test.cjs tests/m0603-benchmark.test.cjs tests/m0602-intent-output.test.cjs tests/m0502-compile.test.cjs tests/m0503-integration.test.cjs tests/f0602-inventory-followup.test.cjs tests/f0602-release-diagnostic.test.cjs tests/f0601-b01-z3.test.cjs
```

79 pass, 0 fail, 0 skip (`resume-combined-final.log`). Lint differenziale locale dei file JS modificati nei due batch: nessun nuovo rilievo. La CI integrata precedente 83497f53 (run 53234265244, Ubuntu24 job 164854382446) registrava 4439 pass, 30 fail, 13 skip; i nuovi commit non hanno ancora una CI completa conclusa. CI M03 job 164855640767: protocollo multi UID passato, marker budget-crash-replay positivo; fixture aggregata fallita sull'attesa errata di grant invariato durante revoca e corretta nel batch successivo, non ancora confermata in CI. Il nuovo benchmark tipizzato usa un solo requisito fissato (20/20 positivi, 20/20 mutanti respinti), non confronta provider o risultati di produzione. Il DAG v2 accetta un'intenzione esplicita, non autoformalizza testo libero. Nessuna autorizzazione, downgrade o certificazione; Windows/ICM sul PC dell'utente rinviati. La code review finale non è iniziata.
