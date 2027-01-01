import importlib.util
import json
import os
import socket
import struct
import sys
import tempfile
from unittest import mock

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('broker', sys.argv[1])
broker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(broker)


def invoke(request, settings, header=None):
    a, b = socket.socketpair()
    try:
        data = json.dumps(request).encode()
        a.sendall((header if header is not None else struct.pack('!I', len(data))) + data)
        a.shutdown(socket.SHUT_WR)
        return broker.handle(b, settings)
    finally:
        a.close()
        b.close()


with tempfile.TemporaryDirectory() as directory:
    broker.REPLAY = directory
    uid = os.geteuid()
    settings = {'orchestratorUid': uid, 'workerUid': uid + 1, 'workerGid': 1000, 'nodePath': '/unused'}
    request = {'root': '/project', 'reviewId': 'id', 'event': {'session_id': 's', 'tool_use_id': 'r'}, 'manifest': 'run.json', 'stageId': 'a'}
    with mock.patch.object(broker.subprocess, 'run', return_value=mock.Mock(returncode=0, stdout=b'{"digest":"' + b'a' * 64 + b'"}')) as child:
        try:
            invoke(request, {**settings, 'orchestratorUid': uid + 1})
            raise AssertionError('worker accepted')
        except PermissionError:
            pass
        assert child.call_count == 0
        assert invoke(request, settings) == {'digest': 'a' * 64}
        assert child.call_count == 1
        request['event']['altered'] = True
        try:
            invoke(request, settings)
            raise AssertionError('replay accepted')
        except FileExistsError:
            pass
        assert child.call_count == 1
        request['event']['tool_use_id'] = 'timeout'
        child.side_effect = broker.subprocess.TimeoutExpired('registrar', 35)
        try:
            invoke(request, settings)
            raise AssertionError('timeout accepted')
        except broker.subprocess.TimeoutExpired:
            pass
        child.side_effect = None
        try:
            invoke(request, settings)
            raise AssertionError('timed out request replay accepted')
        except FileExistsError:
            pass
        try:
            invoke(request, settings, struct.pack('!I', broker.LIMIT + 1))
            raise AssertionError('oversized frame accepted')
        except ValueError:
            pass
print('protocol: ok')
