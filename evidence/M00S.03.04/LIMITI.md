# Stato delle prove

La prova Docker mirata è passata nel job GitHub indicato nella ricevuta: include `checkEffect` reale, Z3 verificato, perdita e ripristino con nuova generazione. Il log è stato riscontrato direttamente mediante il connettore GitHub, non accettato come autorità sulla base del solo file locale. GitHub ha riportato il job complessivo fallito: non si dichiara la suite verde. Il controllo riguarda `checkEffect` e stato nel container, non un client Claude live né un'installazione di produzione.

Il checkout effettivo del job (merge GitHub c596bcd4cf03ecbef840b2ff682674a83718c15f), il commit della PR e la revisione locale hanno lo stesso albero Git; `github-verification.json` lega fixture, test, sottostrutture del runtime e componenti a impronte e commit. L'immagine `node:22-bookworm` e il runner `ubuntu-latest` non sono fissati a digest immutabili: l'esatta versione delle dipendenze d'ambiente non è attestata qui.

Bootstrap e prova Z3 a livello di stato sono passati localmente senza skip. Il check ICM locale fallisce perché Docker non è installato e la verifica richiede zero skip. ICM non dispone di una fonte esterna fidata per consumare questa prova GitHub: la fase resta pendente, senza introdurre bypass o attestazioni fittizie.
