# M01.04.04

markStarted e publishSchedule condividono il lock; dopo un avvio registrato viene respinta una nuova soluzione differente. replan conserva i campi congelati. Un gate reale ripetuto con testimoni diversi conserva zero tentativi; esso tuttavia non usa la soluzione pubblicata. La registrazione di avvio è esplicita, non collegata al runtime: la protezione effettiva dei task avviati resta aperta.
