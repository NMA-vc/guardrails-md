# GUARDRAILS.md 0.8 · Authenticated service operations

This profile governs submission and worker handoff. A tenant can authorize a known workload to request an exact business operation during a running Tectic/Reede task. The policy language remains 0.1. The coding-agent CLI stays on its 0.7 contract. MUST and SHOULD have their RFC 2119 meanings.

## Trust and identity

An issuer outside the workload MUST select the tenant, workload, task, agent spec, agent, service audience, command data, short validity window and policy. Its Ed25519 verification key MUST be pinned by the service. The issuer MUST verify the mapping from the certificate to the task from authoritative sources. An agent-provided context alone cannot establish that mapping.

A service instance MUST serve one tenant and audience. It MUST authenticate TLS 1.3 clients against a dedicated CA, require a valid leaf with exactly one URI SAN and compare both the URI and SHA-256 of the DER leaf to the signed grant. The reference profile accepts a SPIFFE-style URI with a lowercase trust domain and simple path segments. Certificate provisioning and automated SPIFFE identity rotation are outside this version. No forwarded HTTP identity header conveys authority. Clients MUST validate the service name and chain against a configured CA and MUST NOT follow redirects or use plaintext fallback.

The service, lifecycle credential, issuer, database, worker credentials, audit key and checkpoint store MUST be outside agent control. Workloads MUST have no direct route or credential to perform protected effects. A compromised workload with the private key can request its own authorized commands.

## Signed authority

See [the example request](enforcement/request.example.json). IDs are 1–80 ASCII letters, digits, hyphens or underscores. Task IDs use lowercase, dashed UUID syntax. A grant contains exactly the following fields.

| Fields | Meaning |
| --- | --- |
| format | `guardrails-grant-v8` |
| audience, tenant, spec, agent, task | Exact trusted binding |
| workload, certificate | URI SAN and lowercase SHA-256 of the DER leaf |
| policy | Lowercase SHA-256 of the exact GUARDRAILS.md file bytes |
| revision | Positive integer strictly increasing per task, including after revocation |
| from, until | Inclusive start and exclusive end in Unix milliseconds, at most 24 hours apart |
| commands | 1–128 distinct action/reference pairs |

Numbers MUST be safe integers. Payment commands contain only `action: payment.create`, reference, supplier, three uppercase currency letters and positive amount_minor. Deployment commands contain only `action: deployment.create`, reference, application, environment and artifact (lowercase SHA-256). IDs apply to audience, tenant, spec, agent, reference, supplier, application and environment.

The envelope contains a string `bytes` and lowercase hex `signature`. Sign the exact UTF-8 bytes of the compact JSON grant (ECMAScript JSON.stringify, maximum 65,536 ASCII bytes) with Ed25519. The verifier MUST authenticate these bytes, validate closed fields and reject encodings that change on reserialization. A new revision supersedes all previous commands of that task. Revocation MUST survive restarts. An old revision cannot reactivate a task.

## Submission

`POST /v0.8/submit` uses application/json, explicit Content-Length up to 1024 bytes and no transfer or content encoding. The request MUST be a six-string array in this order.

```json
["shop","ops-v1","ops","d98e9974-9176-40fe-ad08-b39ab68dba30","payment.create","inv_42"]
```

1. Check the authenticated peer, signed grant, audience, tenant, spec, agent, task, time and revocation. Select the exact action and reference. No client-supplied command details or approval are accepted.
2. Fetch the task from the pinned Reede origin using a service-held credential over verified HTTPS. Require an exact task, tenant and spec match, state `Running` and explicit null `cancel_requested_at`. Missing or ambiguous authority MUST stop the operation. The reference uses a 1.8 s network deadline and a maximum 2.2 s elapsed window before a write.
3. In a write transaction, recheck grant revision, binding, time and policy digest. Parse a default-deny 0.1 policy. For payments use resource `supplier/{supplier}` and attributes currency and amount_minor. For deployments use `{application}/{environment}` and attribute artifact. Only allow may enqueue. Review holds do not create an approval token.
4. Insert the exact authorized command and its signed decision atomically. Deduplicate across all tasks and SDKs by tenant, action and reference. Only identical command bytes may return duplicate. Changed intent MUST be denied. A duplicate cannot reauthorize, replace or release an earlier entry. References MUST be unique business IDs and MUST NOT be recycled.

A completed decision returns HTTP 200 and a compact JSON object with exactly three keys. The response is a service acknowledgment. Signed evidence is kept in the service ledger.

```json
{"version":"0.8","attempt":"e884ca57-9fef-49dc-a093-27c79c71bccc","outcome":"queued"}
```

| Outcome | Meaning |
| --- | --- |
| queued | Durable queue entry committed |
| duplicate | Identical entry already exists. Its current delivery status is unknown |
| review_required | Stop for human review, no new entry |
| denied | Stop, no new entry |

Invalid requests, TLS failures, transport errors, unexpected responses and unavailable dependencies MUST NOT trigger fallback execution. Treat a missing acknowledgment as **unconfirmed**. A commit can precede a lost response. Reconcile using the original business reference.

## Worker handoff

The reference worker runs in the trusted service domain and accepts only a queued attempt UUID through a local interface. It MUST verify the original signed receipt, command, grant hash, expiry and policy. It MUST recheck lifecycle and revocation before committing an exclusive claim and signed claim receipt in one transaction. Only a successful commit may return the command. Expiry is bounded by the certificate and grant. The original task must remain running until handoff.

A claim is an at-most-once handoff from this database. An external provider MUST enforce its own idempotency and authorization. A crash after the claim can lose the handoff. Reconcile with the provider before any recovery. Remote cancellation and SQLite writes cannot be made atomic by this protocol. A remote task may change immediately after the final check. Environments requiring stronger guarantees need provider-side fencing or transactional participation.

## Evidence

Each submitted decision and successful claim is signed with a separate Ed25519 key. The first previous digest is 64 zeros. Each subsequent link is lowercase SHA-256 over the preceding UTF-8 JSON string concatenated with its ASCII hex signature. Sequence numbers start at one. Store an independently protected count and head digest. Verifiers MUST verify signatures, order, links and any supplied checkpoint at its exact position. Earlier checkpoints do not detect removal of a newer, uncheckpointed suffix.

The Python verifier also matches queued command digests and successful claims to the durable records. Hashes of low-entropy values can be guessed. Restrict both audit and queue access. Failures before a decision commits, malformed traffic and unsuccessful claim attempts require separate operational monitoring. This chain cannot prove host integrity, coverage of other paths, the truth of a lifecycle response or completion by a provider.
