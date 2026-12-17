# GUARDRAILS.md 0.14 candidate · Observer attestation

This extension binds fresh platform evidence to a signed runner proposal. The existing [0.13 permit and custody protocol](SPEC-0.13.md) remains in force. A 0.14 receipt alone confers no authority to perform an operation.

## Trust and policy

A verifier-controlled observer MUST use a dedicated signing key pinned by the approved grant. The deployment MUST independently fix the grant, backend, acceptable measurements, key custody, lifecycle endpoint and supervisor. The guest cannot choose these values. The observer MUST fail closed if any input is unavailable or invalid. No automatic fallback between profiles is permitted. A key, state database or policy controlled by the workload cannot support this assurance claim.

The reference uses the v0.13 signed envelope and hash functions. Encode JSON as UTF-8 with sorted keys, compact separators, ASCII escapes and no non-finite numbers, as in attestation/quote.py. Use integers for time in Unix milliseconds. Hash objects with SHA-256 over this encoding. Hash opaque binary evidence directly. Hex strings are lower case.

## Admission

1. Authenticate the grant, observer key and runner proposal. Match the runner to the grant, isolation profile and actor. Verify the signed operation name, run identifier and time. Require the workflow's assigned role, in-range step and approved runtime measurement. The broker still checks the exact workflow transition.
2. Obtain a fresh signed status-v12 for that grant and role using a unique challenge. Require a live task, no future timestamp and age at most two seconds.
3. Build a guardrails-challenge-v14 object with the following fields. Atomically reserve the run identifier and nonce in durable observer storage before collection. Any repetition MUST fail, including after a timeout, crash or restart. A failed attempt requires a new signed proposal.

| Fields | Values |
| --- | --- |
| format, backend, pins | guardrails-challenge-v14, selected profile identifier, hash of its approved policy |
| nonce, issued, until | 32 random bytes in hex, initial verification time, earlier of grant expiry or issued plus 5,000 ms |
| tenant, task, grant, policy | grant tenant, role's task identifier, grant digest, grant policy digest |
| run, name, role, workflow, step | signed runner identity for this operation, operation reference, actor role, workflow identifier, zero-based position |
| runtime, proposal, lifecycle | hashes of approved runtime, signed runner envelope and initial signed status envelope |

4. Let B be SHA-512 of the encoded challenge. Verify fresh evidence under the selected profile below. Recheck the approved runtime, then obtain a new independently challenged live status with the same revision. Finish inside the half-open interval from issued to until.
5. Sign a guardrails-observation-v11 binding grant, runtime, proposal, role, workflow, step and time. Sign a guardrails-attestation-v14 receipt with fields format, request (the challenge), evidence (evidence hash), initial and latest (signed lifecycle envelopes), and observation (signed envelope). Commit the receipt to the reservation and recheck expiry before returning. Retain the raw proof with the receipt. Prevent reuse and rollback of observer state.

## Profiles

- **amd-sev-snp-milan-vcek** uses B as the 64-byte REPORT_DATA. Require canonical 1,184-byte SNP evidence with unmasked chip identity, Milan VCEK signature and chain, a current AMD-signed revocation list and trusted verifier time. Pin measurement (48 bytes), chipSha256 (SHA-256 of chip ID), minimumTcb (16 hex digits for the packed AMD TCB integer, checked componentwise for reported and launch TCB) and minimumSvn (uint32). Require VMPL 0 and prohibit debugging and migration agents. SMT is permitted. Use independently approved pins. Neither trust roots nor policy come from the report sender.
- **tpm2-hardware** uses the approved TPM policy. Form the v0.13 quote challenge from the object with format guardrails-observer-v14 and binding hex(B), using hex(SHA-256(B)) as nonce. Verify signed message, PCR selection, approved digest and attestation key. Evidence is the hash of the object containing message, pcrs and signature.
- **swtpm-lab** uses the TPM encoding only under explicit test configuration. It MUST NOT count as hardware provenance.

## Audit and limits

Verify the receipt and observed decision under independently retained keys and grant. Reconstruct the request, compare both signed lifecycle records and the exact observation and proposal in custody, and independently verify the raw proof and its hash. Check the custody chain against a retained head and reconcile resource journals. Report missing receipt coverage by operation.

A valid report establishes a claim about a platform at collection time. A guest can relay challenges. Enforcing co-location requires a trusted supervisor and protected channel bound to that guest and task. Launch measurement alone cannot demonstrate application identity, continued isolation, independent ownership or correct downstream effects. A compromised observer key or restored observer database defeats local checks. The legacy verifier does not require the extra receipt. Full enforcement requires exclusive use of the gate for every observation and independent checks of coverage. The reference test covers the first operation only.
