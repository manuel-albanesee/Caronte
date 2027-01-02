import importlib.util
import json
import os
import socket
import struct
import sys
import tempfile

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('lifecycle', sys.argv[1])
transport = importlib.util.module_from_spec(spec)
spec.loader.exec_module(transport)
event = dict(registration='registration', grant='grant', generation='1', revision='1', operation='op', phase='begin', tool='write', path='src/a')


def frame(value):
    body = json.dumps(value).encode()
    return struct.pack('!I', len(body)) + body


def local(data, uid=None, other=None):
    a, b = socket.socketpair()
    try:
        a.sendall(data)
        a.shutdown(socket.SHUT_WR)
        return transport.receive_event(b, os.getuid() if uid is None else uid,
                                       os.getuid() + 1 if other is None else other, os.getuid() + 2)
    finally:
        a.close()
        b.close()


def denied(fn, error):
    try:
        fn()
    except error:
        return
    raise AssertionError('request unexpectedly accepted')


if os.getuid() != 0:
    assert local(frame(event)) == event
    denied(lambda: local(frame(event), uid=os.getuid() + 3), PermissionError)
    denied(lambda: local(frame(event), other=os.getuid()), ValueError)
    denied(lambda: local(struct.pack('!I', transport.LIMIT + 1)), ValueError)
    denied(lambda: local(struct.pack('!I', 20) + b'{}'), ValueError)
    bad = b'{"phase":"begin","phase":"complete"}'
    denied(lambda: local(struct.pack('!I', len(bad)) + bad), ValueError)
    print('local-peer: ok')
else:
    # Connect after dropping privileges: socketpair credentials are fixed at creation.
    with tempfile.TemporaryDirectory() as directory:
        os.chmod(directory, 0o777)
        endpoint = os.path.join(directory, 'socket')
        server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        server.bind(endpoint)
        os.chmod(endpoint, 0o666)
        server.listen(4)
        for uid in (2001, 2002, 2003):
            child = os.fork()
            if child == 0:
                try:
                    server.close()
                    os.setgroups([])
                    os.setgid(uid)
                    os.setuid(uid)
                    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
                        conn.connect(endpoint)
                        conn.settimeout(3)
                        if uid == 2001:
                            conn.sendall(frame(event))
                        elif conn.recv(1) != b'':
                            raise ValueError('denied peer received unexpected data')
                    os._exit(0)
                except (OSError, ValueError) as error:
                    print(f'child uid {uid}: {type(error).__name__}: {error}', file=sys.stderr, flush=True)
                    os._exit(1)
            conn, _ = server.accept()
            with conn:
                conn.settimeout(3)
                if uid == 2001:
                    assert transport.receive_event(conn, 2001, 2002, 2003) == event
                else:
                    try:
                        transport.receive_event(conn, 2001, 2002, 2003)
                    except PermissionError:
                        pass
                    else:
                        raise AssertionError(f'uid {uid} unexpectedly accepted')
            _, status = os.waitpid(child, 0)
            exit_code = os.waitstatus_to_exitcode(status)
            assert exit_code == 0, f'child uid {uid} exited {exit_code} (wait status {status})'
        server.close()
    print('separate-uid: ok')
