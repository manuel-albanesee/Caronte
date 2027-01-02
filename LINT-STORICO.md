# Rilievi lint nelle prove storiche M00S

Il job GitHub 163209400195 e il controllo locale rispetto a `main` segnalano 17 rilievi nei seguenti snapshot. I file e i loro riferimenti sono conservati: le ricevute e gli stati ICM registrano percorsi, hash e firme della prova originale. Questi rilievi restano visibili al controllo lint e non sono una baseline di esclusione.

| File | Rilievi (riga: regola) |
| --- | --- |
| `.icm/caronte-m00s/01_policy/output/snapshot/config.cjs` | 109, 118, 119: `sonarjs/no-nested-conditional`; 165: `no-unused-vars` |
| `.icm/caronte-m00s/02_effetti/output/snapshot/delivery.cjs` | 390: `sonarjs/no-nested-conditional` |
| `.icm/caronte-m00s/02_effetti/output/snapshot/validate-agent-brief.cjs` | 11: `sonarjs/super-linear-regex` |
| `evidence/M00S.01.01/config-snapshot.cjs` | 109: `sonarjs/no-nested-conditional` |
| `evidence/M00S.01.02/config-snapshot.cjs` | 109, 118, 119: `sonarjs/no-nested-conditional` |
| `evidence/M00S.01.03/config-snapshot.cjs` | 109, 118, 119: `sonarjs/no-nested-conditional` |
| `evidence/M00S.01.04/config-snapshot.cjs` | 109, 118, 119: `sonarjs/no-nested-conditional`; 165: `no-unused-vars` |

## Verifica del blocco CI su 27a3325

Il confronto reale con `origin/main`, usando lo stesso insieme di file e il comando del job lint, restituisce 17 rilievi nuovi e 7 preesistenti. I 17 sono quelli elencati sopra; il job resta quindi bloccato.

Gli snapshot ICM non possono essere rinominati senza invalidare le prove: i loro percorsi sono chiavi di `outputs` nelle ricevute `.state-caronte-m00s-001/01_policy.json` e `02_effetti.json`, e la firma v2 copre l'intero oggetto `outputs`. Inoltre `run.json` e gli script `verify.cjs` usano quei percorsi. In questa verifica tutti i dieci hash degli output e entrambe le firme v2 corrispondono; anche i quattro hash dei file indicati dalle ricevute `evidence/M00S.01.01`–`.04` corrispondono. Aggiornare le ricevute o ricalcolarne le firme non conserverebbe la prova originale.

I due script di verifica leggono gli snapshot come dati e confrontano i byte con i file allora provati; non eseguono gli snapshot. Questo fatto non dimostra però che un'esclusione per directory o estensione protegga da futuro codice eseguibile collocato negli stessi percorsi. Non è stato individuato un criterio generale, verificato e resistente ad abusi che escluda soltanto prove immutabili senza sottrarre codice reale al lint. Perciò non si introduce un'esclusione né si modificano i file storici; serve una decisione sul trattamento delle prove firmate prima di sbloccare CI.

Verifica locale: `node --test tests/formal-config.test.cjs tests/formal-config-v2.test.cjs` passa 66 test. Un'esecuzione più ampia, comprendente doctor, ICM stamp ed ESLint, ha passato 155 test su 160 e ne ha falliti 5: due doctor e tre ICM legati alla policy host/ambiente; non è una validazione completa dei test di policy.

## Trattamento successivo: eccezioni vincolate ai byte

I 17 rilievi sono debito storico accettato, non correzioni del codice. Il confronto ESLint li analizza e li riporta in `excepted`, ciascuno con id, regola, percorso, motivo e SHA-256 dell'intero file. L'impronta è calcolata sui byte letti per l'analisi: qualsiasi modifica invalida l'eccezione; hash malformati fermano il confronto e i fatal restano sempre nuovi. La verifica della ricevuta ricontrolla l'impronta. Le eccezioni preesistenti restano compatibili. Non è stato cambiato il gate CI né modificato alcuno snapshot o firma.

Il controllo reale rispetto a `origin/main` ha riportato 17 eccezioni, 7 problemi preesistenti e zero nuovi. In una copia isolata, aggiungere una riga fuori dal rilievo a uno snapshot ha riportato il rilievo tra i nuovi e zero eccezioni per quel file. I test lint e ricevute hanno passato 205 casi, con 6 skip legati agli strumenti opzionali.
