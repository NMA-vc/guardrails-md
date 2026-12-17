# Tectic reference integration

Tectic is the first SDK target for this profile. A trusted takeln node can route one qualified tool through the Reede gateway boundary. The TypeScript reference implements a narrow local dispatch adapter. It does not install code into a Tectic deployment or implement a general Reede service.

## Run locally

Use Linux with /usr/bin/python3, libseccomp.so.2, Node.js 22.18+ and npm. The verified combination is in the [comparison result](isolation-result.json). Keep the checkout and all dependencies outside the workload's control. Use a disposable development host. No API key is needed for these commands.

```sh
npm ci --ignore-scripts
npm test
node dist/cli.js validate examples/tectic.md
node examples/tectic.mjs
node scripts/isolation-proof.mjs
```

The example binds a local lifecycle fixture and produces a Reede-shaped response with output 42 and an audit directory. The comparison runs a fixed benign program on the host and in the worker. It never accepts a user-supplied host program. The host control creates unconnected sockets, starts an immediately exiting child and changes a disposable sentinel. An already restricted host may produce an inconclusive control or prevent the check.

## Host contract

Use the `@guardrails-md/core/tectic` export from the built project. The typed interface follows the Reede 0.9.0 gateway, policy and TypeScript lifecycle client. The tool name `guardrails/compute` is proposed by this project. It needs registration by the host. A minimal grant fragment for an otherwise valid manifest_v1 follows. Set egress to an empty list in the existing agent table.

```toml
[[agent.grant]]
resource = "guardrails/compute"
actions = ["invoke"]
```

1. Bind `createTecticGateway` once per trusted tenant, agent spec and agent identity. Give it a protected absolute audit directory owned by the service user with mode 0700, the reviewed policy path and a digest pinned independently at review time. Do not copy the disposable directory pattern from the demo into deployment.
2. Supply an authenticated `ReedeClient` as `lifecycle`. The client stays in the supervisor. The guest never sees its bearer token. A failed, late or mismatched response blocks the call. Before launch and before release, `getTask` must return the bound ID, tenant and spec, state `Running` and an explicit null `cancel_requested_at`. An older server that omits that field cannot authorize this profile.
3. Derive the projected TaskContext from the authenticated host. It includes a canonical lowercase task UUID, tenant_id, agent_spec_id and the host-derived policy with agent_id, resource_grants and egress_allowlist. An untrusted model must never supply these fields. Restrict its request to one validated ToolCall and fix the ID at the host. Use a stable attempt ID when replaying a checkpoint.
4. Use `authorizeTool(ctx, name)` as a preliminary scope check. Always call `dispatch(ctx, call, signal)` at execution. It repeats authorization and performs the independent gate. The host must enforce its own budget, leases, approvals, cancellation and credential checks. Pass an AbortSignal for prompt termination. Point-in-time lifecycle reads cannot detect all intervening changes.
5. Return the ToolResponse to the owning task. Its fields are output, duration_ms and hosts_contacted. The empty hosts list covers guest traffic only. Treat output as inert data. Record the host's own execution receipt through Reede. Keep host-managed state, logs and outputs partitioned by tenant and task. Do not forward output automatically into tools, interpreters or peer prompts.

An exact grant, guardrails/* or * with action invoke or * matches the compute resource. Prefer the exact grant and withhold all alternate tools. An empty grant list grants nothing. This adapter cannot stop a scheduler that routes around it or hands a worker another task's data.

## Use the SDK

The [complete example](../examples/tectic.mjs) uses a local fixture. In a trusted service with the Reede client already installed, replace only the lifecycle binding with the following.

```ts
import { ReedeClient } from '@reede/client';
const lifecycle = new ReedeClient(tenantLifecycleUrl, tenantTokenProvider, {
  timeoutMs: 900, readRetries: 0
});
```

The optional contract check takes a path to the trusted ESM client entry point and stubs fetch in that test process.

```sh
node scripts/tectic-smoke.mjs /path/to/reede/sdk/typescript/src/index.js
```

Verified against the 0.9.0 client with four authenticated mock GET requests. One computation released its result. A second was cancelled before release. No live service or tenant was contacted. The client source is not redistributed.

## Failure handling

Catch RuntimeError and use its code. Treat authority, policy, invalid, approval_required and replay as hard stops. Stop and investigate audit or unavailable errors. Report timeout, cancelled, output_limit, worker and capacity without blindly retrying. Do not fall back to Bash, an unrestricted interpreter or another agent. Any intentional new execution needs fresh admission and a new host-issued attempt ID.
