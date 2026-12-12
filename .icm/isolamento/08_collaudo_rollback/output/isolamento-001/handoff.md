# Handoff 08_collaudo_rollback

File: tests/isolation-rollback.test.cjs (nuovo), docs/Caronte_Dossier_Accettazione_Isolamento.md (nuovo), note opt-in in README.md, README.it.md, GUIDA.md.

Esito: `node --test tests/isolation-rollback.test.cjs tests/isolate-cli.test.cjs` = 21 pass, 0 fail (Windows, Node 22.23.5). `delivery check` non lanciato da me; suite completa non eseguita. Linux/CI non eseguiti.

Scelte:
- Nessun `diagnose`: documentato `status`; campo mancante: percorso dell'ultimo backup.
- Rollback byte a byte provato per stati iniziali gia nella forma del serializzatore (JSON 2 spazi + newline); altre forme vengono riformattate, originale nel backup.
- `update` non eseguito: solo analisi statica; `install-project --dry-run` eseguito in cartella temporanea.
- V02, V03, V09, V10, V15, V18 dichiarati non attestati; Node 22 e Headroom "non decisa".

Non attestato: Sandlock, Windows Sandbox (V16), UI granulari MXC e PowerShell, canale Claude, pilota V18, CI Node 24/Linux.
