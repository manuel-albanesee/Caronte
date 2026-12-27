# Handoff 05_leggero_documenti

Dryer: 0 coppie toccate, 0 motivate, 180 non toccate, log ad3bce6fa19e

## Esito
Percorso leggero, policy, CI e documenti estesi a Maven e `.java`. Il gate java-quality in CI dura 6,8 secondi.

## Criteri di accettazione
- Passano i test di `tests/light-path-java.test.cjs`, `tests/policy.test.cjs`, `tests/light-path.test.cjs`, `tests/light-admission.test.cjs`: soddisfatto.
- Il verify della fase e la ricevuta restano all'orchestratore.

## Log di azioni e motivi
- policy.json e policy.cjs: aggiunti il runner maven e l'estensione `.java`.
- light-path.cjs: aggiunti mavenMotivi, ownTestFile e receiptTests.
- CI (.github/workflows/tests.yml): Java 21, archivio SpotBugs, gate java-quality.
- Documenti aggiornati: CONSEGNA.md, SKILL.md di ub-mode, CHANGELOG.md, GUIDA.md, docs/confronto-formale.md, nota sull'analisi statica ESLint, Ruff e SpotBugs.

## Mutanti equivalenti
Nessuno: i quattro sopravvissuti in `mavenMotivi` e `receiptTests` sono coperti dai test 12-19 di `tests/light-path-java.test.cjs`.

## Problemi vecchi dell'analisi statica
Non introdotti dalla fase; si correggono con /correggi-lint.
- light-path.cjs: 3dd2190d21ef6d73.
- policy.cjs: d1dbd8adf99f9bb1, 6c6602d72224d43c, 027a3d5e0c243bae, 70e7cd750b062fb3, e08fc58007207dbb, 793c07a4849d53c4, ce905634d5cb36d8.
