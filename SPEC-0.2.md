# GUARDRAILS.md 0.2 — Isolated compute

**Working draft 0.2.0** · [Tectic integration](docs/tectic.md) · [Measured limits](docs/incident-0.2.md)

## 1. Scope

This profile adds one operation, `compute.run`. It allows a task to send a bounded program and JSON data to a fresh worker and receive untrusted JSON. The worker has no ambient tool, file, network, process launch, or credential authority. The supervisor owns authentication, policy selection, input selection and output routing.

All [0.1 rules](SPEC.md) for parsing, matching, decision strength, authority and auditing remain in force with the [0.2 policy](schemas/0.2/policy.json), [action](schemas/0.2/action.json) and [decision](schemas/0.2/decision.json) schemas. Both policy and action MUST use the same version. The 0.1 schemas stay frozen. Client hooks remain on 0.1. A 0.2 evaluator decision alone conveys no evidence of a worker lock.

## 2. Request

The trusted host MUST bind tenant, task, agent spec, agent identity, policy digest, tool grants and a stable attempt ID independently of the submitted program. Transport must accept only a bounded JSON object as the tool arguments. This profile defines two fields.

| Field | Contract |
| --- | --- |
| program | Nonempty UTF-8 Python source up to 32,768 bytes |
| data | A JSON value provided by the owning task |

The serialized arguments MUST fit within 98,304 UTF-8 bytes. No other fields are allowed. The guest sees `data` and the standard math module. It assigns a JSON-compatible value to `result`. Additional imports requiring filesystem access will fail. Callers MUST treat all output as arbitrary data even when it resembles a decision, proof or tool call.

The trusted mapping for the reference tool is fixed.

```json
{
  "version": "0.2",
  "id": "attempt-1",
  "action": "compute.run",
  "resource": "guardrails/compute",
  "attributes": {
    "isolation": "linux-seccomp-v1",
    "network": false,
    "filesystem": false,
    "subprocesses": false
  }
}
```

These attributes describe the requested execution profile. Implementations MUST withhold guest bytes until the runtime has established the corresponding restrictions. A different isolation mechanism requires its own profile identifier and policy review.

## 3. Admission, execution and release

1. Reject unbound tenants, invalid identities, duplicate attempts and excess capacity. Reserve a private audit record. Treat an existing claim as consumed even if a previous attempt crashed.
2. Check the trusted tool grant, empty egress list and authenticated lifecycle state. Verify the policy against the supervisor's pinned SHA-256 digest. Evaluate the exact capability. Only `allow` may advance. Stop an unresolved `ask` with `approval_required`.
3. Start a fresh trusted bootstrap. Clear ambient environment and inherited descriptors, restrict resources and apply a kernel-enforced syscall allowlist. If startup, the self-check or mandatory evidence recording fails, withhold input. No alternative execution path is permitted.
4. Send one request and close the input stream. Enforce wall time and output limits independently. Abort running work on host cancellation. Discard failed, malformed, oversized or incomplete output.
5. Check lifecycle state and policy digest again before releasing the result to the owning task. If authority has lapsed, suppress the result. Persist the final observation before returning to the caller. A host receiving a late cancellation MUST prevent subsequent use of the output.

## 4. Linux reference profile

The worker is a separate CPython process. The trusted bootstrap sets no-new-privileges and disables dumpability. A default-deny seccomp filter allows stdin reads, stdout writes, process exit, private non-executable anonymous allocation and a small set of memory and synchronization operations. The exact filter is in [worker.py](runtime/worker.py). It checks that opening /dev/null returns EPERM before sending a fixed readiness line. Only then does the parent send the program. The guest cannot supply readiness bytes before admission. This assumes a trusted launcher, Python distribution, libraries and kernel.

| Limit | Value |
| --- | --- |
| Address space | 128 MiB per process |
| CPU | 2 seconds per process |
| Worker wall time | 2.5 seconds by default, configurable from 1 to 5,000 ms |
| Output | 65,536 bytes including JSON encoding |
| Lifecycle lookups | 1 second per read, separate from worker time |
| Capacity | 4 pending requests per gateway and 4 simultaneous children per loaded runtime module |

These limits do not provide cluster-wide quotas. A supervisor MUST separately bound request sizes before parsing, total concurrency, storage, retries and per-tenant consumption.

## 5. Evidence and limits

The reference implementation uses one exclusive JSONL file per SHA-256 of the UTF-8 JSON array [tenant ID, task ID, call ID]. The parent records `received`, `evaluated`, `locked` and `returned` or `stopped`. Before admission, rejections such as replay and invalid identity may have no new record. An incomplete file means unknown outcome. The records omit source, payloads, results and bearer tokens. Protect and retain the directory across restarts. These records are unsigned local observations. Distributed deduplication, signed receipts and atomic revocation require the surrounding host.

A conformance claim MUST state the exact isolation profile, platform, capabilities mediated, negative and positive controls and uncovered paths. No claim extends to other tools, communication through the supervisor, side channels, real-world service configuration, or the behavior of downstream consumers.
