# Handoff 03_blocco: analisi-statica-blocco-001

## Criteri di accettazione

- Casi 4-12 e 21-31 nei test di lint-receipt, ub-quality-lint e quality-receipt-lint. Esito: verificato, test verdi.
- Caso 32 con ESLint vero in un repository temporaneo: problema nuovo ferma il giro, tolto passa, reintrodotto fa rifiutare la ricevuta. Esito: verificato in locale; in CI si salta perché lo strumento non è installato.
- Le ricevute già chiuse non hanno `lintRequired` e restano valide. Esito: verificato.
- Questa stessa ricevuta è stata prodotta con il blocco attivo.

## Azioni e motivi

- Cambiato: `lintStep` in ub-quality.cjs da avviso a blocco, prima della copertura. Motivo: costa pochi secondi e una correzione cambia il codice che crapper e mutator misurano.
- Aggiunto: `lint-receipt.cjs`, che controlla la chiave `lint` senza rilanciare ESLint. Motivo: quality-receipt.cjs è già lungo e il controllo deve funzionare anche dove ESLint non c'è.
- Aggiunto: `lintRequired: true` in review.json. Motivo: con una data, 33 test sarebbero diventati rossi da soli.
- Aggiunto: `tests/helpers/lint-fixture.cjs`, usato da sei file di test.
- Corretto: `delete` senza effetto in tests/quality-receipt.test.cjs e dieci problemi vecchi nei tre test toccati.

## Problemi vecchi non corretti

Stanno in funzioni che questa fase non tocca; correggerli richiede i test lunghi di quei file per ogni mutante. Restano nell'elenco per il comando di correzione.

- quality-receipt.cjs: f6cfcf644a42d996, eaf6b2c9b4b89c07, 2d4e6c971233a09d, 1f1b46716f076c85.
- ub-quality.cjs: c26cfa9ef9cd26c5, 5af7dec330db4c14, 5bfd3bd16c523ce5, 25bbea74973e75ae, f2e0b874af2219d7.

## Duplicazioni motivate

- 5fb5ec54e56b: riga di messaggio uguale in lint-receipt.cjs e ub-quality.cjs; il routing non fa require di tools/ e viceversa.
- 5e95a011eecc, e47206fd700d, 28259c228d38, f07fc6005277: aiuto `put` di quattro righe; i test nuovi usano quello comune di lint-fixture, i vecchi file tengono il loro.
- 61ed46c977f9: aiuto `git`, uguale in quality-receipt.test.cjs, per lo stesso motivo.

Dryer: 6 coppie toccate, 6 motivate, 130 non toccate, log f7ef63b4aad2
