# Baseline raw v3 — limiti della verifica

I nuovi piani registrano una baseline Git costruita dai byte del worktree, senza attributi o filtri clean; la modalità executable deriva dai bit del file. I piani precedenti conservano la semantica storica nel percorso legacy e sono respinti nel percorso certificato: occorre ricrearli. La baseline raw può produrre diff diversi da quelli normalizzati da Git, anche per conversioni di fine riga o filtri.

La prova locale controlla un filtro che scrive un sentinel e restituisce contenuto costante, il rifiuto della mutazione di input, la rilevazione di modifiche raw agli output e il rifiuto dei contratti vecchi. I test mirati risultano 53 pass, 0 fail. Le fixture Docker distinte per UID sono aggiornate ma non eseguite localmente: Docker non è installato. Una suite più ampia ha riportato 59 pass e 12 fail relativi a FV_UNCERTAIN/FV_WRITE_HOST_UNTRUSTED. La fixture di pubblicazione ora copia il resolver formale nel runtime e usa il vero Z3 montato, ma tale correzione richiede conferma in CI.

Questo intervento non abilita la produzione, non dimostra l'atomicità dello snapshot né risolve il launcher, il broker Windows, ACL o gli altri vincoli M03.03. La protezione dipende ancora dalla separazione e integrità del runtime, dello stato e delle identità previste dal broker.
