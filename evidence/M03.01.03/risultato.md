# M03.01.03

Registrazione amministrativa sperimentale: runtime e directory del registro controllati root-owned e non scrivibili da gruppo/altri; il builder viene eseguito con UID e GID non privilegiati, gruppi supplementari rimossi. Scrittura atomica con file leggibile dal worker. Il test container per UID separati è predisposto, ma non eseguito: Docker non disponibile. Windows resta negato e ACL non verificate. Il chiamante amministrativo deve autenticare la richiesta; tale canale non è implementato.
