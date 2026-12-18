# Handoff 03_iso_b

Refactor di isolation.cjs senza cambi di comportamento:
- validateNetAllow: netHostProblem, validateNetEntry, netAllowShapeProblem
- validateRelPath: tabelle REL_PATH_RULES / REL_PART_RULES, firstViolation
- sandlockPathProblem: SANDLOCK_PATH_RULES, isHomePath, existingDirProblem
- verifyScope: diffEntries, entryChanged
- minimalEnv: assertNoForbiddenExtra, copyAllowedEnv, systemEnvVars
- run: specIsComplete, preRunBlock

Aggiunti in tests/isolation.test.cjs due test di caratterizzazione (validateRelPath, validateNetAllow).
