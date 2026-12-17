"""Portable offline regression suite. No network, runtime access or private test files."""
import unittest
from pathlib import Path
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from verification.verify import verify, read, parse, reede_hash, sha, canonical, delegation, yaml


class ProofTests(unittest.TestCase):
    def setUp(self):
        directory = Path(__file__).parent / 'sample'
        def json_file(name):
            return parse(read(directory / (name + '.json')))
        self.args = dict(policy_bytes=read(directory/'GUARDRAILS.md'),
                         envelope=json_file('policy.sig'), chain=json_file('chain'),
                         trust=json_file('trust'), checkpoint=json_file('checkpoint'),
                         supplied_input=read(directory/'input.json'), supplied_output=b'42')

    def reject(self):
        with self.assertRaises((ValueError, InvalidSignature, KeyError)):
            verify(**self.args)

    def test_sample(self):
        self.assertEqual(verify(**self.args)['outcome'], 'released')

    def test_policy_substitution(self):
        self.args['policy_bytes'] += b' '
        self.reject()

    def test_truncated(self):
        self.args['chain'].pop()
        self.reject()

    def test_reordered(self):
        self.args['chain'].reverse()
        self.reject()

    def test_wrong_checkpoint(self):
        self.args['checkpoint']['head'] = '0'*64
        self.reject()

    def test_wrong_tenant(self):
        self.args['trust']['tenant'] = 'another'
        self.reject()

    def test_revoked_authority(self):
        self.args['trust']['revoked'] = [self.args['trust']['policyKey']]
        self.reject()

    def test_swapped_output(self):
        self.args['supplied_output'] = b'43'
        self.reject()

    def test_swapped_input(self):
        self.args['supplied_input'] += b' '
        self.reject()

    def test_changed_signature(self):
        self.args['chain'][1]['signature'] = '0'*128
        self.reject()

    def test_duplicate_keys(self):
        with self.assertRaises(ValueError):
            parse('{"status":"stopped","status":"released"}')

    def test_policy_replay_rejects_restored_right(self):
        policy = yaml.safe_load(self.args['policy_bytes'].decode().split('---')[1])
        request = parse(self.args['chain'][0]['payload_summary'])['request']
        request['lineage'][0]['rights'].remove('compute')
        with self.assertRaises(ValueError):
            delegation(policy, request)

    def test_even_receipt_signer_cannot_substitute_controls(self):
        # Issue a valid chain with a fresh receipt key and matching checkpoint.
        # Alter the independent observation without access to the witness key.
        key = Ed25519PrivateKey.generate()
        raw = key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
        self.args['trust']['receiptKey'] = raw.hex()
        previous = None
        for i, receipt in enumerate(self.args['chain']):
            receipt['signer_key_id'] = sha(raw)[:16]
            receipt['prev_hash'] = previous
            if i == 0:
                summary = parse(receipt['payload_summary'])
                summary['observed']['body']['container'] = 'a'*64
                receipt['payload_summary'] = canonical(summary).decode()
            previous = reede_hash(receipt)
            receipt['content_hash'] = previous
            receipt['signature'] = key.sign(previous.encode()).hex()
        self.args['checkpoint']['head'] = previous
        with self.assertRaises(InvalidSignature):
            verify(**self.args)


if __name__ == '__main__':
    unittest.main()
