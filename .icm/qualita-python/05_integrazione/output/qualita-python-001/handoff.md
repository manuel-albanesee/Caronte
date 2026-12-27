# Handoff 05_integrazione (qualita-python-001)

Dryer: 0 coppie toccate, 0 motivate, 143 non toccate, log 4d75f900b2ff

## Criteri di accettazione
1. La CI esegue `formal/gate.cjs --suite formal/suites/py-quality.json` dopo ts-quality; il lavoro `lint` ha `actions/setup-python` (3.11, come il lavoro test), installa ESLint e Ruff e controlla i file JS/TS e `.py` con chiamate separate di `lint.cjs check`. Il lavoro test non installa nulla.
2. GUIDA.md, CONSEGNA.md, ub-mode, correggi-lint, CHANGELOG.md, la decisione e `docs/confronto-formale.md` descrivono pytest, Ruff, `ruff-baseline.json`, `ruff-exceptions.json`, `lintPython`, `python` e la suite `py-quality` con le misure vere.
3. `previous-files.json` `sidebarHashes`: aggiunto l'hash sha256 della versione base (9e95fff) in coda per attempts.cjs, policy.cjs, policy.json, quality-receipt.cjs, lint.cjs, bail-runner.cjs, ub-quality.cjs, CONSEGNA.md e ub-mode/SKILL.md.
4. Questo handoff con riga Dryer e log.

## Log di azioni e motivi
- tests.yml: funzione bash `check_group` per evitare di ripetere il blocco; `|| true` solo sul grep dei file, non sul controllo lint. Motivo: mescolare JS/TS e Python dà uscita 2.
- Nessun test adattato, nessun codice toccato, niente commit.
- tests.yml: dopo `lint-tools.cjs install` il passo `lint-tools.cjs install ruff`, perché senza nome l'installazione vale solo ESLint.
- policy.cjs, policy.json e tests/policy.test.cjs spostati qui dalla fase 04: cambiano due costanti fuori dalle funzioni, il mutator misura tutto il file e servono test veloci.

## Problemi ESLint vecchi, non toccati
- d1dbd8adf99f9bb1 sonarjs/no-nested-assignment in .claude/routing/policy.cjs: codice preesistente fuori dalle righe modificate, da correggere con /correggi-lint.
- 6c6602d72224d43c sonarjs/no-nested-conditional in .claude/routing/policy.cjs: codice preesistente fuori dalle righe modificate, da correggere con /correggi-lint.
- 027a3d5e0c243bae sonarjs/single-char-in-character-classes in .claude/routing/policy.cjs: codice preesistente fuori dalle righe modificate, da correggere con /correggi-lint.
- 70e7cd750b062fb3 sonarjs/single-char-in-character-classes in .claude/routing/policy.cjs: codice preesistente fuori dalle righe modificate, da correggere con /correggi-lint.
- 793c07a4849d53c4 sonarjs/super-linear-regex in .claude/routing/policy.cjs: codice preesistente fuori dalle righe modificate, da correggere con /correggi-lint.
- ce905634d5cb36d8 sonarjs/no-nested-conditional in .claude/routing/policy.cjs: codice preesistente fuori dalle righe modificate, da correggere con /correggi-lint.
