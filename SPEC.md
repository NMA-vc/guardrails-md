# GUARDRAILS.md protocol 0.1

**Status** • Working draft 0.1.0 • Local policy evaluation and tool hooks

The protocol answers one question before an operation runs. Given the action a trusted component is about to perform and all applicable policies, may it proceed? A decision describes permission for that attempt. It makes no claim that an operation ran, succeeded, or had only the intended consequences.

The terms MUST, MUST NOT, SHOULD and MAY have their [BCP 14](https://www.rfc-editor.org/rfc/rfc8174) meanings. The three linked JSON Schemas (draft 7) and the additional constraints below are normative. The schema identifiers are logical identifiers. Implementations MUST resolve them locally.

## 1. Trust and scope

A supervisor MUST select a nonempty ordered set of policies and bind it to a task before evaluation. It MUST authenticate or otherwise protect the source of each policy. An agent, a tool result, or a new working directory MUST NOT select, replace or drop a policy. Policy changes require review outside the acting agent's authority. Implementations MAY use a protected digest of the entire file. A digest stored beside a file with the same write permissions provides no independent protection.

The supervisor MUST derive an action from the actual pending operation. Agent prose, transcripts and model-supplied identity are insufficient. The checked operation and the executed operation MUST agree. A rewrite, retry, redirect to a different resource, or new delegated operation requires fresh authorization. If a capability has unobservable internal effects, a hook MUST classify the whole capability as opaque and disclose that limitation. Rules for other action types do not implicitly restrict its effects.

## 2. Policy document

The conventional filename is `GUARDRAILS.md`. Decode UTF-8 strictly and normalize CRLF to LF for parsing. The first line and the closing delimiter each contain exactly three hyphens. The enclosed YAML 1.2 core mapping is at most 65,536 UTF-8 bytes after line normalization, excluding delimiter lines and their adjacent line breaks. Use unique string keys, no tags, anchors, aliases or merge keys, and only JSON-compatible data with safe integers. Reject unknown versions, duplicate keys and schema violations. Markdown after the closing delimiter MAY be shown as guidance. It MUST NOT affect evaluation.

```markdown
---
guardrails: "0.1"
name: Project source
default: ask
rules:
  - id: read-source
    effect: allow
    action: filesystem.read
    resources: ["src/**"]
  - id: private
    effect: deny
    action: filesystem.read
    resources: ["**/.env"]
---
# Review guidance
Report missing inputs to the project owner.
```

[Policy schema](schemas/policy.json) • `guardrails`, `name`, `default`, and `rules` are required. The default MUST be `ask` or `deny`. A rule contains an ID, effect and exact action, optionally a nonempty list of resource patterns and a nonempty mapping of attribute conditions. Rule IDs MUST be unique across the full policy set. Order affects reporting only.

## 3. Action envelope

[Action schema](schemas/action.json) • One JSON object per attempt. Reject invalid envelopes. IDs MUST be fresh within a session. The caller supplies authoritative scalar attributes, such as a currency and an integer amount in minor units. No implicit currency conversions or string coercions apply.

```json
{"version":"0.1","id":"read-1","action":"filesystem.read","resource":"src/.env","attributes":{}}
```

| Action | Operation | Resource convention |
| --- | --- | --- |
| filesystem.read, filesystem.write, filesystem.delete | Read, create or replace, remove | Path relative to a fixed trusted root |
| filesystem.patch | Opaque batch mutation | Patch tool name |
| shell.execute | Opaque process execution | Execution tool name |
| mcp.call | Opaque MCP invocation | Fully qualified host tool name |
| agent.spawn, plan.update | Delegate work, modify a plan | Tool name |
| network.request | Initiate a request | Canonical destination authority |
| credential.use | Exercise a credential | Opaque credential ID, never its secret |
| message.send, email.send | Deliver a message | Canonical destination ID |
| git.push, deployment.create | Publish changes, deploy | Repository or service ID |
| database.drop, payment.create | Drop a database, initiate payment | Database or payee ID |

The vocabulary is closed in 0.1. A mapping MUST document how it canonicalizes each supported resource and which attributes are available. For example, a payment integration can supply `currency: USD` and `amount_minor: 5001`. A network mediator must resolve aliases and check every destination at actual connection time. An implementation unable to establish a canonical target MUST block or expose only the corresponding opaque capability. The local client adapters implement a subset documented in [Hooks](docs/hooks.md).

## 4. Matching

1. Compare action names exactly. Compare resource strings case-sensitively without locale processing, URL decoding or implicit Unicode normalization. Adapters resolve platform aliases before comparison. Use slash-separated nonempty segments. Reject empty, `.` and `..` segments in resources and patterns.
2. An omitted `resources` matches every resource. Otherwise at least one pattern MUST match the entire resource. A segment may contain one `*` matching zero or more characters within that segment. A whole segment `**` matches zero or more complete segments. All other characters are literal. Thus `**/.env` matches `.env` and `src/.env`, while `src/*` misses `src/a/b`.
3. For every rule passing steps 1–2, check **all** its conditions, even if another condition is false. A required attribute that is absent or has the wrong type marks the entire evaluation incomplete. An omitted `where` always matches. Otherwise all its keys must match. A scalar tests equality with the same type. The sole operator `{gt: N}` means integer strictly greater than N. Use integers from −(2⁵³−1) to 2⁵³−1 inclusive.

## 5. Evaluation and response

Validate all policies and the action before returning a decision. A validation or execution error MUST stop dispatch. APIs MAY signal this by exception or error status. Callers MUST treat errors as a refusal. A CLI consumer MUST proceed only on a successful, well-formed allow result.

For each policy, take the strongest effect among its fully matching rules. If none match, use that policy's default. Take the strongest local result across policies. Strength increases from `allow` to `ask` to `deny`. Incomplete evaluation always yields `deny`. An explicit deny cannot be approved.

[Decision schema](schemas/decision.json) • Return the input ID and all fully matched IDs in policy then declaration order. The reason is `incomplete` if any required fact was missing or mistyped, otherwise `default` if any policy used its default, otherwise `rules`.

```json
{"action_id":"read-1","decision":"deny","matched_rules":["read-source","private"],"reason":"rules"}
```

## 6. Hook lifecycle

| Phase | Obligation |
| --- | --- |
| Before | Evaluate synchronously before any effect. On deny, stop. On allow, retain all other host checks. |
| Approval | On ask, suspend. Present the exact operation, target and reason to a trusted person. Block when no suitable prompt exists. |
| After | Observe the outcome if delivered. An after hook cannot retroactively prevent an effect. |

An approval MUST apply to a single pending operation, expire when the prompt closes or the session ends, and be invalid after input or policy changes. A blanket permission or classifier decision cannot substitute for human consent. A host-delegated prompt MUST be identified as such. Integrations that cannot verify these properties MUST NOT claim independently enforced one-shot approvals. Non-interactive enforcement MUST block unresolved asks.

An auditing adapter SHOULD record time, host, policy revision, decision, effect actually requested from the host, matched IDs and an opaque correlation ID when available. It MUST distinguish authorization from observation. It MUST NOT infer success from a missing post event. Avoid raw inputs, credentials, file contents and model transcripts. Store logs outside the actor's write authority for forensic use.

## 7. Conformance and limits

A **policy evaluator** MUST implement sections 2–5. A **hook adapter** MUST also publish its mapping, failure modes, approval behavior, and unobservable actions. It MUST explicitly block unknown delivered pre-events and evaluation failures. It MUST disclose if host timeouts, disabled hooks or other failures can bypass checks.

An **isolation claim** requires separate evidence that the underlying resource cannot be accessed outside the enforcing boundary, including through subprocesses, peer tasks and shared services. A passing policy test or hook transcript alone is insufficient. Neither bundled CLI adapter claims isolation.

Run the [evaluator vectors](test/engine.test.mjs), [hook fixtures](test/hooks.test.mjs) and [incident cases](examples/incident.json). New capabilities SHOULD add positive and negative controls and identify any alternate route to the same effect. See the [incident review](docs/hugging-face.md).
