# M01.01.04 · Task ausiliari e criterio di uscita

Il piano ICM non autorizza task senza stage: auxiliaryTask. Il test del gate distingue questo errore da duplicateStage e manifestDependency prima di invocare il solver. 38 test passati, nessuno saltato; inclusi i casi con Z3 reale.

Revisione di partenza: 264e9ab79052aff92a5a730f50f2ba42c0680191. Il codice era già presente alla revisione di partenza; la verifica del gate è stata aggiunta in questa microfase.
