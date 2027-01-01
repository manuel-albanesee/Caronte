# M01.01.01 · Indicizzazione pura

indexStages in .claude/routing/formal/plan.cjs costruisce una mappa stage → task senza accesso a disco o processi; validatePlan precede la chiamata nel gate.

Revisione di partenza: 264e9ab79052aff92a5a730f50f2ba42c0680191. Il codice era già presente alla revisione di partenza; la verifica del gate è stata aggiunta in questa microfase.
