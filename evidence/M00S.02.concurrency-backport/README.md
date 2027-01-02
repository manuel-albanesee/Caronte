# M00S.02 — compatibilità concorrenza e routing

Stesso comando su a7e728b prima della correzione e sul commit e02e2a1 (applicato a BaseFix come bdf39a2): `node --test tests/routing.test.cjs tests/grant-concurrency.test.cjs`.

Prima 72 pass, 18 fail, 2 skip; dopo 86 pass, 4 fail, 2 skip. Le prove di concorrenza usano processi reali con autorità host esplicitamente simulata; la prova negativa REVIEW_ID isola il controllo della policy. I quattro fallimenti residui del percorso nativo ECC e dell'esecuzione/ricezione protetta restano invariati: richiedono host attendibile. Non è una prova di ammissione produttiva né una certificazione M00S.
