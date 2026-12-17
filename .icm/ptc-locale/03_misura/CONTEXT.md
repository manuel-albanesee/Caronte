# Fase 03_misura: il runner riduce i byte che entrano nel contesto?

Comandi dalla root. Input: contratto `docs/Caronte_PTC_Locale_Contratto.md` (sezione Misura) e runner `tools/ptc-local/ptc-local.cjs`.

## Prerequisito
Prima del gate, l'utente conferma i 2-3 compiti di riferimento e la soglia (proposta: almeno 20% di byte in meno). Senza conferma la fase non parte.

## Cosa fare
- Per ogni compito: (a) esecuzione con il runner, misurando i byte del piano scritto dal modello (input del comando) piu' i byte stampati; (b) equivalente con letture dirette (Read/Grep/Glob), misurando i byte che quei tool restituirebbero nel contesto. Le misure si calcolano con script deterministici sugli stessi file e sullo stesso commit; nessuna chiamata a modelli o API.
- Includi un compito di controllo a lookup singolo, dove il runner non dovrebbe convenire.
- Registra commit HEAD, hash dell'output del runner e verifica che due esecuzioni diano lo stesso hash.

## Output
`.icm/ptc-locale/03_misura/output/ptc-locale-001/misura.md` con: tabella per compito (byte runner, byte diretti, differenza %), Soglia fissata prima, Decisione (proseguire con la fase 04 o fermarsi), limiti della misura (byte, non token fatturati; il piano e' scritto a mano o dal modello). Handoff nella stessa cartella.

## Criterio di arresto
Tabella completa e Decisione scritta. Sotto soglia: la catena si ferma qui, il runner resta strumento opt-in non distribuito. Nessun file del repository fuori dalla cartella di output.
