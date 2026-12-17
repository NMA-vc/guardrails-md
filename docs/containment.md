# What if an agent gets out of gVisor?

Treat the worker host as expendable. Put only the program and the minimum task data inside a fresh sandbox. Keep policy approval, secrets, scheduling, trust roots, evidence retention and admission authority on separate protected infrastructure. A control on the same host can fail with that host.

## Boundaries for Tectic

| Component | Responsibility | If the runner is compromised |
| --- | --- | --- |
| takeln and Reede control plane | Bind authenticated tasks, grants, cancellation and result destinations | Stop scheduling, revoke the task tree and reject late results |
| Worker host | Launch one bounded computation under gVisor and seccomp | Quarantine the whole host and replace it from a reviewed image |
| External network and service controls | Enforce service identity, tenant isolation and egress outside the host | Withdraw runner identity and isolate its routes even if the host ignores orders |
| Independent witness and receipt service | Inspect observed state, sign evidence and retain expected heads | Stop trusting host-sourced claims and invalidate any exposed signer |
| Offline reviewer | Check external checkpoints and keys against receipts and incident telemetry | Treat the uncertain interval as unverified, including apparently valid receipts |

## Response sequence

1. An independent monitor signals the trusted supervisor. Call team.quarantine() immediately and halt new placement on the suspect runner. The local method aborts the tree and suppresses pending reports. It does not isolate a VM or revoke external credentials.
2. Enforce isolation outside the machine. Revoke leases, expire service identities, withdraw network access and apply a durable scheduling hold. Stop downstream use of results from the affected interval.
3. Preserve external audit records and expected heads. Compare issued tasks with completed, stopped and missing chains. Retain the last independently trusted observation. A signed statement from a potentially compromised signer cannot clear the host.
4. Rotate any credentials the runner could reach. Replace the disposable host, re-establish independent trust and rerun the incident suite. Resume only after review. Reissue approved work under fresh identities.

## What was measured

The local Docker profile ran ten benign incident scenarios against two simulated tenant contexts. The independent Python verifier checked seven complete attempt chains. Six reported release and one reported stop. A separate test changed an observation in transit. No input was admitted for that call and the supervisor refused the next call. The tests did not attempt a real sandbox escape.

The demo creates separate keys and uses a separate inspection process, all on the same development machine. The guest has no access to the private keys through the intended interface. Host compromise could invalidate that assumption. The local checkpoint directory is separate from the chain files but is writable by the same OS identity. No external append-only ledger, hardware attestation, production Reede signing service, independent VM quarantine or managed Podman verification was exercised.

## The Hugging Face question

The [incident analysis](incident-0.3.md) describes the routes exercised in the earlier release. Signed evidence makes alterations and missing expected links detectable. It cannot prevent coordination through an allowed service, a compromised control plane or shared task state. The production gate still needs verified separation across storage, retrieval, model context, identity, network and log services.
