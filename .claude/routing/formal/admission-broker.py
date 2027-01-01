#!/usr/bin/python3
"""Linux host broker. Install as root with a protected configuration and runtime."""
import hashlib
import json
import os
import socket
import stat
import struct
import subprocess
import sys

BASE = '/etc/caronte/formal'
RUNTIME = BASE + '/runtime'
SOCKET = BASE + '/admission.sock'
CONFIG = BASE + '/admission-broker.json'
REPLAY = BASE + '/admission-replay'
REGISTER = RUNTIME + '/.claude/routing/formal/admission-register.cjs'
LIMIT = 65536


def trusted(path):
    if not os.path.isabs(path):
        return False
    current = '/'
    for component in ['', *[x for x in path.split('/') if x]]:
        if component:
            current = os.path.join(current, component)
        st = os.lstat(current)
        if stat.S_ISLNK(st.st_mode) or st.st_uid != 0 or st.st_mode & 0o022:
            return False
    return True


def no_duplicates(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('duplicate key')
        result[key] = value
    return result


def decode(data):
    return json.loads(data, object_pairs_hook=no_duplicates)


def receive(conn, length):
    data = b''
    while len(data) < length:
        chunk = conn.recv(length - len(data))
        if not chunk:
            raise ValueError('truncated')
        data += chunk
    return data


def config():
    if os.geteuid() != 0 or not all(trusted(p) for p in (BASE, CONFIG, REPLAY, REGISTER, os.path.realpath(__file__))):
        raise ValueError('untrusted installation')
    if os.path.realpath(__file__) != RUNTIME + '/.claude/routing/formal/admission-broker.py':
        raise ValueError('unexpected runtime')
    with open(CONFIG, 'rb') as handle:
        raw = handle.read(4097)
    if len(raw) > 4096:
        raise ValueError('configuration too large')
    value = decode(raw)
    if set(value) != {'orchestratorUid', 'workerUid', 'workerGid', 'nodePath'}:
        raise ValueError('invalid configuration')
    if any(not isinstance(value[k], int) or isinstance(value[k], bool) or value[k] <= 0 for k in ('orchestratorUid', 'workerUid', 'workerGid')):
        raise ValueError('invalid identity')
    if not isinstance(value['nodePath'], str) or not trusted(value['nodePath']):
        raise ValueError('untrusted node')
    if value['orchestratorUid'] == value['workerUid']:
        raise ValueError('identities must differ')
    return value


def handle(conn, settings):
    _, uid, _ = struct.unpack('3i', conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize('3i')))
    if uid != settings['orchestratorUid']:
        raise PermissionError('unauthorized peer')
    length = struct.unpack('!I', receive(conn, 4))[0]
    if length == 0 or length > LIMIT:
        raise ValueError('invalid length')
    request = decode(receive(conn, length))
    if not isinstance(request, dict) or set(request) != {'root', 'reviewId', 'event', 'manifest', 'stageId'}:
        raise ValueError('invalid request')
    if any(not isinstance(request[k], str) or not request[k] or len(request[k]) > 4096 for k in ('root', 'reviewId', 'manifest', 'stageId')):
        raise ValueError('invalid reference')
    event = request['event']
    if not isinstance(event, dict) or not all(isinstance(event.get(k), str) and 0 < len(event[k]) <= 128 for k in ('session_id', 'tool_use_id')):
        raise ValueError('invalid event')
    nonce = json.dumps([event['session_id'], event['tool_use_id']], ensure_ascii=True, separators=(',', ':')).encode()
    name = hashlib.sha256(nonce).hexdigest()
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW
    fd = os.open(os.path.join(REPLAY, name), flags, 0o600)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    dfd = os.open(REPLAY, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(dfd)
    finally:
        os.close(dfd)
    payload = json.dumps({'request': request, 'workerUid': settings['workerUid'], 'workerGid': settings['workerGid']}, separators=(',', ':')).encode()
    result = subprocess.run([settings['nodePath'], REGISTER], input=payload, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            timeout=35, env={'PATH': '/usr/bin:/bin', 'HOME': '/nonexistent'}, check=False)
    if result.returncode != 0 or len(result.stdout) > 16384:
        raise ValueError('registration failed')
    response = decode(result.stdout)
    if not isinstance(response, dict) or set(response) != {'digest'} or not isinstance(response['digest'], str) or len(response['digest']) != 64:
        raise ValueError('invalid response')
    return response


def serve():
    settings = config()
    # Never unlink a pre-existing endpoint: an administrator must inspect it.
    if os.path.lexists(SOCKET):
        raise ValueError('socket already exists')
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(SOCKET)
    os.chmod(SOCKET, 0o666)  # SO_PEERCRED is authoritative, not the socket mode.
    server.listen(8)
    try:
        while True:
            conn, _ = server.accept()
            with conn:
                conn.settimeout(40)
                try:
                    response = handle(conn, settings)
                except (OSError, ValueError, TypeError, RecursionError, struct.error, subprocess.SubprocessError):
                    response = {'error': 'FV_ADMISSION_BROKER_DENIED'}
                body = json.dumps(response, separators=(',', ':')).encode()
                try:
                    conn.sendall(struct.pack('!I', len(body)) + body)
                except OSError:
                    sys.stderr.write('Risposta broker non consegnata.\n')
    finally:
        server.close()
        os.unlink(SOCKET)


if __name__ == '__main__':
    try:
        serve()
    except (OSError, ValueError, TypeError, RecursionError, struct.error, subprocess.SubprocessError):
        sys.stderr.write('Broker host non disponibile.\n')
        sys.exit(1)
