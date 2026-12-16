# Handoff 02_installer_dossier
C1: install.cjs unisce permissions.ask senza duplicati (il matcher .* arriva dall'esempio). Test in tests/routing.test.cjs.
C2: tests/isolation-candidate.test.cjs: applyCli passa --allow-simulated di default; nuovo test del rifiuto senza flag.
C3: dossier aggiornato nella sezione dei rischi, senza dichiarare esecuzioni non fatte.
Fix test: routing.test.cjs confronta permissions.allow e verifica ask di apply; isolation-candidate.test.cjs accetta apply.json di blocco con stato diverso da APPLIED.
