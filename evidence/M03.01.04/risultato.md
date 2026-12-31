# M03.01.04

readAuthority ricostruisce il certificato dai dati del contesto host corrente prima di consultare il registro. Il test modifica uno alla volta tutti i campi non di versione e confronta una copia invariata con un secondo run dotato di soluzione valida. Un test separato verifica il rifiuto del grant con run o digest della richiesta diversi, simulando la lettura del registro. La fixture container usa una copia isolata con proprietario e permessi normalizzati, ma resta non eseguita: Docker assente.

Limiti: l’autenticazione del contesto fornito dal chiamante host resta da integrare. La rilettura di un grant schema 3 senza contesto fallisce chiusa; la propagazione del contesto nel ciclo di vita appartiene alle fasi successive. ACL Windows non verificate.
