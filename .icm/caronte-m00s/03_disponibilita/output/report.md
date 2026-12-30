# M00S.03 — rapporto delle prove

Bootstrap esplicito, policy v2 e prova di stato con Z3 reale sono stati verificati localmente. Il job Linux GitHub 163401752186 del run 52790377554 ha eseguito con esito positivo il test mirato Docker della guardia reale e quello del ripristino Z3. L'estratto è stato riscontrato direttamente nei log GitHub. Il job complessivo è fallito; nessun esito positivo viene attribuito alla suite completa.

Il checkout effettivo del job è il merge GitHub c596bcd4cf03ecbef840b2ff682674a83718c15f; ha lo stesso albero Git del commit remoto della PR e del commit locale esaminato. Le impronte di fixture, test, componenti e sottostrutture del runtime sono elencate in `evidence/M00S.03.04/github-verification.json`, insieme ai limiti sulle dipendenze dell'ambiente. La prova non attesta un client Claude live né un'installazione di produzione.

Il check ICM locale è fallito perché Docker non è disponibile e la verifica richiede zero skip. La prova esterna non viene assunta come autorità da ICM: la fase resta pendente finché non sia eseguita in un ambiente adatto o sia disponibile un meccanismo fidato per acquisire evidenza esterna.
