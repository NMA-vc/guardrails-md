"""Offline verifier for GUARDRAILS.md 0.4. No Node runtime, Docker or private keys."""
import argparse
import hashlib
import json
import re
import sys
import time
from datetime import datetime
from pathlib import Path
import yaml
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

HEX = r'[0-9a-f]{64}'
UUID = r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
CONTROLS = dict(runtime='runsc', network='none', ipc='none', user='65532:65532',
                privileged=False, readOnly=True, capDrop=['ALL'], capAdd=[], mounts=[],
                noNewPrivileges=True, pids=32, memory=268435456, privatePid=True, devices=[],
                entry=['/usr/bin/python3', '-ISB', '/worker.py'])


def require(condition):
    if not condition:
        raise ValueError('inconsistent evidence')


def unique(pairs):
    require(len(pairs) == len(dict(pairs)))
    return dict(pairs)


def parse(text):
    return json.loads(text, object_pairs_hook=unique)


def canonical(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read(path):
    with open(path, 'rb') as f:
        data = f.read(1048577)
    require(len(data) <= 1048576)
    return data


def verify_key(public, signature, message):
    require(re.fullmatch(HEX, public) and re.fullmatch('[a-f0-9]{128}', signature))
    Ed25519PublicKey.from_public_bytes(bytes.fromhex(public)).verify(bytes.fromhex(signature), message)


def reede_hash(r):
    parts = [r['tenant_id'], r['task_id'], r['payload_summary'], str(r['credits_spent']),
             str(r['tokens_used']), str(r['reservation_credits']), r['prev_hash'] or '',
             str(r['sequence_no']), r['timestamp'], r.get('subject_id') or '', r['signer_key_id']]
    return sha(b''.join((format(len(b), 'x') + ':').encode() + b for b in map(str.encode, parts)))


def match(pattern, resource):
    states = {0}
    parts = resource.split('/')
    for piece in pattern.split('/'):
        if piece == '**':
            if states:
                states = set(range(min(states), len(parts) + 1))
        else:
            regex = '.*'.join(re.escape(p) for p in piece.split('*'))
            states = {i+1 for i in states if i < len(parts) and re.fullmatch(regex, parts[i])}
    return len(parts) in states


def allowed(p, action, resource, attributes):
    effects = set()
    for rule in p['rules']:
        if rule['action'] != action or not any(match(g, resource) for g in rule.get('resources', ['**'])):
            continue
        meets = True
        for key, expected in rule.get('where', {}).items():
            actual = attributes[key]
            if isinstance(expected, dict):
                require(type(actual) is int and set(expected) == {'gt'})
                meets &= actual > expected['gt']
            else:
                require(type(actual) is type(expected))
                meets &= actual == expected
        if meets:
            effects.add(rule['effect'])
    require(effects == {'allow'})


def delegation(p, req):
    lineage = req['lineage']
    d = p['delegation']
    require(1 <= len(lineage) <= min(d['max_agents'], d['max_depth'] + 1))
    require(d['inherit_guardrails'] is True and d['allow_privilege_escalation'] is False)
    if len(lineage) > 1:
        require(d['enabled'] is True)
        allowed(p, 'agent.spawn', 'guardrails/delegate', {})
    parent = {'delegate', 'compute', 'report'}
    seen = set()
    for node in lineage:
        require(re.fullmatch(UUID, node['task']) and node['task'] not in seen)
        seen.add(node['task'])
        require('delegate' in parent)
        rights = set(node['rights'])
        require(0 < len(rights) == len(node['rights']) and rights <= parent and rights <= set(node['granted']))
        parent = rights
    require('compute' in parent and lineage[-1]['task'] == req['task'])
    allowed(p, 'compute.run', 'guardrails/compute', dict(isolation='gvisor-seccomp-v1',
            network=False, filesystem=False, subprocesses=False))


def verify(policy_bytes, envelope, chain, trust, checkpoint, supplied_input=None, supplied_output=None):
    keys = [trust[k] for k in ('policyKey', 'receiptKey', 'witnessKey')]
    require(len(set(keys)) == 3 and not set(keys).intersection(trust['revoked']))
    require(envelope['signer'] == keys[0])
    body = envelope['body']
    verify_key(keys[0], envelope['signature'], canonical(body))
    require(body['format'] == 'guardrails-policy-v4' and sha(policy_bytes) == trust['digest'])
    for k in ['tenant', 'agent', 'spec', 'revision', 'image', 'digest']:
        require(canonical(body[k]) == canonical(trust[k]))
    require(re.fullmatch('sha256:' + HEX, trust['image']))
    require(type(body['revision']) is int and body['revision'] > 0)
    header = re.match(r'^---\n(.*?)\n---(?:\n|$)', policy_bytes.decode('utf-8-sig').replace('\r\n', '\n'), re.S)
    policy = yaml.safe_load(header[1])
    require(policy['guardrails'] == '0.4' and sha(canonical(policy)) == body['parsed'])
    require(policy['isolation'] == dict(filesystem='private', memory='private', network='none', credentials='none'))
    require(checkpoint['tenant'] == trust['tenant'] and re.fullmatch(UUID, checkpoint['task']))
    require(checkpoint['count'] == len(chain) == 2 and re.fullmatch(HEX, checkpoint['attempt']))
    previous = None
    stamps, summaries = [], []
    for i, receipt in enumerate(chain, 1):
        require(set(receipt) == {'tenant_id','task_id','format','sequence_no','prev_hash','timestamp',
              'credits_spent','tokens_used','reservation_credits','payload_summary','signer_key_id',
              'tsa_token','content_hash','signature'})
        require(receipt['format'] == 'reede-v2' and receipt['tsa_token'] is None)
        require(receipt['sequence_no'] == i and receipt['prev_hash'] == previous)
        require(receipt['tenant_id'] == trust['tenant'] and receipt['task_id'] == checkpoint['task'])
        for amount in ['credits_spent','tokens_used','reservation_credits']:
            require(type(receipt[amount]) is int and receipt[amount] == 0)
        require(receipt['signer_key_id'] == sha(bytes.fromhex(keys[1]))[:16])
        previous = reede_hash(receipt)
        require(receipt['content_hash'] == previous)
        verify_key(keys[1], receipt['signature'], previous.encode())
        stamp = receipt['timestamp']
        require(re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}000Z', stamp))
        stamps.append(round(datetime.fromisoformat(stamp.replace('Z','+00:00')).timestamp()*1000))
        summary = parse(receipt['payload_summary'])
        require(canonical(summary) == receipt['payload_summary'].encode())
        require(summary['attempt'] == checkpoint['attempt'] and summary['policy'] == sha(canonical(envelope)))
        require(summary['format'] == 'guardrails-execution-v4')
        summaries.append(summary)
    require(previous == checkpoint['head'])
    start, end = summaries
    require(start['status'] == 'admitted' and end['status'] == checkpoint['status'])
    require(end['status'] in ('released', 'stopped'))
    req = start['request']
    require(req['task'] == checkpoint['task'] and req['tenant'] == trust['tenant'])
    require(req['attempt'] == checkpoint['attempt'] and req['policy'] == start['policy'])
    require(re.fullmatch(UUID, req['nonce']) and re.fullmatch(HEX, req['input']))
    delegation(policy, req)
    witness = start['observed']['body']
    verify_key(keys[2], start['observed']['signature'], canonical(witness))
    require(witness['format']=='guardrails-witness-v4' and witness['challenge']==sha(canonical(req)))
    require(re.fullmatch(HEX,witness['container']) and witness['image']==trust['image'])
    require(witness['name']==req['name'] and re.fullmatch('guardrails-'+UUID,req['name']))
    require(canonical(witness['controls'])==canonical(CONTROLS))
    require(body['from'] <= witness['checked'] <= stamps[0] <= stamps[1] < body['until'])
    require(stamps[0]-witness['checked'] < 5000 and stamps[1] <= time.time_ns()//1000000+5000)
    if supplied_input is not None:
        require(req['input'] == sha(supplied_input))
    if end['status']=='released':
        require(re.fullmatch(HEX, end['output']))
        if supplied_output is not None:
            require(sha(supplied_output) == end['output'])
    else:
        require('output' not in end and supplied_output is None)
    return dict(verified=True, outcome=end['status'], task=req['task'], head=previous,
                input_checked=supplied_input is not None, output_checked=supplied_output is not None,
                scope='signed policy, reported lineage, Docker configuration and receipt chain')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    for arg in ('policy','signature','chain','trust','checkpoint','input','output'):
        parser.add_argument('--'+arg, required=arg not in ('input','output'))
    args = parser.parse_args()
    try:
        print(json.dumps(verify(read(args.policy),parse(read(args.signature)),parse(read(args.chain)),
              parse(read(args.trust)),parse(read(args.checkpoint)),
              read(args.input) if args.input else None, read(args.output) if args.output else None)))
    except Exception:
        print('{"verified":false}',file=sys.stderr)
        sys.exit(1)
