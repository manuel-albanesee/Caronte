# Misura PTC: adozione e banco equo

Run `ptc-adoption-001`, suite `reali` (casi R1-R8), modello claude-sonnet-5-5, varianti A (nativo) e C (ricette PTC). Tutti i numeri di esito vengono dalle `summaryLines` ricalcolate sui due `results.json`.

## Sintesi

- Senza shell (profilo lettura) la PTC aiuta: il risparmio metrics-v3 su costUsd è 28.4%, con accuratezza C 92.5% contro A 72.5%.
- Con Bash libero (profilo bash) non c'è vantaggio: il risparmio metrics-v3 è -2.4%, con IC95 che comprende lo zero.
- Il "risparmio metrics-v3" è calcolato sul `costo per risposta corretta`, quindi incorpora l'accuratezza: nel profilo lettura il 28.4% dipende in gran parte dal fatto che A sbaglia più spesso (R1 0/5 e R5 1/5 in A).
- Il `costo per sessione` da solo si riporta a parte, come mediana di A e di C per caso (righe `mediana costUsd`): nel profilo lettura è più basso in C su R1, R3 e R5, pari su R2, R6 e R8, più alto su R4 e R7; nel profilo bash è pari o più basso in C su R2, R3, R4, R5, R7 e R8 e più alto su R1 e R6.
- Arresti per budget: il primo giro del profilo lettura si è fermato a 4.0206 USD con 66 righe su 80 e R8 assente; è stato ripreso con `--resume --budget-usd 5` fino a 80 righe (4.6389 USD). Il profilo bash non si è fermato (4.4617 USD, 48 righe). Spesa totale 9.1006 USD.

## Profilo lettura

- righe pianificate: 80
- righe eseguite: 80
- righe valide: 80
- spesa costUsd: 4.6389 USD
- variante A: accuratezza 72.5%, costo per successo 0.0820 USD, p95 costo 0.1028
- variante C: accuratezza 92.5%, costo per successo 0.0587 USD, p95 costo 0.0831
- risparmio C su costUsd (metrics-v3): 28.4%, IC95 [6.2%, 48.2%], p95 ratio 0.81
- risparmio C su modelEquivalent (mediane): 8.5%
- decisione C (metrics-v3): abilitare in prova la famiglia
- R1: A 0/5, C 3/5, ricette 5, piani liberi 0
- R2: A 5/5, C 5/5, ricette 2, piani liberi 0
- R3: A 5/5, C 5/5, ricette 5, piani liberi 0
- R4: A 5/5, C 5/5, ricette 4, piani liberi 0
- R5: A 1/5, C 5/5, ricette 5, piani liberi 0
- R6: A 3/5, C 4/5, ricette 0, piani liberi 0
- R7: A 5/5, C 5/5, ricette 2, piani liberi 0
- R8: A 5/5, C 5/5, ricette 0, piani liberi 0
- profilo: lettura, reps 5, warm-up scartati 2
- R1 mediana costUsd: A 0.0951, C 0.0791
- R2 mediana costUsd: A 0.0456, C 0.0485
- R3 mediana costUsd: A 0.0419, C 0.0371
- R4 mediana costUsd: A 0.0543, C 0.0724
- R5 mediana costUsd: A 0.0521, C 0.0381
- R6 mediana costUsd: A 0.0588, C 0.0594
- R7 mediana costUsd: A 0.0625, C 0.0723
- R8 mediana costUsd: A 0.0372, C 0.0373

## Profilo bash

- righe pianificate: 48
- righe eseguite: 48
- righe valide: 48
- spesa costUsd: 4.4617 USD
- variante A: accuratezza 100.0%, costo per successo 0.0880 USD, p95 costo 0.1005
- variante C: accuratezza 95.8%, costo per successo 0.0901 USD, p95 costo 0.1118
- risparmio C su costUsd (metrics-v3): -2.4%, IC95 [-17.8%, 9.9%], p95 ratio 1.11
- risparmio C su modelEquivalent (mediane): 0.6%
- decisione C (metrics-v3): correggere e ripetere
- R1: A 3/3, C 3/3, ricette 0, piani liberi 0
- R2: A 3/3, C 3/3, ricette 0, piani liberi 0
- R3: A 3/3, C 3/3, ricette 3, piani liberi 0
- R4: A 3/3, C 3/3, ricette 0, piani liberi 0
- R5: A 3/3, C 3/3, ricette 3, piani liberi 0
- R6: A 3/3, C 2/3, ricette 0, piani liberi 0
- R7: A 3/3, C 3/3, ricette 0, piani liberi 0
- R8: A 3/3, C 3/3, ricette 0, piani liberi 0
- profilo: bash, reps 3, warm-up scartati 2
- R1 mediana costUsd: A 0.0854, C 0.1037
- R2 mediana costUsd: A 0.0850, C 0.0856
- R3 mediana costUsd: A 0.0846, C 0.0790
- R4 mediana costUsd: A 0.0991, C 0.0886
- R5 mediana costUsd: A 0.0836, C 0.0804
- R6 mediana costUsd: A 0.0988, C 0.1099
- R7 mediana costUsd: A 0.0866, C 0.0872
- R8 mediana costUsd: A 0.0790, C 0.0789

## Verdetto

- Senza shell, dove il nativo fatica: la decisione è "abilitare in prova la famiglia". Il vantaggio viene soprattutto dall'accuratezza (R1 e R5 quasi sempre sbagliati in A), solo in parte da un costo per sessione più basso (circa -9%, A 0.0595 e C 0.0543 USD); per caso il quadro è misto.
- Con Bash libero: nessun risparmio misurato (decisione "correggere e ripetere"); il nativo con Bash risolve già i compiti con accuratezza 100.0%. Resta la modalità attuale.
- **R7.** In C costa di più perché il modello tenta `Bash` (negato) e controlla i file tracciati, non per la ricetta.
- **R4 lettura.** C costa più di A (0.0724 contro 0.0543) perché `file_headers` con `lines` 20 restituisce circa `17 KB`. Il caso è rinviato al run `ptc-headers-match`; finché non lo conferma, `file_headers` non va promossa.
- **R1.** In C i due errori (3/5 corretti) sono sessioni che non hanno usato `icm_summary`.
- **Sessioni reali dell'utente:** `532` sessioni, `498` catene di letture consecutive, `2870` chiamate. Di queste, `246` catene hanno almeno due Grep distinti, `1003` sono Read interi e `525` sono Read con intervallo.
- R8 è il controllo negativo: costa uguale in A e C in entrambi i profili, come atteso.
- Regola derivata: usare la PTC solo in agent di sola lettura (senza Bash) e solo per icm_summary, file_stats e multi_grep; altrove strumenti nativi.

## Limiti

- 5 ripetizioni nel profilo lettura e 3 nel profilo bash: intervalli larghi (IC95 [6.2%, 48.2%] in lettura).
- Un solo modello (claude-sonnet-5-5) e un solo repository.
- R8 è un controllo negativo, non un caso favorevole; senza R8 il risparmio risultava gonfiato (34,3% sul parziale contro 28,4% sul completo).
- Il 28.4% dipende in gran parte dall'accuratezza (il `costo per risposta corretta` incorpora gli errori di A), e solo in parte da un costo per sessione inferiore (costo medio per sessione circa A 0.0595 e C 0.0543 USD, circa -9%).
- Il primo giro del profilo lettura si è fermato per budget a 4.0206 USD ed è stato ripreso una volta; il valore finale è su 80 righe complete.
- `file_headers` non è confermata: il caso R4 attende il run `ptc-headers-match`.
- costUsd con abbonamento è l'equivalente a listino, non un addebito.
