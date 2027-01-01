# M03.02.02

Parser distingue legacy, v2 e v3; rifiuta JSON duplicato, v2 con certificato, campi ignoti, certificati incoerenti e v3 non canonico. Il legacy si conclude dopo migrazione a v2, senza certificazione automatica.

Prova mirata: 114 pass, 0 fail, 0 skip. M03.01 rimane parziale: broker/ACL Windows e ICM locale rinviati. CI remoto 8f3e081 run 52954729683: broker Linux e separazione UID superati su Ubuntu; fail-closed Windows reale superato, non broker Windows. Suite Ubuntu 4170 pass/101 fail/12 skip, Windows 4115 pass/108 fail/60 skip; lint e Lean pass, formal fail. Nessuna attestazione di autorizzazione certificata end-to-end: rivalidazione M03.03 ancora necessaria; delivery schedule resta bloccata.

Diagnostica aggiuntiva tests/attempts-hook.test.cjs: 10 pass, 3 fail, 0 skip; i tre casi si fermano a FV_ADMISSION_BROKER_UNAVAILABLE prima della concessione, senza broker host nel workspace. Sono regressioni già osservate nella CI, non corrette alterando enforcement o fixture.
