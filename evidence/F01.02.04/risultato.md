# F01.02.04

La regola e l’esempio preesistenti determinano l’interpretazione inclusiva. L’host crea uno snapshot identificato da SHA-256 e avvia il generatore in bwrap con mount in sola lettura, output separato e capability rimosse. Il generatore legge lo snapshot, emette il predicato e non può modificarlo. Il digest è ricontrollato. Nessuna approvazione implicita del modello.

Limiti: l’host non è un fornitore di identità esterno; deve proteggere sorgenti e snapshot. Isolamento di rete non disponibile in questo ambiente. La prova non attesta correttezza generale del codice generato né isolamento totale.
