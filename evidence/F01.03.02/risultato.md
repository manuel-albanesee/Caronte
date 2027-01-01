# F01.03.02

Z3 trova testimoni per ciascuna guardia B01: suspended, denied e accepted, oltre ai casi di ammissione e rifiuto. Il rifiuto totale produce ADMISSION_UNREACHABLE.

Il modello deriva da fonti preesistenti verificate tramite digest, senza nuova approvazione umana. Le precondizioni di richiesta nuova e registro valido sono esterne; non è provata la conformità del codice di produzione. Per rappresentazione e limiti vedere formal/synthesis/README-obligations.md.

Verifica ripetuta nel checkout pulito `eb1f645`, senza piano adiacente: 46 test superati con Z3 reale. L’estratto B01 versionato sostituisce la dipendenza dal documento completo; il digest integrale è controllato solo se il documento viene fornito esplicitamente.
