# Handoff 02_ricerca (ricerca-riuso-001)

Test di ecc-tdd-guide, scritti prima del codice (rosso: modulo assente). Codice e correzioni di implementazione-sonnet. Diff letto dal coordinatore.

## Azioni e motivi

- `reuse-search.cjs` segue decisione.md per comandi, messaggi, pesi e glossario. Nessuna costante cambiata.
- `alsoIn` conta gli altri file dell'indice intero con lo stesso nome: contare solo le prime 20 voci dava un numero troppo basso.
- La testata dice quanti file sono stati letti davvero quando l'elenco è troncato, non sempre 5000.
- «1 altro file» al singolare.
- `walk` e `main` divisi in funzioni più piccole: superavano CRAP 10.
- Un test aspettava la numerazione da 2 con un solo risultato: era un errore del test, corretto.
- Ricevute rifatte dopo la fase 03, che ha aggiunto la regola del punto 10 e una voce di glossario.

## Verifiche

- `node --test tests/reuse-search.test.cjs`: 40 test superati.
- Crapper: massimo 7,1.
- Mutator: 207 eliminati su 213. I 6 rimasti sono equivalenti:
  - 6d1e24fcf5e5: `windowsHide` nasconde solo una finestra su Windows.
  - ec546ade4be7: i nomi in una cartella sono unici, quindi `<` e `<=` coincidono.
  - 37c6d0a9ecd3: l'ordinamento di Node distingue solo valori negativi e non negativi, quindi 0 e 1 danno lo stesso ordine.
  - c99aaeb4b3f3: un punteggio esattamente uguale alla soglia non è raggiungibile in pratica.
  - 3772bbe0d8b7 e cab8e536fd75: in `shrinkSteps` aggiungono solo un passo che ripete il precedente.
- Una ricerca su Caronte (176 file) dura circa 0,7 secondi.
- Suite completa: non eseguita qui, la esegue la CI della PR. `delivery.cjs check` non disponibile nel container.

## Dryer

- 0abe3b2b9155 (`inside` di ptc-local.cjs) e 9f79571a74fd (controllo simile in icm.cjs): quattro righe non esportate da file fuori perimetro. Duplicazione prevista da decisione.md.
- bbaa68cc4951 (cartella temporanea in tests/helpers/formal-lab.cjs): helper della verifica formale, in sviluppo altrove; il test resta autonomo.

Dryer: 3 coppie toccate, 3 motivate, 102 non toccate, log 682387c2d980
