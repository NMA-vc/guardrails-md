# GUARDRAILS.md 0.11 · Mediated workflows

**Status** · Reference profile for review. MUST, MUST NOT, SHOULD and MAY have their RFC 2119 meanings.

## 1. Boundary

This profile extends [0.10](SPEC-0.10.md). It retains its policy syntax, four operations, identity checks, signatures, actor hash, isolated proposal, durable single-use ledger and revocation semantics. Sections below replace the 0.10 assumptions about the framework host, grant format, request proof, route and client location.

An untrusted framework process can propose an action. It MUST NOT hold a workload certificate, provider credential, protected data mount, generic network relay or authorization key. All paths to the protected resources MUST pass through the trusted broker, including requests by a delegated worker. Operators MUST inventory inherited descriptors, mounts, environment, sidecars and tools. If another route exists the deployment cannot claim complete mediation for that resource.

The reference runs Tectic/Reede first. A trusted guest supervisor gives each worker a fresh non-root UID, private scratch space, pipes, read-only SDK files and a no-new-privileges syscall filter. Workers cannot create or connect independent network sockets. The supervisor owns the private device. The guest has no NIC, host share or worker credentials. Local runtime files, libraries, scratch space and process-local socket pairs remain available. This profile concerns protected resources, not every local syscall or data flow.

The host controller owns the active task, workflow, client identity and inference conversation. It MUST bind each tool request to one pending model choice or an explicit operator action, reject unexpected frames, bound the turn count and never accept a worker-selected endpoint, task, role, workflow or private input. Inference is a fixed host service. Its input is the configured goal and host-recorded feedback. The guest MUST NOT obtain a general-purpose proxy. Only the authenticated host calls the broker.

## 2. Grant and runtime

The issuer signs the original UTF-8 bytes of a `guardrails-grant-v11` grant using Ed25519. The grant retains every 0.10 field except the format value and adds two mandatory objects.

| Field | Constraints |
| --- | --- |
| runtime | Exactly profile, instance, observer and images |
| runtime.profile | `qemu-single-port-v11` |
| runtime.instance | Canonical UUID for the observed launch |
| runtime.observer | Raw public Ed25519 key as lowercase hex. Independent of issuer, runner, broker receipt key and credential signer |
| runtime.images | Lowercase SHA-256 digests for exactly qemu, bios, kernel, initrd and disk |
| workflows | Map of 1–32 identifiers to a role and an ordered array of 1–4 steps |
| step | Exactly name and requires. Name belongs to the role's catalog. Requires is null or the lowercase SHA-256 of the required previous result. First step requires null |

The issuer MUST compare measurements against independently approved inputs and authenticate observer enrollment. The host MUST establish the private socket's peer PID. The separate observer MUST check the live QEMU executable, exact arguments including the single port and read-only disk, PID start time and open disk. It hashes all five boot inputs at enrollment and checks identities, sizes and change metadata again for each observation. It MUST abort on drift. A reboot or new observer requires a new grant. The test implementation trusts the local host, operator, enrollment pipes, software image supply chain and observer process. This measurement is neither hardware attestation nor proof of guest memory integrity.

The [catalog](capabilities/GUARDRAILS.md) remains version 0.10. A workflow narrows the signed grant. It cannot grant an operation excluded by policy or authority. A workflow identifier is a single sequence per grant. Provision another grant to restart it.

## 3. Request and observation

Use mutually authenticated TLS 1.3 and POST `/v0.11/use` with application/json, at most 3,072 bytes. No fallback is permitted. The first five fields have the 0.10 meanings. The last field contains two signed envelopes.

```json
["shop","ops-v1","root","<task UUID>","net_status",{
  "proposal":{"bytes":"<runner JSON>","signature":"<hex>"},
  "observation":{"bytes":"<observer JSON>","signature":"<hex>"}
}]
```

The runner signs a fresh 0.10 projection of this exact name in the approved gVisor worker. The observer signs exactly these fields.

| Field | Value |
| --- | --- |
| format | `guardrails-observation-v11` |
| at | Unix milliseconds |
| runtime | SHA-256 of the compact runtime object |
| proposal | SHA-256 of the complete compact proposal envelope including signature |
| grant | SHA-256 of the original signed grant bytes |
| role | root or reader matching the authenticated leaf |
| workflow | Signed plan identifier selected by the controller |
| step | Zero-based integer ordinal of the next decision in this workflow, from 0 to 7 |

Compact JSON uses sorted keys, ASCII identifiers, UTF-8 and no insignificant whitespace. Signatures cover the envelope's exact bytes string encoded as UTF-8. Require grant activation ≤ proposal time ≤ observation time ≤ broker check time < expiry. Proposals expire after 30 seconds. Observations expire after 5 seconds. The observer attests host measurements and binds a controller-supplied request digest. It does not authenticate what the model saw or intended.

## 4. Decision and effect

Under the exclusive ledger lock the broker MUST authenticate the full v0.10 identity and signed run, validate the observation and compare the ordinal to the number of prior decisions for that workflow. Malformed, stale, unbound, duplicate or unverified evidence is unconfirmed. Stop and reconcile. Never silently retry with an earlier protocol.

1. Recheck both task snapshots where applicable. Revocation of the parent also revokes the reader.
2. Enforce the intersection of workload scope, signed allow list, role, policy and current step. The reader needs an observed delegation effect. Successful delegation ends the parent's execution authority.
3. Deny a wrong name, an exhausted sequence or any continuation after a denial. Each step after the first requires the preceding successful effect. If a digest is specified, compare it to the recorded result digest before proceeding. A missing effect cannot advance a workflow.
4. Commit a signed decision with the unique run UUID before starting an effect. Recheck policy, validity and active tasks before use. Record the signed result digest and activation marker where applicable. If confirmation is lost, the operation requires reconciliation. Never treat a decision alone as proof of delivery.
5. Return version `0.11`, attempt UUID, outcome and bounded result. Denied and revoked responses have an empty result. A policy denial consumes the ordinal. A malformed proof cannot consume it.

The signed `guardrails-event-v10` chain adds workflow, step and the complete proof pair to each decision. Keep keys, ledger heads and approved measurements in a separate trust domain for independent audit. A self-contained export establishes consistency relative to its bundled keys. It cannot establish the provenance of those keys.

## 5. Conformance and limits

[Reference integration](docs/tectic-0.11.md) · [Evaluation procedure](examples/workflows/README.md) · [Offline verifier](mediation/verify_workflows.py)

Report model calls, unforwarded proposals, authenticated attempts, decisions, completed effects and operator controls separately. Model summaries and startup probe reports MUST NOT serve as authorization. The live test includes fixed synthetic resources, a private HTTPS service and a single delegated reader. It does not demonstrate protection under a compromised host, a malicious issuer, hypervisor or kernel failure, an unmediated service credential, stale hosted lifecycle data or arbitrary third-party infrastructure.
