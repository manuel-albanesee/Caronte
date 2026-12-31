# M03.01.03

Il registro POSIX usa directory e runtime root-owned; il builder gira con UID e GID non privilegiati e gruppi supplementari rimossi. Nel record sono attestati percorso, review, fase e digest dell’evento, senza il testo del prompt. Il processo root è assunto fidato: un canale reale che autentichi la sorgente dell’evento prima della registrazione non è ancora integrato.

Prova CI comunicata dal coordinamento: run 52950894859, job Ubuntu Node 22 163940010035, commit 1142fce, test «registro host e worker separati in container» superato. È una prova della versione precedente, non del nuovo formato del record. Nel job complessivo sono riportati 4169 pass, 98 fail e 11 skip. Docker non disponibile localmente per verificare la versione corrente. Windows rifiuta l’operazione; ACL non verificate.
