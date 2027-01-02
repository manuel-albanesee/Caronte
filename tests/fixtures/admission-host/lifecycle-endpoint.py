"""Fixture only: peer authentication followed by an unprivileged host transition."""
import importlib.util
import json
import os
import socket
import struct
import subprocess
import sys

sys.dont_write_bytecode = True
runtime = '/etc/caronte/formal/runtime'
spec = importlib.util.spec_from_file_location('transport', runtime + '/.claude/routing/formal/lifecycle-transport.py')
transport = importlib.util.module_from_spec(spec)
spec.loader.exec_module(transport)
endpoint = '/work/host/lifecycle.sock'
if os.geteuid() != 1001 or os.path.lexists(endpoint):
    raise SystemExit('unexpected identity or endpoint')
server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
server.bind(endpoint)
os.chmod(endpoint, 0o666)
server.listen(8)
with open('/work/host/lifecycle.ready', 'w', encoding='utf8') as ready:
    ready.write('ready')
try:
    while True:
        conn, _ = server.accept()
        with conn:
            conn.settimeout(5)
            try:
                event = transport.receive_event(conn, 1002, 1000, 1001)
                result = subprocess.run(['/usr/local/bin/node', runtime + '/fixture-lifecycle-transition.cjs'],
                                        input=json.dumps(event).encode(), stdout=subprocess.PIPE,
                                        stderr=subprocess.DEVNULL, timeout=20,
                                        env={'PATH': '/usr/bin:/bin', 'HOME': '/work/home-orchestrator'}, check=False)
                response = json.loads(result.stdout) if result.returncode == 0 else {'ok': False}
            except (OSError, ValueError, TypeError, RecursionError, struct.error, subprocess.SubprocessError):
                response = {'ok': False}
            data = json.dumps(response).encode()
            try:
                conn.sendall(struct.pack('!I', len(data)) + data)
            except OSError:
                pass
finally:
    server.close()
    os.unlink(endpoint)
