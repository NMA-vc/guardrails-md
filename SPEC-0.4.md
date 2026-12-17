# GUARDRAILS.md 0.4

**Developer preview • Signed policy and verifiable computation**

The [team supervisor](SPEC-0.3.md) now supports a signed execution profile for the Tectic reference integration. This profile covers individual compute attempts. It adds a policy authority, an observation of the running container and a two-record Reede receipt chain. The model and guest have no signing interface.

The [policy](schemas/0.4/policy.json), [action](schemas/0.4/action.json) and [decision](schemas/0.4/decision.json) schemas use version 0.4. The 0.3 delegation rules and 0.2 worker restrictions continue to apply. An evaluator result alone MUST NOT be interpreted as signed admission. The original 0.1 client hooks have no signing authority.

## 1. Trust

Three distinct Ed25519 public keys MUST be provisioned outside the evidence bundle. Distribute a protected trust record with the exact tenant, agent, spec, positive integer revision, image ID, policy digest, policyKey, witnessKey, receiptKey and revoked key list. Keys are lowercase hex encodings of the raw 32-byte public keys. Signatures are lowercase hex encodings of 64 bytes. All three keys MUST be distinct, authorized and absent from the revocation list. Keys supplied by a guest or an evidence producer together with its own proof are insufficient to establish trust.

The reference binds one exact revision and digest. Protect the current trust record against rollback. Rotate keys through the trusted control plane. Changes to the trust file invalidate an active supervisor. A fresh supervisor requires a new admission. Preserve trusted prior records for historical review and apply current revocations when reviewing old evidence.

## 2. Policy signature

The detached [signature envelope](verification/sample/policy.sig.json) contains body, signer and signature. Sign the canonical UTF-8 bytes of body directly with Ed25519. The format is guardrails-policy-v4. The body binds tenant, agent, spec, revision, image, from, until, digest and parsed. Image is the approved immutable local image ID. Times are integer Unix milliseconds with inclusive start and exclusive end. The digest covers the entire original Markdown file, including prose and original line endings, using SHA-256. The parsed field is SHA-256 of the canonical parsed YAML header.

Canonical objects have ASCII keys sorted lexically, arrays retain order and JSON has no insignificant whitespace. Strings use UTF-8 JSON string quoting, without Unicode normalization. Numeric fields are safe integers. Encode hashes as lowercase hexadecimal. Parsers MUST reject unsupported values. Use quoted strings for ambiguous YAML scalars. The offline implementation rejects a different parse through the parsed digest. Keep JSON inputs free of duplicate names.

The supervisor MUST check authority before creating the team, on policy reads, before handing off job bytes and before releasing output. An unsigned 0.4 document cannot start a 0.3 team. A valid older signature on a superseded revision is insufficient. Offline historical verification checks validity at the recorded observation and receipt times. These times are assertions by signers, without a trusted timestamp service.

## 3. Check outside the guest

A trusted supervisor reserves a fresh attempt and resolves its ancestry from its own handles. The attempt ID is SHA-256 of the JSON array of tenant, task UUID and stable host-issued call ID. The request binds the attempt ID, fresh nonce, tenant, task, reported lineage with granted and effective rights, generated container name, policy envelope digest and SHA-256 of the exact request bytes. The challenge is SHA-256 of this canonical request.

After the trusted worker bootstrap signals readiness, a separate observer queries the container engine for the named running instance. It signs the canonical guardrails-witness-v4 body containing the challenge, name, actual container ID, image, checked time and controls. The supervisor MUST verify the signature, freshness, name, challenge, exact image and all required controls before it sends guest input.

The Docker reference requires runsc, no network or shared IPC, private PID namespace, a read-only root, no mounts, added capabilities or devices, all capabilities dropped, no new privileges, user 65532:65532, a 32-process ceiling, 256 MiB memory configuration and the expected worker entry point. The observer separately checks environment names and rejects host UTS sharing. It queries Docker directly. These are configuration observations at one moment. They do not measure the runtime binary, verify every kernel decision or demonstrate resource-limit enforcement by an underlying cgroup implementation.

The reference requires the observer to finish within three seconds. If observation, verification or the admission checkpoint fails, guest input MUST be withheld. The team is quarantined on evidence failure. There is no downgrade to a plain worker, a different runtime or an unsigned policy.

## 4. Receipts

Each admitted compute attempt has its own Reede v2 chain. Both records have the bound tenant and task. The first is sequence 1 with null prev_hash. The second is sequence 2 and links to the first content_hash. The signer_key_id is the first 16 hex characters of SHA-256 of the receipt public key bytes. Credits and tokens are zero for this local computation. tsa_token is null.

The Reede v2 content hash covers these eleven strings in order.

1. tenant_id
2. task_id
3. payload_summary
4. credits_spent
5. tokens_used
6. reservation_credits
7. prev_hash or empty string
8. sequence_no
9. UTC timestamp with six fractional digits and Z
10. subject_id or empty string
11. signer_key_id

Integers use decimal notation. Prefix each field's UTF-8 bytes with its lowercase hexadecimal byte length and an ASCII colon. Concatenate, hash with SHA-256 and sign the lowercase ASCII hex digest with Ed25519. The [TypeScript producer](src/proof.ts) and [separate Python verifier](verification/verify.py) implement this encoding.

The canonical payload_summary identifies guardrails-execution-v4, the attempt, policy envelope digest and status. The admitted record embeds the request and signed observation. A released record commits to the SHA-256 of the UTF-8 JSON representation returned by the host. A stopped record contains no output. Released means the supervisor authorized handoff. It cannot prove delivery. A rejected request before admission has no complete execution chain.

An independent store MUST acknowledge the expected head before each handoff. The reference checkpoint callback is synchronous and returns the exact stored head. A verifier MUST obtain tenant, task, attempt, final status, count and head from a trusted source separate from the chain. An incomplete chain or a mismatch is inconclusive and cannot authorize use. An externally tracked set of attempts is necessary to detect an entirely missing chain. Input and output commitments may reveal low-entropy values through guessing. Protect them as sensitive metadata.

## 5. Verification boundary

The independent verifier checks the signatures, expected head and length, linkage, scope, validity interval, observed configuration, declared ancestry, monotonic rights and the applicable compute and delegation decisions. It can compare supplied input and output bytes. It does not reconstruct all sibling admissions, validate the total population from a single lineage, authenticate a live lifecycle service or prove that a result is correct. Signatures cover compute attempts, not every delegation, message or rejected proposal. A valid stopped chain is evidence of a reported stop and MUST NOT be consumed as a released result.

A compromised host may falsify observations or misuse locally available keys. The [containment guide](docs/containment.md) distinguishes local tests from an independently trusted deployment. Use the [standalone verifier](verification/README.md) to reproduce an offline check.
