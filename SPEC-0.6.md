# GUARDRAILS.md 0.6 · Review and temporary permissions

Draft, 14 December 2026. This release adds behavior to the client and host adapters. It retains the 0.1 policy schema for coding agents and the 0.2–0.4 Tectic formats.

## Authority

The supervisor carries the policy selection and its digest outside the tool input. A document title cannot enable approvals or audit-only behavior. Every matching global, workspace and project policy must be present, valid and pinned. Named templates must match the installed template bytes. Each named registration has a fresh random generation on first registration or profile switch.

Evaluate each document independently. Record observer results but give those layers no veto or grant. Among enforcing layers, deny outranks ask and ask outranks allow. Default decisions count. Unknown or invalid operations block in enforcing mode. When all layers explicitly observe, deliver the host's normal decision path and record the hypothetical decision or an unmapped event. Invalid registration, invalid policy, unavailable evaluation or audit failure can still block. An allow only defers to host permissions.

A review is eligible only when the effective result is ask, all asking enforcement layers explicitly enable developer review and the action is a mapped single-file read, write or opaque shell call. A hard denial never enters review. A file grant never authorizes a shell command. No command-prefix matching is used. Agent or remote tool delegation receives no grant through this flow.

## Request lifecycle

1. Normalize and validate the event against its host and canonical directory. Bind the request to host, subject, active policy digest, normalized action and resource, native tool name and complete JSON input. Use SHA-256 over UTF-8 JSON of the ordered fields `host, subject, pin, action, tool, resource, input`. The client subject is the canonical directory. The active digest includes all selected registrations and generations. Object member order matters. Changing an argument, host, directory or active digest requires new review. A call ID is deliberately excluded so an identical retry can match.
2. On the first eligible call, queue a random UUID for at most five minutes and block. Identical pending calls share one ID. Limit requests to 8,192 serialized bytes and the queue to 128 entries. Refuse on errors or contention.
3. Present every field to the reviewer in a trusted terminal. Escape control characters, terminal sequences and non-ASCII text. Require the exact confirmation challenge. The trusted SDK may instead implement its own reviewed interface. An expired or changed request cannot be approved. A rejection removes the pending request.
4. Approval replaces the pending body with its digest, ID, lifetime and grant kind. The default grant permits one matching retry within five minutes. Only filesystem reads may repeat within an explicit 1–15 minute window. Windows never slide. Revocation removes an active grant. A subsequent occurrence can request new review.
5. On each retry repeat the authority and policy checks. Serialize local changes with an exclusive lock directory and atomic replacement. Consume a one-use grant before deferring to the host. A native refusal, audit failure or execution error can spend a grant. A grant cannot force execution. Revocation affects future checks. The protocol cannot cancel an action already released.
6. Audit policy decisions separately from disposition. A pending decision is ask with disposition deny. A consumed grant remains ask with disposition defer-to-host. The audit includes grant ID, kind and expiry. It must not include request bodies. Observe-only events use disposition observe.

## Tectic binding

The standalone 0.2 gateway may receive a supervisor-owned approval directory. Its subject is the serialized tenant, agent spec, agent and task ID tuple. It binds the pinned policy and exact serialized program and data. A retry requires a fresh host call ID, live lifecycle, original grant and verified policy. The original task must remain authorized. No review overrides denial, replay, revoked authority or isolation. The 0.3 team and 0.4 signed paths retain their existing handling of ask. They cannot silently inherit a local permission.

## Storage and trust boundary

The local queue directory must be owned by the operator with private permissions. The reference uses 0700 directories and a 0600 queue file. Pending arguments are plaintext and can include commands, content or other sensitive values. Expired records no longer authorize retries and are pruned on subsequent successful queue access. There is no background deletion process. The queue relies on the operating system user, a trustworthy wall clock and local filesystem semantics. Protect backups and terminals. A process with control of the same account could read or alter this state. For independent enforcement keep approval authority outside agent-accessible processes and storage.

An approval covers the exact request, not the contents of files it may subsequently access, environment changes, or downstream effects of code. The key is shared by matching sessions of the same host in the same directory. File contents can change between checks. Run opaque commands in an isolated environment when handling untrusted work. The Tectic signed profile requires separately managed keys, observer and trust configuration. No client profile provides that assurance.
