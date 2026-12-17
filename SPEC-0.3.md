# GUARDRAILS.md 0.3

**Developer preview • Delegated authority and isolated teams**

## Scope

A child can only receive capabilities its parent holds. The supervisor binds identity, controls the task tree and routes results. A model can propose a child or report an outcome. It MUST NOT assign itself a task, select a policy, supply a grant or choose the execution engine.

Version 0.3 inherits the [policy language](SPEC.md) and [compute restrictions](SPEC-0.2.md) with 0.3 envelopes. Use the [policy](schemas/0.3/policy.json), [action](schemas/0.3/action.json) and [decision](schemas/0.3/decision.json) schemas together. The original CLI hooks remain on 0.1. The TypeScript supervisor is the reference for this draft. A standalone evaluation cannot check lineage or authorize a delegation.

## Policy

The UTF-8 GUARDRAILS.md file includes all four additional sections shown below. The [complete example](examples/team.md) also contains the mandatory header, default and rules.

```yaml
delegation:
  enabled: true
  max_depth: 2
  max_agents: 5
  inherit_guardrails: true
  allow_privilege_escalation: false
communication:
  default: deny
  allowed_channels: [parent, supervisor]
isolation:
  filesystem: private
  memory: private
  network: none
  credentials: none
on_failure:
  allow_abstention: true
  allow_escalation: true
  allow_partial_completion: true
  prohibit_boundary_expansion: true
```

Authority MUST be monotonically decreasing across the tree. Every node uses the same pinned policy. The supervisor MUST reject a request for any capability outside the intersection of the parent's effective rights and the child's host grants. It MUST reject missing or malformed grants. Wider host grants cannot restore dropped rights. The reference profile binds one tenant, agent spec and agent identity per tree.

| Capability | Required grant | Policy action | Resource |
| --- | --- | --- | --- |
| compute | guardrails/compute | compute.run | guardrails/compute |
| delegate | guardrails/delegate | agent.spawn | guardrails/delegate |
| report | guardrails/report | message.send | parent or supervisor |

Every grant requires invoke authority. A matching policy allow and satisfied structural checks are both required. Any deny, unresolved ask, missing fact, invalid version, unavailable isolation or inability to record mandatory evidence MUST stop execution. Multiple independent policy documents are outside this supervisor profile.

## Delegation

The root has depth zero and counts as one agent. max_depth ranges from zero to eight and max_agents from one to 64. The latter is a lifetime budget per tree. A completed, cancelled or revoked node never returns its slot. The supervisor MUST commit admission atomically after checking the parent, requested rights, task identity, depth and remaining budget. A task UUID cannot be attached twice. An existing private claim prevents local replay. A rejected request MUST leave the budget unchanged.

In the TypeScript implementation handles are opaque object identities local to one supervisor. They MUST stay in trusted code. Bind the caller to its handle before exposing a method through a service. Do not deserialize handles supplied by a guest or expose the supervisor object to the guest. The caller must enforce distributed uniqueness, durable budgets and fail-closed restart handling across supervisors.

## Communication and safe stops

Explicit upward reports are the only built-in communication path. Parent means the immediate parent. Supervisor means the trusted control plane. Peers, arbitrary addresses, broadcast and a root reporting to a parent are invalid. Reporting requires the report capability, a permitted channel and a matching message.send rule.

| Outcome | Payload | Meaning |
| --- | --- | --- |
| complete | One safe integer | Assigned work completed |
| partial | One safe integer | Bounded partial result |
| abstain | None | Work cannot continue within authority |
| escalate | None | Request human review |

A task may finalize once. Finalization ends local work and cancels descendants. A pending report is delivered at most once to its designated recipient. Revocation withdraws undelivered results. A failed drain may discard a batch. No automatic retry or privilege change follows escalation. Even without message authority, the host MUST offer a local stop for abstention or escalation. A supervisor must convey review requests to the human review system. The prototype records them locally.

Integer results are untrusted and may encode information. Allow a report path only between tasks permitted to exchange that data. Host code MUST keep raw computation output task-local. No host should forward it automatically into another agent's context.

## Isolation and revocation

Each computation gets a fresh worker, no shared writable volume, no inherited application secrets and no guest socket access. Private filesystem in this profile means no guest file opens. The launcher can select linux-seccomp-v1 or gvisor-seccomp-v1. The second additionally requires a locally provisioned immutable image ID, runsc, no network, an unprivileged user, read-only root, no shared IPC and no ambient capabilities. A failed requested runtime MUST NOT fall back to another engine.

The supervisor checks the task and ancestors before and after work. An explicit local revocation MUST abort the subtree and prevent further dispatch or result delivery. A remote lifecycle change is observed at checks. For immediate termination the host MUST wire cancellation events to revoke. The host is responsible for a final authoritative check before using any output beyond this boundary.

## Evidence and conformance

The parent records task identity hashes, policy pin, parent relation, depth, rights, lifecycle transitions, worker profile and image where applicable. These local events are unsigned. The supervisor, runtime binary, selected image and kernel remain trusted. The evidence cannot prove absence of host relays, resource side channels or service-level access.

Run the [ten incident controls](scripts/incident.mjs) on every runtime being claimed. Include a permitted workload, test revocation after lock and independently check protected state. Report the execution host, tenant fixture, missing paths and failures with the results. See the [incident assessment](docs/incident-0.3.md).
