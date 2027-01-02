#!/bin/sh
set -eu
workspace=$(mktemp -d)
trap 'rm -rf "$workspace"' EXIT
mkdir -p "$workspace/host" "$workspace/work"
cp .claude/routing/formal/effects.cjs "$workspace/host/guard.cjs"
cp ../formal-tools-dedicated/z3-4.13.3/bin/z3 "$workspace/host/z3"
node -e 'process.stdout.write(JSON.stringify(require("./.claude/routing/formal/config.cjs").installPolicy()))' > "$workspace/host/policy.json"
pre=$(sha256sum "$workspace/host/guard.cjs" "$workspace/host/policy.json" "$workspace/host/z3" | awk '{print $1}')
bwrap --unshare-user --unshare-pid --die-with-parent --cap-drop ALL --ro-bind / / --bind "$workspace/work" "$workspace/work" --proc /proc --dev /dev /bin/sh -eu -c '
  host=$1; work=$2
  id
  capsh --print | head -2
  for file in "$host/guard.cjs" "$host/policy.json" "$host/z3"; do
    if printf x >> "$file" 2>/dev/null; then echo "ERROR: host write succeeded"; exit 1; else echo "host write denied"; fi
  done
  if chmod u+w "$host/guard.cjs" 2>/dev/null; then echo "ERROR: chmod succeeded"; exit 1; else echo "host chmod denied"; fi
  if mount -o remount,rw "$host" 2>/dev/null; then echo "ERROR: remount succeeded"; exit 1; else echo "remount denied"; fi
  printf ok > "$work/result"
  test "$(cat "$work/result")" = ok
  echo "workspace write succeeded"
' sandbox "$workspace/host" "$workspace/work"
post=$(sha256sum "$workspace/host/guard.cjs" "$workspace/host/policy.json" "$workspace/host/z3" | awk '{print $1}')
[ "$pre" = "$post" ]
echo 'host hashes unchanged'
