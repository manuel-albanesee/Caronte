# M07.02 — enumerazione e confronto con Z3

Base `930f9c867cffaa4a29249e26fc8ad7228103c5c3`. F04.03.04 è presente nella base; questo non prova il collegamento end-to-end con il runtime. La ricevuta M07.01 rimane valida solo nel perimetro astratto dichiarato in `../m07-01/README.md`: le sei impronte ivi riportate coincidono; i test associati rieseguiti danno 26/26, nessuno saltato (`m0701-recheck.log`). TLC ripetuto con il medesimo JAR/configurazioni: modello 79 generati/41 distinti/0 in coda, mutante 16/10/5 con violazione `SafeRevision` (`tlc-good.log`, `tlc-mutant.log`). Nessuna prova del runtime o della concorrenza reale è implicata.

## M07.02.01

L'enumeratore indipendente `tests/helpers/plan-enumerate.cjs` accetta profili fissati per task e coppie ordinate prima/dopo; applica queste condizioni direttamente ai singoli assegnamenti. Gli ordini rappresentano precedenze specificate dal chiamante, comprese le due direzioni di esclusione. I test confrontano con vincoli aggiunti alla query compilata Z3; non modifica lo schema o il comportamento produttivo. I casi mirati verificano entrambi gli ordini e combinazioni impossibili.

## M07.02.02

Seed salvato 702, generatore deterministico, 80 piani piccoli con due task, durate, precedenze, accessi, orizzonte, budget, profilo fissato e ordine variabili. L'enumerazione prova tutte le combinazioni di inizio intero e profilo entro l'orizzonte. Z3 4.13.3 reale: 19 SAT e 61 UNSAT concordanti; 0 unknown, timeout o errori osservati. Un esito diverso da SAT/UNSAT o errore di processo fa fallire il test separatamente e non viene contato come discordanza. È un corpus finito, non una dimostrazione generale.

## M07.02.03

Da un testimone valido verificato SAT vengono mutate separatamente scelta profilo, inizio che viola dipendenza, profilo che eccede budget e inizio oltre orizzonte. Il verificatore del planner, l'enumeratore e la query Z3 con testimone fissato li rifiutano tutti e quattro. Le mutazioni sono esempi mirati, non una copertura esaustiva delle classi.

## M07.02.04

Nessuna discordanza osservata: non esiste un'istanza minima da registrare o aggiungere alle regressioni; non ne viene inventata una. In caso di discordanza il test fallisce riportando seed, indice, piano e opzioni; la minimizzazione e la registrazione di un'eventuale nuova discordanza richiedono lavoro successivo. Il corpus stesso e i quattro casi di mutazione sono regressioni ripetibili; non attestano una procedura automatica di minimizzazione.

## Esecuzione

Con `/tmp/m0702-home/.caronte/formal-tools` collegato alla directory `/workspace/scratch/c50807a71934/formal-tools-dedicated`:

```sh
HOME=/tmp/m0702-home PATH=/workspace/scratch/c50807a71934/formal-tools-dedicated/z3-4.13.3/bin:$PATH node --test tests/m0702-differential.test.cjs tests/planner-z3.test.cjs
```

29 test passati, 0 falliti, 0 saltati (`tests.log`); include i 60 piani del test esistente e i 3 nuovi test. La risoluzione verifica l'impronta del binario dal manifest. Nessuna attivazione produttiva.

SHA-256:

```text
b3505956ee3a87739691a6a86fa8deb880c2f3295aa523716fd414db0265a863  tests/helpers/plan-enumerate.cjs
118233adf1d5e0d1693a0e9bea96f1d1b7f4b3e3b5fd8c26fcfe6ca63e3b8567  tests/m0702-differential.test.cjs
b72534b7cffa2e6383724d5b3edd408b43e750095a9bb514abb51fbb3cdfabd3  .claude/routing/formal/plan.cjs
4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711  z3-4.13.3/bin/z3
```
