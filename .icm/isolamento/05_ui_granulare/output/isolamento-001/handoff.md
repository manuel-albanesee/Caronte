# Handoff 05_ui_granulare

## Cosa e' stato fatto
- `tools/mxc-probe/Program.cs`: aggiunte N10, N11-{Container,Atoms,Handles,Desktop}, N12-{...}, P1/P1d (powershell.exe), P2/P2d (pwsh.exe se nel PATH). `Variant` accetta un controllo alternativo per PowerShell (file esterno, variabile, rete loopback).
- `tests/mxc-probe.test.cjs`: la matrice va in `05_ui_granulare/.../matrix.json`; le varianti N*/P* sono registrate senza asserire l'esito; per ogni variante che parte (`-check` con exit 0) si asseriscono negazioni di file esterno, variabile, rete e 0 hit sul listener.
- `docs/Caronte_Evidenze_P1_MXC.md`: sezione fase 05 con campi `UiPolicy` e fonte.

## Non eseguito (PSEC assente, build 22631)
Tutte le varianti N10-N12 e P1/P2: il backend non e' supportato, il test salta con motivo. Verificato solo: `dotnet build` riuscito (eseguito dal test) e test mirato con skip motivato. Nessuna evidenza nuova sul comportamento.

## Campi UiPolicy (reflection SDK 1.2.0 + README)
UiPolicy: Disable (default true), Clipboard {None,Read,Write,All} (None), AllowInputInjection (false). ProcessContainerUiPolicy: Isolation {Desktop,Handles,Atoms,Container} (Container), DesktopSystemControl (false), SystemSettings {All,Parameters,Display,None} (None), Ime (false). Semantica dei valori non documentata: non verificata.

## Decisione raccomandata
Non adottare ancora. Eseguire il test sull'host 26200. Adottare N10 (o la variante N11/N12 piu' restrittiva che fa partire Node con controlli negativi verdi) solo se i check reggono; in assenza di evidenza resta N9 come ipotesi, con il compromesso di sicurezza gia' descritto.

## Rischi residui
- Clipboard e input injection non misurati: i default dichiarati sono letti dall'SDK, non provati sull'host.
- N11/N12 sostituiscono `Containment` con `ProcessContainer`; filesystem/rete su `ContainerRequest` potrebbero non essere equivalenti a N1: confronto da verificare.
- La regex di test accetta anche id come `N8-paths` (nessun effetto, senza exitCode).
- P2 dipende da `pwsh.exe` nel PATH.
