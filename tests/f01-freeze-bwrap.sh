#!/bin/sh
set -eu
# Il generatore dimostrativo vede il catalogo approvato solo in lettura.
file="$PWD/formal/synthesis/requirements.json"
before=$(sha256sum "$file" | cut -d ' ' -f 1)
bwrap --ro-bind / / --cap-drop ALL --unshare-user -- /bin/sh -c '
  if printf altered > "$1" 2>/dev/null; then exit 1; fi
  test -r "$1"
' sh "$file" 2>/dev/null
after=$(sha256sum "$file" | cut -d ' ' -f 1)
test "$before" = "$after"
printf '%s\n' 'bwrap: scrittura negata; contenuto invariato; capability rimosse'
