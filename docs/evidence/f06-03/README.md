# F06.03 — invalidazione diagnostica preparata

Base `99a7d86`. F06.02.04 è prerequisito ancora pendente; nessuna chiusura integrata. Le funzioni non concedono autorizzazioni e non sono collegate a ICM o al gate: la loro integrazione richiede una fonte host attendibile e un controllo immediatamente prima dell'effetto.

## F06.03.01

`indexDocument` costruisce l'indice inverso per nodi di tipo input, specification, property, task e proof, verificando riferimenti, duplicati e cicli tramite `reverseIndex`. Le dipendenze dichiarate sono normalizzate. Il grafo completo deve provenire da una fonte indipendente e affidabile: un grafo che omette dipendenze effettive non è corretto da questo algoritmo.

## F06.03.02

Una modifica segnalata al nodo `threshold` propaga l'obsolescenza a specifica, proprietà, task e prova dipendenti. Il ramo indipendente rimane fuori soltanto perché la fixture lo dichiara senza alcun arco verso la soglia; è una separazione di esempio, non una dimostrazione di indipendenza del codice reale. Il chiamante deve individuare le modifiche: il modulo non osserva autonomamente file o effetti.

## F06.03.03

La fixture mostra che spaziatura e ordine delle chiavi JSON non cambiano la specifica canonica; cambiare il valore numerico della soglia la cambia. Il confronto non considera editoriali variazioni arbitrarie di descrizioni o commenti, né accerta la semantica dei programmi. La rilevazione della variazione e l'invio dell'ID modificato restano due operazioni separate nel test.

## F06.03.04

`invalidatePersisted` richiede un indice regolare non simbolico, JSON stretto, versione e contenuto identici al documento ricalcolato dal grafo atteso passato dal chiamante. Indice assente, alterato, incoerente, link, grafo assente o ID sconosciuto producono `fullRecompute: true`. In questo caso l'elenco stale è solo indicativo: anche vuoto significa ricalcolo totale, non nessuna invalidazione. Il file persistito non è attestato e il grafo atteso non viene acquisito da una fonte host nel prototipo; il controllo non difende contro sostituzioni concorrenti tra lstat e lettura o contro un chiamante che falsifica entrambi. Prima dell'uso di sicurezza servono storage protetto, grafo host completo, letture atomiche e integrazione fail-closed in ICM.

`node --test tests/f0603-invalidation.test.cjs tests/synthesis-evidence.test.cjs`: 4 passati, 0 falliti, 0 saltati (`tests.log`). I test non esercitano ICM o rilascio.

SHA-256:

```text
872a3b51f291047c5e951053b6f3549b953e39c7de30e27c48c3272717b241d2  .claude/routing/factory/invalidate.cjs
79b1f12ca57d6e47341fd5fc3fec408074160211eae038a2a76ce79b4bdf8ba0  tests/f0603-invalidation.test.cjs
8f4f171497a034689f682517718f01bb93f926df475c823c7e68141fd4776163  .claude/routing/icm.cjs

```
