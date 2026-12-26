# Fase 01_documenti: stato reale di CI e MXC nei documenti di verifica

Comandi dalla root del progetto. I percorsi in questo contratto sono relativi alla cartella del contratto.

## Obiettivo

`VERIFICA.md` e `docs/Caronte_Dossier_Accettazione_Isolamento.md` riportano lo stato reale al 26 dicembre 2026:

- la CI su main (run 51918598501) con una riga per job;
- la prova di MXC su Windows con PSEC, che non e stata eseguita (issue 18).

I dati storici restano.

## Input

- `../input/ci-main-51918598501.txt`: evidenza della CI (4 job, conteggi, test saltati). Unica fonte dei numeri.
- `../input/modifiche.md`: testi esatti da applicare, punto per punto (A1, A2, B1-B11) e contenuto dell'handoff (parte C).
- `../input/verifica-stato.cjs`: script di verifica, di sola lettura. Non modificarlo.

## Output

- `../../../VERIFICA.md`: punti A1 e A2.
- `../../../docs/Caronte_Dossier_Accettazione_Isolamento.md`: punti B1-B11.
- `output/stato-verifica-001/handoff.md`: parte C.

## Regole

- Applica i testi di `modifiche.md` alla lettera. Non cambiare altre righe e non riformulare.
- Non modificare gli input, altri documenti o il codice.
- `VERIFICA.md` con accenti, dossier senza accenti, nessun trattino lungo.
- Restano identiche le righe del dossier V05, "Sandlock con Node 22", "MXC ProcessContainer ... build 26200" e "Sandlock: eseguito e attestato SOLO". Restano anche il titolo `# Verifica Caronte 2.4.0` e i conteggi storici 70, 67, 63 e 141.
- Non inventare dati. Se un testo di `modifiche.md` non trova la riga indicata, fermati e riporta BLOCCATO con il punto.

## Qualita del codice

La fase modifica solo documentazione Markdown, senza logica eseguibile. Per questo crapper, dryer e mutator non sono richiesti: non c'e codice da misurare. Lo script `verifica-stato.cjs` e un input gia scritto e la fase non lo modifica.

## Verifica

```text
node .icm/stato-verifica/input/verifica-stato.cjs
```

Deve stampare `OK` ed uscire con 0. Se fallisce, elenca i motivi.

## Criterio di arresto

Fermati quando lo script stampa `OK` e l'handoff e scritto.
