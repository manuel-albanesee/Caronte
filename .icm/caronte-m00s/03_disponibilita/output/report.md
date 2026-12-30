# M00S.03 — rapporto locale

Z3 4.13.3 installato e verificato tramite manifest è stato eseguito realmente; la prova di ripristino esercita policy v2 caricata da file, diniego in assenza della policy, revoca per perdita del solver, lettura, ripristino, rifiuto del grant precedente e nuova generazione. Le operazioni in corso restano tracciate fino a completamento e drain. Dettagli e limiti in `evidence/M00S.03.04/receipt.json`.

La prova usa `assertEffect` e `state` direttamente, non l'intera guardia host attendibile. Non costituisce pertanto una verifica della sequenza end-to-end tramite hook su host separato. Per completarla servono due UID mappati in un ambiente Linux effimero, con runtime amministrativo distinto dal worker. Il gate ICM ha restituito SAT e pronto, ma la fase non viene dichiarata superata sulla base della sola prova parziale.

È stata aggiunta una prova Docker con `checkEffect` reale, UID distinti, rete del container disabilitata e mount host in sola lettura. Il runner Linux deve eseguirla: Docker non è disponibile nell'ambiente locale. La verifica della fase ora richiede questa prova e rifiuta qualsiasi skip; la verifica locale è terminata con exit 1 perché Docker manca. Le fasi 01 e 02 sono rimaste valide dopo l'aggiornamento del comando.
