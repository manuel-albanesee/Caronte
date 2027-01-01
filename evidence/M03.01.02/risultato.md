# M03.01.02

Il costruttore buildHostAdmission rilegge run, piano di review, soluzione attiva e relative premesse, policy, file di input e ricevute delle dipendenze; ricava l’identità dalla richiesta fornita dal processo host. Verifica profilo, baseline e disponibilità del dispatch. Il test modifica sessione e input e controlla che il certificato cambi; il confronto fra run diversi nega la corrispondenza. Il valore prodotto non è autorità: l’autenticazione dell’evento host e la registrazione protetta restano pendenti, così come la prova end-to-end fra run.
