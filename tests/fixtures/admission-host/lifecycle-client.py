import json
import socket
import struct
import sys

body = json.dumps(json.loads(sys.argv[1])).encode()
try:
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
        conn.settimeout(5)
        conn.connect('/work/host/lifecycle.sock')
        conn.sendall(struct.pack('!I', len(body)) + body)
        def read(size):
            data = b''
            while len(data) < size:
                chunk = conn.recv(size - len(data))
                if not chunk:
                    raise ValueError('truncated response')
                data += chunk
            return data
        size = struct.unpack('!I', read(4))[0]
        if not 0 < size <= 4096:
            raise ValueError('invalid response')
        print(json.dumps(json.loads(read(size))))
except (OSError, ValueError):
    print('{"ok":false}')
