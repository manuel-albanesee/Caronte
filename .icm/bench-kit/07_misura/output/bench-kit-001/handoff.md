# Handoff 07_misura: resoconto della misura completa A/B/C (bench-kit-001)

## Esito
- Misura completa eseguita: 48 sessioni misurate più 1 riscaldamento, 48 revisioni cieche.
- `bench.cjs check` su results.json con codice 0. Tagli: nessuno. Scartati e falliti: nessuno nell'elenco delle righe scartate; le sessioni non riuscite sono elencate sotto.

## Spesa
- Sessioni: 42,066874 USD.
- Revisioni: 1,128834 USD.
- Righe annullate: 2,803979 USD.
- Totale misura: 45,999687 USD.
- Pilota: 6,805323 USD.
- Totale: 52,805010 USD su 80 USD.

## Medie per braccio
Medie su 16 sessioni per braccio.

| Braccio | Oracolo | Mutanti eliminati | Costo medio | Secondi medi | Revisione (su 10) |
|---|---|---|---|---|---|
| A | 16/16 | 21% | 0,085 USD | 22 s | 6,69 |
| B | 16/16 | 84% | 1,013 USD | 239 s | 8,38 |
| C | 14/16 | 78% | 1,528 USD | 339 s | 7,56 |

- Costo per riuscita: A 0,085 USD; B 1,013 USD; C 1,747 USD.
- Regressioni: 0 in tutti i bracci.
- Modifiche fuori perimetro: 0 in tutti i bracci.

## Risultati per lavoro
Legenda: ogni cella riporta rep1/rep2 come `oracolo ; mutanti eliminati ; USD`. Oracolo: 1 = riuscita, 0 = non riuscita.

| Lavoro | A | B | C |
|---|---|---|---|
| T1 | 1/1 ; 0%/0% ; 0,05/0,05 | 1/1 ; 100%/100% ; 0,76/0,53 | 1/1 ; 100%/83% ; 1,17/2,05 |
| T2 | 1/1 ; 86%/0% ; 0,10/0,10 | 1/1 ; 71%/29% ; 0,63/0,84 | 1/1 ; 86%/86% ; 1,02/1,64 |
| T3 | 1/1 ; 0%/0% ; 0,06/0,06 | 1/1 ; 83%/67% ; 0,93/0,67 | 1/1 ; 100%/83% ; 1,23/1,23 |
| T4 | 1/1 ; 0%/0% ; 0,06/0,05 | 1/1 ; 100%/100% ; 0,59/0,53 | 1/1 ; 100%/100% ; 1,30/1,52 |
| T5 | 1/1 ; 50%/50% ; 0,10/0,10 | 1/1 ; 50%/100% ; 1,63/1,25 | 1/1 ; 100%/63% ; 1,56/1,35 |
| T6 | 1/1 ; 0%/0% ; 0,05/0,05 | 1/1 ; 100%/100% ; 0,48/0,51 | 1/0 ; 100%/0% ; 1,60/1,70 |
| T7 | 1/1 ; 0%/43% ; 0,12/0,12 | 1/1 ; 100%/100% ; 1,46/1,66 | 1/1 ; 86%/100% ; 1,53/2,12 |
| T8 | 1/1 ; 43%/71% ; 0,15/0,13 | 1/1 ; 57%/86% ; 1,85/1,90 | 1/0 ; 57%/0% ; 1,92/1,49 |

## Sessioni non riuscite
Sono completate ma non riuscite. Entrambe sono di C, entrambe hanno una ripresa e nessuna scrive codice.
- C-T8-r2 (1,492701 USD): il coordinatore ha provato a registrare il piano con `rtk proxy node .claude/routing/delivery.cjs plan ...`. Questa forma di comando non era compresa nei permessi del progetto di prova. Il comando è stato negato anche alla ripresa, e la sessione si è fermata.
- C-T6-r2 (1,702745 USD): `delivery.cjs` riga 84 rifiuta i test `.ts` con runner node. La sessione si è fermata per chiedere conferma. Alla ripresa la modifica di `delivery.cjs` è stata negata perché è un file sensibile.
- Restano contate come insuccessi. Correggere permessi o kit a metà misura avrebbe favorito un solo braccio.

## Righe annullate
Annullate automaticamente e ripetute per limite di utilizzo dell'account (finestra di 5 ore). Il costo è contato in `costs.cutUsd`.
- C-T2-r1~a1: 1,575032 USD.
- C-T5-r2~a1: 1,228947 USD.
- Totale: 2,803979 USD.

## Limiti dei dati
- Esecuzione il 24/12/2026 in tre finestre di quota, con lotti da 2 sessioni. Tra la seconda e la terza il container è stato riavviato. La versione di Claude Code è rimasta invariata (2.1.358) in tutte le sessioni.
- Appunti di sessioni precedenti visibili in /tmp nelle prime 4 sessioni e tra le 2 sessioni di uno stesso lotto.
- I permessi `rtk` e di qualità sono stati aggiunti dal banco solo nei progetti B e C, perché l'installatore non li concede in modalità non interattiva.
- Alcuni comandi sono stati negati in 8 sessioni: B-T3-r1, B-T5-r1, B-T6-r2, C-T3-r2, C-T4-r2, C-T5-r2, C-T7-r1, C-T8-r2. Solo C-T8-r2 è uscita non riuscita.
- 8 lavori, 2 prove ciascuno, solo TypeScript.

## Limiti del kit
Osservati e non corretti:
- `delivery.cjs` rifiuta i test `.ts` con runner node.
- L'installazione non copia `tools/ub-quality` né `docs/Caronte_Autopilota.md`.
- L'installatore non concede permessi `rtk`.

## Prossimo passo
- Fase 08: eseguire `bench.cjs report` sui dati di questo handoff e di results.json. I verdetti li calcola la fase 08.
