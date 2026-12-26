# 05_documenti - testi in skill, CLAUDE.md, CHANGELOG e previous-files.json

Run `registro-decisioni-001`. Base `13a45ed`. Percorsi e comandi dalla root. Precondizione: 04_da_parte valida. Disegno in `.icm/registro-decisioni/input/decisione.md`: leggi i punti 1, 8 (caso 28), 9 (testi esatti) e 10. Leggi l'handoff `.icm/registro-decisioni/04_da_parte/output/registro-decisioni-001/handoff.md`, in particolare la riga `Da parte:` e l'elenco delle richieste fallite. Budget: 12 turni.

## Obiettivo

Inserire i testi esatti del punto 9 nei quattro documenti e registrare in `previous-files.json` gli hash delle due skill alla base, senza altre modifiche.

## Scelte confermate

- `.claude/skills/decisione/SKILL.md`: il secondo blocco `text` subito prima della frase che inizia con «Avvia `decisione-opus`».
- `.claude/skills/procedure/SKILL.md`: il terzo blocco in fondo al paragrafo che inizia con «Il coordinatore prepara brief».
- `CLAUDE.md`: il quarto blocco come ultima riga della sezione Brief, subito prima di `## Consegna`; il file resta entro 11500 byte.
- `CHANGELOG.md`: il quinto blocco come prima sezione dopo `# Changelog`, il resto come alla base.
- `previous-files.json`: sha256 delle due skill come erano a `13a45ed` (`git show 13a45ed:<file>`), aggiunti nella struttura già presente nel file, senza cambiarne il formato.
- Ogni altro carattere dei quattro documenti resta come alla base, a meno degli spazi.
- Esente da mutator e crapper: solo testi e un file di hash, senza logica.

## Chi scrive cosa

- Il worker (implementazione-sonnet) scrive solo `.claude/skills/decisione/SKILL.md`, `.claude/skills/procedure/SKILL.md`, `CLAUDE.md`, `CHANGELOG.md`, `previous-files.json` e l'handoff `.icm/registro-decisioni/05_documenti/output/registro-decisioni-001/handoff.md` con Keep a Log.
- L'orchestratore esegue `check`. Vietati il modulo, i test e `docs/decisioni/`.

## File esatti

- Modificati: i cinque file sopra.
- Test mirati: `node --test tests/claude-md-corto.test.cjs tests/procedure-skill.test.cjs tests/kit-extra-assets.test.cjs tests/ptc-v3-install.test.cjs`.

## Criteri di accettazione

1. Ogni testo del punto 9 compare una volta sola, nel punto indicato, e il resto del file coincide con la base.
2. `CHANGELOG.md` è esattamente `# Changelog`, riga vuota, il quinto blocco e il resto della base.
3. `previous-files.json` è JSON valido e contiene gli sha256 delle due skill alla base.
4. `CLAUDE.md` entro 11500 byte e i test mirati verdi.

## Casi limite

- Se l'handoff della 04 riporta richieste fallite (a < 4 o b < 2), la decisione chiede di elencarle anche nel CHANGELOG, ma il verify pretende il blocco del punto 9 alla lettera: non scrivere nulla e restituisci BLOCCATO con l'elenco. Serve un aggiornamento del punto 9 da decisione-opus e del verify da architetto-icm.
- Se uno dei punti di inserimento non esiste alla base, BLOCCATO con la riga cercata.
- Fine riga: mantieni quelle del file originale.

## Criterio di arresto

Ti fermi quando i test mirati passano e l'handoff è scritto, oppure al primo BLOCCATO dei casi limite.
