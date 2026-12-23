# Handoff 02_t14 (REVIEW_ID 6e96df54-6d33-470e-8102-2585ae5e8a3d)

Causa: in T14 il nome 'è'.repeat(150) + '.txt' occupa 304 byte; Linux accetta al massimo 255 byte per nome, quindi la creazione del file falliva con ENAMETOOLONG.

Correzione: in tests/ptc-matrix.test.cjs il nome diventa 'è'.repeat(120) + '.txt' (244 byte, sotto il limite di 255). Asserzioni invariate.

Evidenza (verificata dall'orchestratore in una copia): 31 test passati, 0 falliti; uscita di 279 byte e 159 caratteri, sopra la soglia di 257 e ancora utile a distinguere byte da caratteri.

Mutator: esente, la modifica cambia solo un dato del test, nessun codice di prodotto.

Non eseguito dal worker: nessun comando di shell, per vincolo del brief. Check ICM, suite completa e CI restano all'orchestratore.
