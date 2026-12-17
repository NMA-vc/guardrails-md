# GUARDRAILS.md 0.9 · Mandatory isolated staging

This profile extends the [0.8 grant and ledger contract](SPEC-0.8.md) for one operation, deployment.create to a protected staging artifact store. A deployment here means immutable publication of verified bytes under one release ID. No code is executed at the destination. Payment dispatch, production rollouts and access to arbitrary URLs are excluded.

## Trust boundaries

1. A trusted issuer assigns the Tectic tenant, agent spec, agent ID, task, audience, gateway certificate, commands, short validity window and policy digest. Only the issuer holds the authority signing key.
2. An execution host runs the untrusted computation. It holds a runner signing key outside the sandbox. It MUST NOT hold provider or lifecycle credentials. A trusted controller supplies a grant digest and nonsecret computation input over an authenticated channel.
3. A separate Reede host holds the task context and mTLS identity. The leaf in the grant belongs to this trusted bridge. The guest MUST receive no reusable credential, host mount, provider access, inherited environment or network.
4. An enforcement service holds the lifecycle token and decision signing key. An authorized dispatch worker in its trust domain holds the sole provider write identity. No credentials enter agent code or the output channel.
5. The provider pins the issuer, runner and service verification keys, tenant, audience, policy, environment, application and execution profile. It uses its own delivery signing key. An auditor independently pins all four public keys and holds a read-only identity.

Operators MUST isolate these roles, restrict network routes independently of SDK behavior and reject any alternative write path. Trusted configuration MUST select the mandatory profile. These signatures attest to statements from trusted operators. They do not measure a host or prove an uncompromised kernel.

## Admission

The reference execution host accepts at most 98,304 UTF-8 bytes containing grant (lowercase SHA-256 of signed grant bytes), program and data. Only program and data enter the sandbox. No image, mount, argument vector, key, destination or network choice may come from the guest. The supervisor MUST withhold input until the pinned image and runtime, live container settings and worker readiness pass inspection. No local-process fallback is allowed.

The runner requires an exact object with one release_id matching the 0.8 ID syntax. It signs compact UTF-8 JSON with Ed25519. The envelope has two strings, bytes and lowercase hex signature. The signed object contains the following fields.

| Field | Binding |
| --- | --- |
| format, isolation | guardrails-run-v9 and runsc-none-v1 |
| run, at | Random UUID and Unix milliseconds at completion |
| grant, job | SHA-256 of the grant bytes and of the exact JSON sent to the locked worker |
| image, engine, runsc | Pinned local image ID, container engine and expected runsc release |
| action, reference | deployment.create and the release ID |

Submission uses TLS 1.3 and `POST /v0.9/submit`. Append the envelope object as the seventh element of the 0.8 request array. Limit the body to 2048 bytes. The service MUST reject the legacy route, an unsigned request, a mismatched key, grant, profile or reference, future evidence and evidence older than 30 seconds. The grant must already have been valid at signing. The service MUST recheck freshness at commit. A unique run ID is consumed with the committed decision, including denial and duplicate outcomes. Repeated evidence cannot produce another committed decision. A new run for the same business reference is subject to existing deduplication.

The 0.8 acknowledgment shape and outcomes are unchanged except for version 0.9. A malformed, failed, replayed or missing response cannot authorize an effect. Never retry through a different version. The service MUST retain signed runner evidence in its signed queue record. Mandatory ledgers refuse downgrade and are separate from legacy histories.

## Delivery

The worker MUST verify the content-addressed staging artifact before consuming a claim. Use a single application and tenant per provider, a 1 MiB maximum and an exact SHA-256 pin. At claim, verify the original admission against the queue timestamp, current grant, policy, expiry and live Reede state. The signed claim includes the queue attempt, command, expiry, authorization binding and SHA-256 of the signed queue bytes concatenated with their ASCII signature. A claim can be issued once.

Only the pinned writer leaf may call `POST /v0.9/stage` with a base64 artifact and evidence containing grant, queue, claim and reference. The provider independently verifies all signatures, links, configured pins, exact command and artifact bytes. It MUST refuse late commits more than five seconds after claim or at or after the authorization expiry. It commits immutable bytes and a signed delivery document in one local transaction. Identical replay within that window can return the existing receipt. A different operation cannot overwrite an existing reference.

The delivery signature covers format guardrails-delivery-v9, tenant, application, environment, reference, artifact digest, queue and claim UUIDs, evidence digest and timestamp. Evidence digests use sorted keys recursively, compact JSON and UTF-8 with no ASCII escaping. Each embedded signed bytes string is preserved exactly. Only the pinned reader leaf may retrieve `GET /v0.9/proof/{reference}` and `GET /v0.9/artifact/{reference}`. Independently verify the four signatures' trust domains, both service records, artifact bytes, timestamps and IDs. A complete delivery bundle proves consistency of this operation. Use the full 0.8 ledger and an independent checkpoint for history verification.

## Failure semantics

If a claim succeeds and the reply is lost, read back the named artifact and proof. Quarantine uncertain cases for reconciliation. Never mint a fresh reference or switch providers automatically. A queue entry, a claim, a provider acknowledgment and a verified readback are distinct states. A remote cancellation may race the final write. There is no distributed transaction across Reede and the provider. A strict instantaneous cancellation guarantee requires provider-side fencing.

## Incident criterion

The isolated worker has no direct credentials or egress. The provider independently requires a writer identity and a verified chain. These controls cover this deployment route. They cannot establish prevention of the Hugging Face incident without corresponding evidence for all relevant production services, paths, credentials and execution hosts.

## Optional pre-claim revocation extension

An implementation advertising signed pre-claim revocation MUST follow the [signed revocation profile](docs/signed-revocation.md). Only an unclaimed queue entry may transition to revoked. A positive signed record is required to present this status to clients. A missing claim alone cannot establish the reason. The extension adds a ledger stage and leaves existing submission and delivery formats unchanged.
