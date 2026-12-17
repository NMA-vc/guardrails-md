# Verify a signed computation offline

The verifier runs independently of Node.js, Tectic, Docker and the worker. Use Python 3.11+ with cryptography and PyYAML. From the directory containing verification/ in either archive, install any missing dependencies in a virtual environment and run the sample.

```sh
python3 -m pip install -r verification/requirements.txt
d=verification/sample
python3 verification/verify.py --policy "$d/GUARDRAILS.md" \
  --signature "$d/policy.sig.json" --trust "$d/trust.json" \
  --chain "$d/chain.json" --checkpoint "$d/checkpoint.json" \
  --input "$d/input.json" --output "$d/output.json"
python3 -B -m unittest verification.test_verify
```

The example is a recorded local gVisor run. The two-record chain describes a delegated computation that returned 42. The public keys and checkpoint supplied alongside it are fixtures for reproducibility. No private key is included. Real verification must source the expected public keys, approved revision, image, digest and final checkpoint independently of the untrusted proof.

The verifier exits 1 on invalid evidence. For valid evidence check both verified and outcome. A stopped outcome must never release output. When input or output is omitted, the corresponding checked flag is false. Supply exact bytes without an extra newline. Timestamps are checked against the policy validity period at execution time. The old sample cannot authorize new execution after expiry.

The checks establish consistency with a signed configuration observation and the recorded authority chain. They cannot establish the truth of a compromised host's claims or rule out an escape. The separate observe.py program needs trusted local Docker access only when producing a new observation. Never provide that access to a guest.
