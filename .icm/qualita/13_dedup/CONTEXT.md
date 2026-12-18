# 13_dedup — eliminare il duplicato pathAllowed/inAllow

dryer (ub-mode) segnala score 1.00 tra pathAllowed (isolated-delivery.cjs) e inAllow (isolation.cjs): stessa funzione. Esporta inAllow da isolation.cjs e usala in isolated-delivery.cjs (che gia importa isolation.cjs come iso), rimuovendo pathAllowed. Comportamento invariato; nessun nuovo test richiesto oltre a quelli esistenti (aggiungi un test di caratterizzazione di inAllow in tests/mutants-iso.test.cjs solo se manca: allow vuoto/assente = true, prefisso con slash finale, uguaglianza esatta, prefisso parziale non conta).
