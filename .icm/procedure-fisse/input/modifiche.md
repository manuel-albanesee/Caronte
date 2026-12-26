# Modifiche ai file esistenti (testi di decisione-opus)

`.claude/skills/implementa/SKILL.md`, in coda al secondo paragrafo, dopo `Soltanto l’orchestratore può eseguire la suite intera e può farlo dopo questa verifica.`: uno spazio e poi

```text
Se la richiesta è un bug, una nuova funzione o un refactoring, segui anche la procedura di ../procedure/SKILL.md.
```

`CHANGELOG.md`, prima sezione dopo `# Changelog`:

```text
## Procedure fisse

- Nuova skill `procedure` con tre procedure (bug, nuova funzione, refactoring): ogni passo ha input, uscita e verifica, e ogni procedura dice quando non usarla e quando fermarsi. FSR la suggerisce per richieste in italiano e in inglese.
- `/implementa` rimanda alla procedura pertinente.
- Limiti: FSR suggerisce la skill se la richiesta contiene almeno 3 o 4 parole della sua descrizione; richieste molto corte, come «fix the login bug», restano sotto la soglia, che non è cambiata. La ricerca è provata solo con un indice di prova.
- Il test rosso prima della correzione è dichiarato nell'handoff, non ancora verificato da una ricevuta.

```

`previous-files.json`: in coda a `sidebarHashes[".claude/skills/implementa/SKILL.md"]` lo sha256 della versione alla base del run.
