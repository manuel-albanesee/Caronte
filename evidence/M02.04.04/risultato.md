# M02.04.04

Resta in uso il contatore preesistente delle verifiche fallite e dei limiti di continuazione; regressioni coperte dalla suite. Due Stop in attesa non consumano continuazioni e non ripianificano. Due fasi indipendenti sono pronte nel test runtime; la disponibilità fisica e il lock globale restano controllati all’ammissione.

Suite: 101 pass, 0 fail, 0 skip. Test locale Linux, solver simulato nella fixture di dispatch; non dimostra concorrenza fisica effettiva di due worker né altre piattaforme.
