# Handoff 04_pinning_solo_settings

- C1: il pin sandlock si legge solo da settings.local.json (settingFor ignora opts.env e process.env). Test C1 in tests/isolated-delivery.test.cjs.
- C2: enable usa una sola istanza adapter, scrive adapter.sha256 e dopo la scrittura ricalcola lo sha del file; se differisce, binario-alterato, settings ripristinati, exit 78. Test C2 in tests/isolate-cli.test.cjs.
- C3: su POSIX proprietario del binario e di tutti gli antenati deve essere root o l'uid corrente, e nessuno scrivibile da gruppo/altri. stat/uid iniettabili. Test C3 con stat simulato.
- Taskkill: percorso derivato dall'unita di node.exe + Windows\System32; SystemRoot dell'ambiente ignorato. Test C4 (solo win32).
- Sha ricalcolato nel probe e subito prima di ogni spawn. Test C5.

Limiti: TOCTOU residuo tra il ricalcolo dello sha e l'exec; chi puo scrivere il binario in quella finestra puo sostituirlo. Non eliminabile senza exec da fd (fexecve), dichiarato nel commento in isolation.cjs. I controlli POSIX sono verificati solo con stat simulato; nessun sandlock reale provato su Windows.
