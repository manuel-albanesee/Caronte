# Handoff 07_cli_b

File toccato: isolate-cli.cjs (nessun test aggiunto: rami gia coperti da C2/C3/C3b, fase25, test di enable/run).

Estrazioni (CC stimata):
- insecureBinaryReason (~7): binaryChain, entryReason, untrustedOwner, writableByOthers.
- runProbe (~6): probeSuccess, probeFailure.
- ctxOf (~3): ctxIo, ctxModule, ctxHost (~6).
- parseFlags (~6): applyFlag, applyValuedFlag.
- main (~4): showHelp, runCommand.
- readSettings (~3): isPlainObject, parseSettingsText, checkSettingsShape.

Messaggi, codici di uscita e interfaccia (platform/statSync/getuid) invariati.
