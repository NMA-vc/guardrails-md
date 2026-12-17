# GUARDRAILS.md 0.12 · Independent authorization and evidence custody

**Status** · Reference profile for review. MUST, MUST NOT, SHOULD and MAY have the meanings in RFC 2119.

## 1. Scope

This profile extends [0.11](SPEC-0.11.md). It retains the [0.10](SPEC-0.10.md) named capabilities, canonical hashes, Ed25519 envelopes, identity checks and single-use runner proofs, and the 0.11 observer, ordered workflows and credential-free guest. It adds a second authorization decision, authenticated lifecycle state and independent durable custody of each decision **before** its effect.

A protected operation needs all of the following.

1. An active signed workload grant and authenticated task identity.
2. A matching isolated proposal and fresh runtime observation.
3. Agreement between the gateway and the independently executing verifier.
4. A durable, independently signed reservation for the precise operation.
5. An active task and valid authorization immediately before dispatch.

Failure of any condition MUST stop dispatch. Once the request has crossed a resource boundary, a failed response is unconfirmed. It MUST NOT trigger blind retries.

## 2. Trust and enrollment

The issuer signs a `guardrails-grant-v12` object containing all 0.11 grant fields with the new format and a mandatory `domains` map. Its nine entries are distinct lowercase 32-byte Ed25519 public keys in hex.

| Entry | Responsibility |
| --- | --- |
| authority | Offline workload and policy issuer |
| runner | Isolated proposal signer |
| observer | Runtime witness enrolled for the current launch |
| operator | Authenticated Reede task transitions |
| lifecycle | Fresh authoritative task status |
| verifier | Independent workflow and evidence decision |
| receipts | Gateway decision and effect records |
| credential | Domain-specific staging signatures |
| custody | Append-only evidence service, checkpoints and final head |

Every service MUST compare the signed key map with its independently provisioned public pins. Enrollment MUST bind the observed launch, approved VM hashes, task identities and protected service endpoints. Neither a repository nor a guest may nominate its trust roots. Replacing an enrolled key, task, policy or runtime requires a new grant. Transport credentials are separate from signing keys.

The [reference policy](domains/GUARDRAILS.md) retains the closed 0.10 catalog and adds exactly one JSON block tagged `guardrails-enforcement`. That block is the complete 0.12 reference schema. Its fixed values express mandatory enforcement, Tectic workload identity, restricted filesystem, brokered network and credentials, independent checks, ten-second maximum authorization lifetime, one delegation level, cascading revocation and independent checkpointing. Reject unknown or duplicate keys and any weakened setting. The grant binds all original policy bytes. Alternate endpoints cannot silently accept the new profile.

## 3. Request and status

Use TLS 1.3 mutual authentication and POST `/v0.12/use` with the six-element 0.11 body and identical bounds. The controller sends only the actor scope, name and evidence pair. It has no authorization token to forward to the model. The response has version `0.12`, attempt UUID, outcome and bounded result. Denied and revoked responses have an empty result. A transport or validation failure is unconfirmed. Fallback is forbidden.

The local Tectic adapter seeds two distinct Running Reede tasks from trusted enrollment. The lifecycle service accepts operator-signed `reede-kill-v12` records with grant hash, role, time and the complete Killed task, including its cancellation timestamp. Verify tenant, task, specification and operator key. Reject transition submissions older than ten seconds or from the future. Persist terminal state before acknowledging it. A duplicate cancellation cannot restore access. Root cancellation invalidates both roles.

A status query uses a new UUID challenge. The lifecycle key signs `status-v12` with grant hash, challenge, Unix millisecond timestamp, revision and both states. Reject a mismatched challenge, future time or age above two seconds. The reference revision counts terminal transitions. An external lifecycle adapter MUST stop answering authoritatively if its upstream data cannot be kept current. The local registry owns its own state and has no hosted event feed.

## 4. Independent decision

The gateway authenticates the workload leaf and validates the proposal, observation, role and workflow. It signs a `verify-v12` request containing its grant hash, time, fresh challenge, role, capability name, evidence pair and previous gateway head. The verifier MUST check the gateway signature, two-second freshness, current policy hash and independently obtained signed custody head. It MUST reconstruct the workflow using the retained signed history and query lifecycle state itself.

The verifier signs a `permit-v12` decision with the following fields.

| Fields | Binding |
| --- | --- |
| id, challenge, audience | Unique permit UUID, request nonce, literal gateway |
| grant, previous | Original grant digest and existing event head |
| role, task, leaf | Authenticated workload scope |
| name, run, proof | Exact capability, runner UUID, SHA-256 of compact proposal and observation pair |
| workflow, step | Enrolled sequence and next decision ordinal |
| at, until | Unix milliseconds with exclusive expiry at the earlier of grant expiry or issuance plus 10,000 ms |
| status, outcome | Signed lifecycle snapshot and allowed, denied or revoked verdict |

The verifier durably binds each run to one permit before releasing it. Only an allowed verdict can authorize an effect. The gateway independently computes the decision and MUST reject disagreement, a wrong audience, a changed binding, a stale status or an expired permit. The gateway and verifier use separate state. The reference shares workflow validation source code, so common implementation errors remain possible.

## 5. Custody and reconciliation

Retain the 0.10 signed event chain with the 0.11 evidence pair and workflow fields. Each decision additionally includes its complete verifier permit. Revocation and effect records include a signed lifecycle observation. Custody authenticates the gateway record, sequence, grant and predecessor, verifies decision bindings and enforces unique permit IDs and run IDs. It MUST commit the event and a `checkpoint-v12` signature before acknowledging it.

A checkpoint contains grant, sequence, previous head, new head, timestamp and permit ID for a decision or null otherwise. The new head is SHA-256 of the UTF-8 event bytes followed by its ASCII signature. The initial head is 64 zeros. An export includes each event, its corresponding checkpoint and a challenge-bound `head-v12` signature over grant, count, head and timestamp.

After verifying the reservation, the gateway commits its local decision. It rechecks task state and revision, policy and validity immediately before use. Consume the matching reservation only once. The result digest is recorded with custody before confirming success. A cancellation acknowledged before the final status check stops dispatch. An operation already in flight cannot be recalled by this protocol.

There is no atomic transaction spanning the gateway, custody and a provider. On startup, compare the local and independent heads. Stop on mismatch. An allowed decision without its matching effect halts subsequent requests pending operator reconciliation. Preserve both records, check provider evidence and resolve the discrepancy before resuming. Never initialize a replacement ledger to clear a mismatch. A denied or revoked decision has no effect record.

## 6. Deployment claims

An independently administered deployment requires different principals, storage and key custody for each authority. The implementation supports separate Linux hosts through fixed-route mutual TLS sidecars. The evaluated configuration isolates services in separate Linux namespaces under one administrator. Independent signatures can demonstrate agreement and expose some failures. They cannot establish the integrity of a compromised host, a dishonest hardware root or a gateway that can bypass its own code using direct provider credentials.

The [Tectic guide](docs/tectic-0.12.md), [live evaluation](examples/domains/README.md) and [offline verifier](domains/verify_domains.py) specify the supported implementation. Preserve approved inputs and final heads outside the export for a meaningful external trust check.
