# GUARDRAILS.md 0.10 · Mandatory named capabilities

**Status** · Reference profile for review. The terms MUST, MUST NOT, SHOULD and MAY have their RFC 2119 meanings.

## 1. Scope

This profile adds a closed set of brokered operations alongside the v0.9 staging interface. A capability is a name bound to an exact operation and resource. It conveys no ambient authority. The model MAY propose a name. The broker decides and performs the operation. A model response, SDK approval, tool declaration or matching name alone MUST NOT confer authority.

The trusted computing base includes the workload host, control plane, broker, issuer, isolation supervisor, their pinned keys, the operating systems and virtualization layers. The model, tool inputs and sandbox program are untrusted. Operators MUST exclude alternate paths to the protected resources. Keep provider credentials, signing keys and protected files outside the workload. Untrusted jobs MUST have no network, host mounts or inherited credentials. If untrusted code can execute in the trusted SDK host, this profile alone does not provide complete mediation.

## 2. Policy and grant

The policy file MUST contain exactly one fenced JSON block tagged `guardrails-capabilities`. The [reference policy](capabilities/GUARDRAILS.md) defines the schema. Its SHA-256 covers every original byte, including prose. Version MUST be `0.10` and default MUST be `deny`. Reject duplicate keys, unknown fields, unsupported operations, invalid identifiers and invalid role references. A name is 1–80 ASCII letters, digits, underscores or hyphens. The catalog maps names to pairs of operation and operand. Only the issuer and resource operator configure the mapping. The caller supplies neither paths nor URLs, ports, methods, headers, commands, signing inputs, role definitions or child identities.

The Ed25519 issuer MUST sign a `guardrails-grant-v10` object. The envelope contains the original JSON string in `bytes` and lowercase hex `signature`. All signatures in this profile cover the exact UTF-8 bytes. Where a compact serialization is required, use sorted keys, no insignificant whitespace and ASCII identifiers. Let G be the lowercase SHA-256 of the grant bytes. The grant binds all of the following.

- Audience `capability-broker`, tenant, policy SHA-256, activation and exclusive expiry in Unix milliseconds, and an explicit allow list.
- Two task records named `root` and `reader`, each with a distinct Reede task UUID and a distinct pinned certificate fingerprint. Each record specifies the agent ID and agent specification ID. The reader's parent MUST be the root task UUID.
- The HTTPS origin and SHA-256 of its CA bundle, raw Ed25519 credential public key in lowercase hex, inspected container engine, image digest and runsc version.

The broker MUST verify issuer trust independently. It MUST bind a dedicated ledger to one grant. Expiration, policy drift, unavailable trusted state or a missing key MUST prevent the effect. Changing authority requires explicit reprovisioning. Do not initialize a fresh ledger to recover from an error. A durable, independently retained checkpoint is required for protection against local history rollback.

## 3. Authorization and isolation

A trusted Reede gateway MUST first check its task context, its `guardrails/capability` invoke grant and broker egress scope. An HTTPS client MUST verify the broker CA and present its own client certificate. The v0.10 broker accepts only TLS 1.3 mutual authentication and POST to `/v0.10/use` with an application/json body of at most 3,072 bytes.

```json
["shop","ops-v1","root","<task UUID>","file_manual",{"bytes":"<signed run JSON>","signature":"<hex>"}]
```

The broker MUST select the principal by the SHA-256 of the DER leaf and match the full scope against its signed grant. Neither the claimed role nor a matching URI suffices. Scope checks precede resource selection. No v0.8 or v0.9 fallback is permitted.

The approved supervisor inspects the gVisor worker using the [v0.9 isolation requirements](SPEC-0.9.md). A fresh `guardrails-run-v10` proof binds the run UUID, timestamp, actor grant digest, job digest, pinned engine, image and runsc version, isolation `runsc-none-v1`, action `capability.use` and the exact reference. The actor digest is SHA-256 of the compact JSON array [G, role]. The only accepted job for this profile has the following exact byte representation with the capability ID substituted.

```json
{"program":"result = data","data":{"capability":"file_manual"}}
```

The supervisor signs only the isolated proposal. The broker MUST verify the signature, job, reference, runtime pins and grant binding. Reject future runs, runs older than 30 seconds, runs before activation and reused UUIDs. The proof does not attest model inference.

## 4. Operations and attenuation

Effective authority is the intersection of catalog, policy role, signed allow list, live task state and delegation state. Missing names and permissions MUST be denied. The reference profile supports these four operations.

| Operation | Operand | Enforced boundary |
|---|---|---|
| `https.get` | One literal path segment | One configured HTTPS origin on loopback with pinned CA. No redirects, proxies, caller headers, query strings or request bodies. Only status 200 and a small printable response are returned. |
| `file.read` | One literal text filename | Read through a pinned directory descriptor. Require a regular file, no symlink, single hard link and at most 256 printable ASCII bytes. No writes or arbitrary traversal. |
| `credential.sign` | `test-attestation` | Only sign compact [domain, G, task UUID, attempt UUID]. The private key stays inside the broker. Arbitrary signing and key export are unsupported. |
| `agent.delegate` | `reader` | Activate a single preprovisioned child task with its own leaf. No recursion. Never copy a parent token into the child. |

The reader role MUST be a subset of the root policy and may include only file reads. The trusted controller MUST withhold child credentials until it observes the committed activation. The child MUST present fresh child-bound proofs. Each use MUST check both tasks for the correct tenant and spec, Running state and explicit absence of cancellation. A parent revocation MUST disable outstanding child authority. A reader revocation leaves the parent intact. A child cannot widen authority or activate another child.

## 5. Results, ordering and audit

The local reference runs a single broker owner per ledger. Admission and revocation serialize under the same lock. The broker MUST commit a signed decision with a unique run UUID before starting any effect. It rechecks task state, validity and policy before use. At most one successful delegate activation marker is permitted. A decision and an external effect do not form a distributed transaction. An already started network read cannot be recalled.

Successful protocol exchanges return `version`, `attempt`, `outcome` and `result`. Denied and revoked responses MUST have an empty result. Revoked here means the authority chain is inactive, including cancellation. A transport failure, bad signature, invalid scope, replay, incomplete exchange or unreadable result is unconfirmed. Stop and reconcile. An application MUST keep any model summary separate from the authoritative status.

A signed `guardrails-event-v10` ledger records decisions, completed effects and revocation. Each record includes the grant digest, sequence, timestamp and predecessor. The first predecessor is 64 zeros. Subsequent predecessors hash the previous signed bytes followed by the ASCII signature. A decision binds the actor leaf, task, capability, full runner proof, check time, outcome and attempt UUID. A completed effect binds its operation, attempt and SHA-256 of result bytes. A revocation names the role and task. No private credentials or document contents belong in ledger events.

An allowed decision without its corresponding effect record is unresolved. A missing record is never evidence of a denial. The offline conformance verifier checks signatures, sequence, checkpoints, all expected transitions and test-specific provider evidence. It does not establish host integrity or prove the absence of activity outside the broker.

## 6. Interoperability

The [Tectic guide](docs/tectic-0.10.md) and [live VM evaluation](examples/capabilities/README.md) specify the issuer, service, native clients and reproducible matrix. Previous profiles remain independently versioned. A v0.9 service cannot authorize v0.10 operations.
