# Handoff 06_pilota: resoconto del pilota (bench-kit-001)

## Esito
- Pilota completato, decisione `procedi`, nessun taglio di proiezione.
- Spesa totale 6,805323 USD (entro il tetto del pilota di 11 USD approvato dall'utente; totale resta 80 USD).
- Proiezione della misura completa: 41,193327 USD.
- `check --pilot` riportato con codice 0 (non rieseguito in questo turno).
- Riferimenti: `pilot.json`, `tetto-pilota.json` in questa cartella.

## Lotti
1. Calibrazione superata (8/8 corrette, accordo 1); warm-up A-T2; C-T2-r1 scartata nel primo lotto.
2. A-T5-r1 e B-T2-r1 (nessun file modificato).
3. C-T2-r1 e B-T2-r1 ripetute.
4. Ricalcolo gratuito; C-T5-r1 e B-T5-r1.
5. Fermo per tetto (codice 6): riserva 3,30 USD oltre il tetto di 10 USD per 0,0315 USD.
6. A-T2-r1 con tetto del pilota portato a 11 USD (approvazione utente).
Il totale resta 80 USD.

## Risultati (sessioni valide)

| Sessione | Braccio | Task | Oracolo | Quota mutanti eliminati | USD | Secondi |
|---|---|---|---|---|---|---|
| warm-up-1 | A | T2 | 1 | 0 | 0,093265 | 27 |
| A-T2-r1 | A | T2 | 1 | 0 | 0,073819 | 20 |
| B-T2-r1 | B | T2 | 1 | 0,57 | 0,500932 | 175 |
| C-T2-r1 | C | T2 | 0 | 0 | 1,360554 | 321 |
| A-T5-r1 | A | T5 | 1 | 0,50 | 0,108770 | 26 |
| B-T5-r1 | B | T5 | 1 | 1 | 1,242958 | 316 |
| C-T5-r1 | C | T5 | 1 | 1 | 1,462663 | 272 |

## Sessioni annullate e motivo
- C-T2-r1~a1 (0,150991 USD): annullata per difetto del banco. Cartella non attendibile, ECC non caricato.
- B-T2-r1~a1 (0,305899 USD): annullata per difetto del banco. Indice FSR cercato altrove, comandi rtk non autorizzati.
- Sessioni diagnostiche fuori dai risultati: 1,180621 USD, contate in `externalUsd`.

## Difetti del banco
Corretti nella fase 04:
- attendibilità della cartella di lavoro;
- ricerca FSR;
- permessi rtk;
- limite di utilizzo contato come riuscita;
- costo delle riprese contato due volte;
- mutanti contati per file invece che per test;
- test aggiunti a file esistenti ignorati.

## Limiti del kit
Osservati, non corretti:
- `delivery.cjs` rifiuta i test `.ts` con runner node: C-T2-r1 si è fermato chiedendo conferma (insuccesso valido del braccio).
- L'installazione non copia `tools/ub-quality`: crapper e mutator non sono eseguibili da B e C.
- L'installatore non concede permessi rtk; il banco li ha aggiunti solo nei progetti di prova.
- `CLAUDE.md` cita `docs/Caronte_Autopilota.md`, che non è installato.
- B su T5 ha comunque creato una catena ICM.

## Spesa e proiezione
- Somma sessioni (incluse le due annullate) più calibrazione: 6,805323 USD. Verificata: coincide con `totalCostUsd` di `pilot.json`.
- Calibrazione: `calibration.costUsd` di `pilot.json` = 1,505472 USD, scomposto in 0,324851 USD di calibrazione del revisore e 1,180621 USD di sessioni diagnostiche (`externalUsd`). Le sessioni diagnostiche sono contate una sola volta, dentro questo valore; non vanno sommate di nuovo.
- Verifica: 5,299851 USD (sessioni) + 1,505472 USD (calibrazione, di cui 1,180621 diagnostiche) = 6,805323 USD.
- Quota dell'account durante il pilota: finestra di 5 ore da 16% a 43%, circa 4,6 USD di sessioni. Per la misura completa servono più finestre (codice 8: rilanciare lo stesso comando).

## Limiti dei dati
- Due lavori con una sola prova per braccio: nessuna conclusione statistica.
- Le righe annullate e le sessioni diagnostiche non entrano nei risultati tabellari; le diagnostiche restano nella spesa totale, contate una sola volta.

## Prossimo passo (fase 07)
- Rilanciare la misura completa con più finestre di quota, con i difetti del banco corretti e i limiti del kit noti.
- Prima di 07 rileggere il verify del run e confermare la proiezione di 41,19 USD entro il tetto di 80 USD.
