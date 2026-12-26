# Handoff 01_modelli

Azioni e motivi:
- Trovati gia presenti (primo worker): 29 file in formal/tla, cases.json, formal/.gitattributes. Verificati: sha256sum -c con input/modelli.sha256 tutto OK; cases.json uguale a input/casi-attesi.json a meno dell'ordine; gitattributes con `* text eol=lf`.
- Scritti: formal/README.md, tests/formal-models.test.cjs (7 test), questo handoff.
- Nessun codice di produzione: niente ricevuta di qualita (dati e documentazione; il test e solo coerenza dati).
Comandi: sha256sum -c; confronto JSON con node; verify del contratto.
