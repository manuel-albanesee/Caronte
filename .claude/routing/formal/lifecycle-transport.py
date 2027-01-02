#!/usr/bin/python3
"""Experimental Linux peer-authenticated framing; not a lifecycle authority.

The caller must supply a protected endpoint and trusted configuration. A runner UID
only identifies a process principal, not the authenticity of the event it sends.
This module is deliberately not connected to grant transitions.
"""
import json
import socket
import struct

LIMIT = 16384
FIELDS = {'registration', 'grant', 'generation', 'revision', 'operation', 'phase', 'tool', 'path'}


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('duplicate key')
        result[key] = value
    return result


def _read(conn, size):
    chunks = []
    while size:
        chunk = conn.recv(size)
        if not chunk:
            raise ValueError('truncated frame')
        chunks.append(chunk)
        size -= len(chunk)
    return b''.join(chunks)


def receive_event(conn, runner_uid, worker_uid, orchestrator_uid):
    """Receive one bounded event from a distinct non-root runner principal.

    This checks transport provenance only. It does not validate any reference,
    ensure that a runner cannot be controlled by a worker, or authorize effects.
    Caller must set a finite socket timeout and handle all failures as denial.
    """
    uids = (runner_uid, worker_uid, orchestrator_uid)
    if any(type(uid) is not int or uid <= 0 for uid in uids) or len(set(uids)) != 3:
        raise ValueError('principals must be distinct non-root UIDs')
    _, uid, _ = struct.unpack('3i', conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize('3i')))
    if uid != runner_uid:
        raise PermissionError('unauthorized peer')
    length = struct.unpack('!I', _read(conn, 4))[0]
    if not 0 < length <= LIMIT:
        raise ValueError('invalid length')
    event = json.loads(_read(conn, length), object_pairs_hook=_unique)
    if not isinstance(event, dict) or set(event) != FIELDS:
        raise ValueError('invalid event fields')
    if any(not isinstance(event[k], str) or not event[k] or len(event[k]) > 4096 for k in FIELDS):
        raise ValueError('invalid event value')
    if event['phase'] not in ('begin', 'complete'):
        raise ValueError('invalid phase')
    return event
