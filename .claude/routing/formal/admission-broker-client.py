#!/usr/bin/python3
"""One bounded request to the fixed, administrator-owned local broker."""
import json
import socket
import struct
import sys

LIMIT = 65536


def receive(sock, length):
    chunks = b''
    while len(chunks) < length:
        part = sock.recv(length - len(chunks))
        if not part:
            raise ValueError('truncated')
        chunks += part
    return chunks


try:
    data = sys.stdin.buffer.read(LIMIT + 1)
    if not data or len(data) > LIMIT:
        raise ValueError('invalid length')
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
        conn.settimeout(40)
        conn.connect('/etc/caronte/formal/admission.sock')
        conn.sendall(struct.pack('!I', len(data)) + data)
        length = struct.unpack('!I', receive(conn, 4))[0]
        if not 0 < length <= 4096:
            raise ValueError('invalid response')
        response = json.loads(receive(conn, length))
        if set(response) != {'digest'} or not isinstance(response['digest'], str) or len(response['digest']) != 64:
            raise ValueError('broker denied')
        sys.stdout.write(json.dumps(response, separators=(',', ':')))
except (OSError, ValueError, TypeError, RecursionError, struct.error):
    sys.stderr.write('Broker host non disponibile.\n')
    sys.exit(1)
