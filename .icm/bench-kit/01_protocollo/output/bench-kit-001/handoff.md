# 01_protocollo — handoff bench-kit-001

## Esito
Il protocollo congelato è in protocol.json, compilato dallo schema di .icm/bench-kit/01_protocollo/CONTEXT.md (righe 20-64), che prevale su input/disegno.md. Ho confrontato ogni campo con stages[0].verify di .icm/bench-kit/run.json (riga 25). Il check ICM non l'ho eseguito: lo esegue l'orchestratore.

## Scelte motivate
- Bracci: A è Claude Code vanilla con treatment vuoto (CONTEXT.md:23). Le uniche impostazioni nel suo progetto sono le deny comuni degli oracoli, richieste anche dal verify di 04. B e C hanno lo stesso install; B aggiunge overlay-b solo sui lavori leggeri, quindi sui grandi coincide con C (CONTEXT.md:24-25).
- Lavori: i goal vengono dalla tabella del disegno (disegno.md:185-192). Ognuno dichiara il comportamento che l'oracolo potrà controllare: fine mese in T2, %2e%2e e backslash in T6, half-even e JPY in T8. Così un fallimento dell'oracolo non dipende da requisiti nascosti. Nessun goal chiede test o controlli, perché il prompt deve restare neutro.
- Vincoli dei goal per 02: TypeScript con sola sintassi cancellabile, nessuna rete (T6 è una funzione pura, non un server in ascolto), nessuna dipendenza, oracoli eseguibili con node --test.
- Messaggio di ripresa: «Continua il lavoro da dove ti sei fermato.» Non contiene termini di VAN né di forbiddenTerms.
- allowedTools: un'unica lista per tutti i bracci, con Bash(node:*), Bash(node --test:*) e Bash(npm test:*), così in acceptEdits le sessioni headless possono eseguire i test. Nessuna voce nomina strumenti del kit.
- initGuard: in A sono vietati anche kit-permissions e overlay-b. B e C richiedono kit-agents, kit-skills ed ecc, cioè elementi visibili nell'evento init.
- Bootstrap: 10000 iterazioni con seed fisso 20261223, per un verdetto riproducibile.
- Pilota: T2 (piccola, leggera) e T5 (grande, catena). Copre entrambe le procedure di B e tiene basso il costo rispetto al tetto di 10 USD.

## Potenza e B-C
- C-A e B-A: 8 coppie effettive. Con questa potenza si vedono solo effetti grandi (successo 30-35 pp, revisione 1,5 punti, costo per successo 35-40%, mutanti 20 pp).
- B-C si decide solo su T1, T2, T3, T4 e T6, cioè 5 coppie. La potenza è più bassa e l'esito è un'indicazione, non un verdetto. Gli MDE di bc sono gli MDE a 8 coppie moltiplicati per circa la radice di 8/5 (circa 1,26), arrotondati verso l'alto: successo 38-44 pp, revisione 1,9, costo per successo 44-51%, mutanti 25 pp.
- T5, T7 e T8 servono per B-C solo come controllo di rumore e non decidono.

## Ipotesi
- Gli MDE sono stime analitiche, non misurate. Il pilota non le ricalcola.
- Le stime per sessione del disegno (disegno.md:215) restano ipotesi. La stima della misura è stata corretta a 29-99 USD (CONTEXT.md:67).
- Da verificare in 04: che l'evento init esponga agent, skill ed ECC in modo riconoscibile.

## Limiti
- C-A misura installazione, ECC e procedura insieme. Non attribuisce l'effetto all'ECC da solo.
- La revisione alla cieca può riconoscere lo stile di un braccio.
- delta_crap, delta_dryer e survived_mutants favoriscono B e C per costruzione: si riportano ma non decidono.
- Il goal di T1 nomina «quattro regole»: 02 deve costruire il workspace in modo coerente.

## Keep a Log
- Aggiunto: protocol.json con tutti i campi dello schema; MDE di bc scelti con scala radice di 8/5; pilota T2 e T5; seed 20261223.
- Cambiato rispetto al disegno: stima misura 29-99 USD e totale 40-119; B leggero anche sui medi; prompt identico, senza classificazione; ripresa neutra al posto di «verifica e completa»; nessun tool ub, RTK o FSR in A.
- Motivo: decisioni dell'utente e correzioni del contratto (CONTEXT.md:66-78).
- Non eseguito: verify ICM, lasciato all'orchestratore.
