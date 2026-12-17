"""Independent, fixed-profile Docker inspection. Caller supplies a name and a nonce-bound digest."""
import json
import re
import subprocess
import sys
import time
from pathlib import Path
from cryptography.hazmat.primitives.serialization import load_pem_private_key


def require(condition):
    if not condition:
        raise ValueError("unapproved runtime")


def inspect(name):
    require(re.fullmatch(r'guardrails-[a-f0-9-]{36}', name))
    raw = subprocess.check_output(
        ['/usr/local/bin/docker', 'container', 'inspect', name], timeout=2,
        env={'PATH': '/usr/local/bin:/usr/bin:/bin', 'DOCKER_CONFIG': '/var/empty/guardrails'})
    row, = json.loads(raw)
    host = row['HostConfig']
    config = row['Config']
    require(row['Name'] == '/' + name and row['State']['Running'] is True)
    require(not host['Binds'] and not host['VolumesFrom'] and not host['DeviceRequests'])
    require(host['SecurityOpt'] == ['no-new-privileges'] and host['UTSMode'] != 'host')
    require(all(v.startswith('PATH=') for v in config['Env']))
    controls = {
        'runtime': host['Runtime'], 'network': host['NetworkMode'], 'ipc': host['IpcMode'],
        'user': config['User'], 'privileged': host['Privileged'], 'readOnly': host['ReadonlyRootfs'],
        'capDrop': host['CapDrop'], 'capAdd': host['CapAdd'] or [], 'mounts': row['Mounts'],
        'noNewPrivileges': True, 'pids': host['PidsLimit'], 'memory': host['Memory'],
        'privatePid': host['PidMode'] in ('', 'private'), 'devices': host['Devices'] or [],
        'entry': [row['Path'], *row['Args']]
    }
    require(controls == {
        'runtime': 'runsc', 'network': 'none', 'ipc': 'none', 'user': '65532:65532',
        'privileged': False, 'readOnly': True, 'capDrop': ['ALL'], 'capAdd': [],
        'mounts': [], 'noNewPrivileges': True, 'pids': 32, 'memory': 268435456,
        'privatePid': True, 'devices': [], 'entry': ['/usr/bin/python3', '-ISB', '/worker.py']
    })
    return row['Id'], row['Image'], controls


if __name__ == '__main__':
    name, challenge, keyfile = sys.argv[1:]
    require(re.fullmatch('[a-f0-9]{64}', challenge))
    identifier, image, controls = inspect(name)
    body = dict(format='guardrails-witness-v4', name=name, challenge=challenge, container=identifier,
                image=image, checked=time.time_ns() // 1000000, controls=controls)
    key = load_pem_private_key(Path(keyfile).read_bytes(), password=None)
    signature = key.sign(json.dumps(body, separators=(',', ':'), sort_keys=True).encode())
    print(json.dumps(dict(body=body, signature=signature.hex())))
