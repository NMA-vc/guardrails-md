# GUARDRAILS.md v0.13 · Attested capability decisions

**Candidate profile.** This specification extends [v0.12](SPEC-0.12.md) with a TPM 2.0 quote for every broker decision and separate admission authorities. The physical-device and independently administered deployment gates remain open. The evaluation uses software TPMs and one host operator.

## 1. Scope

Tectic/Reede is the reference integration. A trusted controller binds the tenant, specification, root and reader tasks to client certificates and a measured guest. The guest proposes one named capability. The effect gateway, independent verifier, task lifecycle service and custody service retain the [0.12 responsibilities](SPEC-0.12.md). The attester exposes only the quote operation to the verifier. Credentials, raw sockets and provider signing keys MUST remain outside guest control. A model response never constitutes authorization.

Implementations MUST use the [closed 0.13 policy](attestation/GUARDRAILS.md) and a signed `guardrails-grant-v13`. The enforcement block selects exactly one of `tpm2-hardware` and `swtpm-lab`. The latter requires the [lab policy](attestation/LAB.md) and MUST be excluded from a hardware deployment. A missing device, anchor, approval, service or proof MUST stop the request. No fallback to a previous endpoint or weaker mode is permitted.

## 2. Trust and enrollment

The nine domain pins, task and observer bindings, approved images, isolation, freshness, custody and ordered workflow requirements from v0.12 remain in force. Each role MUST compare the grant against locally enrolled public inputs. The grant adds attestation and approvals. This deployment revision also requires registration for hardware grants.

| Field | Constraints |
| --- | --- |
| attestation.mode | Exact policy value |
| attestation.ak | PEM SubjectPublicKeyInfo for an RSA-2048 attestation key with exponent 65537 |
| attestation.qualified | Hex SHA-256 qualified name including the 000b algorithm ID |
| attestation.ekSha256 | Hardware only. SHA-256 of DER SubjectPublicKeyInfo of a separately authenticated RSA endorsement key |
| attestation.pcrDigest | SHA-256 of the concatenation of SHA-256 PCR values 0, 2, 4, 7 and 16 in that order |
| attestation.images | Exact copy of runtime.images |
| attestation.administrators | Three distinct raw Ed25519 public keys in lowercase hex indexed by execution, verifier and custody. No reuse of domain keys |
| registration | Hardware only. An independently signed inventory record for the exact candidate |
| approvals | One Ed25519 signature per administrator, indexed by the same roles |

A hardware registrar MUST authenticate EK provenance against a manufacturer certificate chain or an independently authenticated hardware inventory and bind that EK to the intended execution host. Reviewers MUST independently obtain these pins and expected PCRs. A self-supplied certificate or a successful activation alone cannot establish physical provenance. Protect the registrar, measured launcher, role keys, clocks, network routes and storage against common administrative control.

The hardware AK is a restricted signing primary in the owner hierarchy. Its TPMT_PUBLIC is hex `0001000b00050072000000100014000b0800000000000100` followed by the 256-byte modulus. Its name is 000b followed by SHA-256 of that structure. The qualified name is 000b followed by SHA-256 of bytes 40000001 concatenated with the name. Each endorsing registrar MUST challenge this exact name using TPM2 MakeCredential with the enrolled EK and a new random 32-byte secret. It MUST check the ActivateCredential response against its own single-use state bound to the draft digest and role. Exchange the blob and response through authenticated private channels. The operator CLI requires the standard RSA EK policy with endorsement hierarchy authorization. Other templates require a new profile.

A trusted measured launcher MUST correlate the boot event log, approved image hashes and expected PCRs for the actual host. The laboratory starts PCRs at zero and extends PCR 16 once with the hash of the canonical images map. A resettable PCR, an arbitrary supplied digest or a quote alone cannot demonstrate that a particular VM is still running. The live observer remains required. Hardware quotes attest platform state at a point in time. They do not prove application semantics, prevent a compromised host from relaying a request or detect every runtime compromise.

## 2.1. Deployment registration

This deployment revision tightens the hardware profile. Earlier hardware registrations, including signed records without replay, require fresh enrollment. The lab profile is unchanged. Every participant MUST pin a separate Ed25519 registrar key through an authenticated channel independent of the grant. It MUST differ from every administrator and domain key.

The candidate is the complete grant without registration and approvals. An independent registrar checks the candidate, endorsement certificate and pinned manufacturer root, expected measurements, boot log and the actual host, recovery and account relationships. It signs the canonical JSON object with exactly these fields.

| Field | Value |
| --- | --- |
| format | `guardrails-registration-v13-resource1` |
| candidate | SHA-256 of the canonical candidate |
| sites | Three entries indexed by execution, verifier and custody. Each contains host, account, owner, recovery and storage identifiers |
| ekCertificate, manufacturerRoot | SHA-256 digests of the DER leaf and manufacturer root certificates |
| bootLog | SHA-256 of the independently reviewed raw boot log |

Identifiers are stable lowercase inventory IDs of 1–96 characters. Use letters, digits, dot, underscore and hyphen with an alphanumeric first character. Each site MUST have distinct identifiers in each category. A recovery identity MUST NOT administer another site. IDs must come from the same authoritative namespace for each category. The record uses the existing bytes and signature envelope. Every reviewer, service and auditor MUST check the registrar signature and candidate binding. The registrar MUST verify actual control independently. Names alone cannot establish independence.

The executable profile uses an RSA EK certificate with key encipherment, a non-CA Basic Constraints extension and the TCG EK credential purpose (2.23.133.8.1). The registrar verifies the chain under a separately pinned root and checks the EK public key digest. Certificate revocation status, the mapping to a specific physical device, authenticated inventory, event interpretation and administrative independence require external processes.

## 2.2. Measured boot replay

The registrar, each admission reviewer, the issuer and the hardware auditor MUST independently check the SHA-256 digest of the complete raw firmware log against the signed inventory binding and replay the recorded digests. The registrar MUST compare the exact resulting bytes with the independently approved PCR baseline before signing. Every replay MUST reproduce the candidate pcrDigest. Services MUST reject registration records from earlier revisions.

The reference accepts PC Client TPM 2.0 Spec ID Event03 logs with platform class zero, major 2, minor 0, and a SHA-256 bank. SHA-1, SHA-384 and SHA-512 may coexist. Each event must contain every declared digest bank exactly once with its standard width. The limit is 16 MiB and 65,536 events after the Spec ID header. PCR indices must be in 0–23. Truncated or unsupported encodings MUST stop admission.

1. Initialize the four firmware PCRs 0, 2, 4 and 7 to 32 zero bytes each. A first EV_NO_ACTION StartupLocality event on PCR 0 may set its last initial byte to 0 or 3. Require zero digests and reject other EV_NO_ACTION records after the header.
2. For each measured event on those four PCRs, replace the current value with SHA-256 of the current value concatenated with the event's SHA-256 digest. Require at least one extension per selected firmware PCR. Parse other banks and indices without incorporating them into the selected digest. Reject any firmware event targeting PCR 16.
3. The trusted launcher MUST extend PCR 16 from zero exactly once with SHA-256 of the canonical runtime images map. Append the resulting 32 bytes to PCRs 0, 2, 4 and 7 in order, then hash the 160 bytes with SHA-256.

Replay checks consistency. A platform reviewer MUST still authenticate the log source, check event semantics and approved firmware, confirm the launcher and boot configuration, and assess any unmeasured components. A match alone does not establish Secure Boot, a physical device or current application state.

## 3. Admission

Use the reference canonical encoding for signed inputs, UTF-8 bytes of sorted-key compact JSON with ASCII escaping, no nonfinite numbers and no duplicate keys. Timestamps are integer Unix milliseconds. Hashes are lowercase SHA-256 hex unless specified as raw bytes. The draft is the complete grant without approvals. Each reviewer reconstructs it from local public inputs and checks the exact digest, validity window and intended role. The signing input is the canonical array below.

```json
["guardrails-admission-v13","<role>","<draft digest>"]
```

The authority MUST verify all three signatures and sign the complete grant. The gateway and independent roles MUST repeat signature and policy checks before serving. Role signatures prove possession of distinct keys. Genuine independence also requires separate owners, isolated control planes and storage, independent review, recovery permissions and an externally retained checkpoint. A party able to reset all three accounts invalidates that deployment claim.

## 4. Decision ceremony

1. POST the existing paired proposal and observer proof over scoped mTLS to `/v0.13/use`. The gateway checks the workflow locally and signs a fresh request to the verifier.
2. The verifier obtains signed lifecycle state and a fresh custody head, reconstructs the workflow and creates the v0.12 verdict with the grant digest, requester challenge, service audience, actor, certificate, task, run, capability, previous head, workflow, step, proof digest, signed status, outcome, unique permit ID, issue and expiry times. Expiry is the earlier of grant expiry and issuance plus 10 seconds, exclusive.
3. Draw a fresh 32-byte nonce. The TPM qualifying data is the raw SHA-256 digest of the canonical array `["guardrails-quote-v13", nonceHex, verdictWithoutQuote]`. Request a quote on the fixed PCR selection. The verifier MUST validate it before signing the resulting verdict, including denials and revocations.
4. The added `quote` object has exactly nonce, message, signature and pcrs. The latter three are hex encodings of the TPMS_ATTEST, raw RSASSA-SHA256 signature and concatenated PCR values. Require a 145-byte attestation, TPM_GENERATED_VALUE, TPM_ST_ATTEST_QUOTE, pinned qualified signer, exact 32-byte qualifying data, safe clock flag, selection bytes `00000001000b03950001` and a 32-byte digest equal to both the selected PCR hash and enrolled digest. Verify the 256-byte signature under the approved AK. The TPM clock flag supplements the nonce and wall-clock checks.
5. The gateway and custody service each verify the verdict and quote before a protected effect. Require equality with the independently evaluated operation and a signed, durable custody checkpoint for the decision. Recheck lifecycle, expiry and the single-use reservation before effect. A transport failure after a possible effect is unconfirmed and requires reconciliation. Never automatically repeat a broker action.

The internal v0.12 permit, status and checkpoint envelopes retain their format tags. The signed grant hash binds them to v0.13. An older gateway rejects the attested grant and the client requires a v0.13 receipt.

## 4.1. Independent resource enforcement

Deployment revision 3 changes the hardware registration format. The separate resource service MUST own the protected files, signing key and provider identity. It operates in the custody trust domain with its own sandbox and key. The execution administrator MUST have no access to the resource host, secrets, storage, lifecycle authority, verifier, registrar or external checkpoints. The verifier domain controls the independent lifecycle feed. A compromised gateway may sign gateway events, present old requests, suppress results or restore local state. Authority to sign gateway events MUST NOT authorize a protected effect.

The lab policy and its historical service protocol remain unchanged. Hardware registrations from earlier revisions MUST be replaced. Before enrolling, rotate credentials that were ever accessible to execution and revoke the old provider identities. Keeping the same exposed key would defeat the new boundary.

1. Custody verifies the proposed decision and permit and seals the exact event. A grant permits at most one outstanding allowed decision. While it is outstanding, custody MAY accept only its matching protected effect. A different operation, fake delegation marker or replacement decision MUST fail.
2. The gateway sends exactly an execute request, its signed decision and a signed custody checkpoint. The resource service verifies the grant, decision, verifier permit, nonce-bound TPM quote, role, task, policy and checkpoint. It derives operation and target from its local policy. Callers cannot supply a path, URL, payload or signing target.
3. The resource service signs a fresh consume-v13 challenge for the permit ID and decision head. Custody checks its signature, freshness, current head, permit validity and allowed outcome. It MUST durably consume the permit exactly once before returning the signed consumed-v13 acknowledgment. A lost response or restart MUST NOT enable retry.
4. The resource service independently requests fresh signed lifecycle state. It MUST reject a killed root, killed requesting role, changed revision, missing proof or expired permit. If the task is killed it records a signed resource-refusal-v13. The ordinary custody audit remains incomplete. Cancellation observed at this check prevents dispatch. This is not an atomic transaction with a remote provider. A later cancellation cannot recall an operation already in flight.
5. The resource service performs only the named operation. It MUST durably journal a signed resource-effect-v13 recording the grant, attempt, operation, result digest, lifecycle proof, signed consume acknowledgment and timestamp before returning the result. The application signature uses the existing fixed array payload. Protocol proofs use typed canonical objects. Neither interface signs caller-selected bytes.
6. Custody MUST check the independent result proof, match its consumed token and signed acknowledgment, bind the preceding decision and compare result digest, operation, attempt, marker and lifecycle state before accepting the gateway's effect. A new gateway signature alone cannot modify this record. The auditor MUST verify the same bindings and reconcile with a separately retained resource journal.

A missing result leaves an unresolved reservation. Stop admission for the grant and reconcile independently with the resource owner and provider. Never infer absence of an effect from missing evidence. These checks do not guarantee availability, protection of data already released, or safety if a common administrator can replace every authority. A signature attests to the signing service's statement. It does not prove that the issuer or provider is honest.

## 4.2. Readiness and recovery

Before dispatch the verifier can request a quote over a separate object containing format `guardrails-preflight-v13`, grant digest and timestamp in milliseconds using the same nonce convention. The result grants no capabilities. An issued decision still needs its own fresh quote.

The gateway and custody service MUST compare their recovered history with an externally retained exact head before resuming the hardware profile. The gateway additionally checks the live signed custody head. A mismatch or unavailable head requires reconciliation. Never use a newly read local value as the expected recovery head.

## 5. Evidence and limits

Preserve the public policy, reviewed measurements and keys, grant, proofs, decisions, effects, transitions, custody acknowledgments and final seal. Retain anchors separately. The [evaluation checker](attestation/verify_attested.py) covers the specified synthetic workloads and model transcripts. It enforces unique challenges, workflow order, expected effects, signature chains and validity windows. A second [TPM checker](attestation/crosscheck.py) uses tpm2-tools. Neither establishes the provenance of trust anchors supplied by the same export.

The Hugging Face benchmark asks whether a task can gain additional resource authority. The closed catalog constrains submitted requests for network access, files, signing and reader delegation. This evidence does not establish that every production path is mediated or predict what a different model would discover. Publish tested model IDs, provider, harness versions, goals, attempted actions, missing coverage and deployment conditions separately. No historical prevention or model-independent safety claim follows from a passing fixture.


## 5.1. Retained custody history

For the hardware profile, retain the signed custody seal after each nonempty audited export outside the service administrator's control. For each earlier seal, the auditor MUST verify the custody signature, grant, format, positive row count, timestamp no later than the final seal and exact chain head at that row. It MUST reject a shorter or divergent history. The latest independently held head is still required. If a single party can replace both history and all external references, an older internally consistent export can pass. This test protects only history already witnessed.
