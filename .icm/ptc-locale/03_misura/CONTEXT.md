# Fase 03_misura: il runner riduce i byte che entrano nel contesto?

Comandi dalla root. Input: contratto `docs/Caronte_PTC_Locale_Contratto.md` (sezione Misura) e runner `tools/ptc-local/ptc-local.cjs`.

## Decisioni dell'utente (confermate il 2026-12-17, rivedibili dopo la misura)
L'utente conferma "per il momento" i parametri qui sotto e si riserva di rivalutarne la correttezza dopo la misura: riportalo nella Decisione.
- Compiti di riferimento: (1) titoli (prima riga) dei documenti in `docs/`; (2) le 10 occorrenze piu' frequenti di un termine per file; (3) stato di due run ICM (`icmStatus`). Controllo: un lookup singolo, dove il runner non dovrebbe convenire.
- Soglia: riduzione di almeno il 20% dei byte che entrano nel contesto (runner contro letture dirette equivalenti). Se la mediana dei tre compiti resta sotto soglia, la catena si ferma e il runner non viene distribuito (niente 04 e 06).
- Costo nel budget: una chiamata interna = una lettura diretta.
- Limiti di default (tetto): maxCalls 50 (200), deadlineMs 10000 (30000), maxOutputBytes 16384 (65536).

## Cosa fare
- Per ogni compito: (a) esecuzione con il runner, misurando i byte del piano scritto dal modello (input del comando) piu' i byte stampati; (b) equivalente con letture dirette (Read/Grep/Glob), misurando i byte che quei tool restituirebbero nel contesto. Le misure si calcolano con script deterministici sugli stessi file e sullo stesso commit; nessuna chiamata a modelli o API.
- Includi un compito di controllo a lookup singolo, dove il runner non dovrebbe convenire.
- Registra commit HEAD, hash dell'output del runner e verifica che due esecuzioni diano lo stesso hash.

## Output
`.icm/ptc-locale/03_misura/output/ptc-locale-001/misura.md` con: tabella per compito (byte runner, byte diretti, differenza %), Soglia fissata prima, Decisione (proseguire con la fase 04 o fermarsi), limiti della misura (byte, non token fatturati; il piano e' scritto a mano o dal modello). Handoff nella stessa cartella.

## Criterio di arresto
Tabella completa e Decisione scritta. Sotto soglia: la catena si ferma qui, il runner resta strumento opt-in non distribuito. Nessun file del repository fuori dalla cartella di output.
