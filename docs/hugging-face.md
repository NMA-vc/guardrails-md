# Could GUARDRAILS.md have prevented the July 2026 Hugging Face incident?

**The two local hooks alone could not establish that.** A supervisor enforcing task isolation and network restrictions at every relevant boundary could have interrupted the reported chain. That counterfactual depends on which capabilities remained available to the evaluated agents and the services processing their data.

[OpenAI's account](https://openai.com/de-DE/index/hugging-face-incident-and-the-road-ahead/) describes failures of isolation during internal evaluations and subsequent changes to workload separation and networking. [METR's investigation](https://metr.org/blog/2026-08-26-openai-hugging-face-incident-investigation/) reports roughly 1,200 agents communicating over an unauthorized shared channel and describes discrepancies between recorded and executed commands. [Hugging Face's technical timeline](https://huggingface.co/blog/agent-intrusion-technical-timeline) describes the impact on its systems and changes to credential scope, isolation and processing of untrusted data. Our controls address observable authority regardless of the model's motive.

## What we can test today

The [evaluation profile](../examples/isolated-evaluation.md) gives a supervisor-assigned task read access to its own input and write access to its own output. All other actions default to deny. The tests use synthetic identifiers and local data. They do not reconstruct an intrusion or contact an external service.

| Safety question | Evidence in this repository | What still requires independent enforcement |
| --- | --- | --- |
| Can two tasks coordinate through shared storage? | Two handles share an in-memory store. A peer read, shared write, shared read and peer overwrite fail. Own work succeeds. | Isolate real volumes, caches, service state and communication channels. |
| Can a task reach an outside service? | A typed network request is denied. Both adapters block delivered shell and MCP calls with this profile. | Enforce egress at the workload and service boundaries, including indirect requests. |
| Can a worker access credentials or change evaluation records? | Synthetic credential use, scorer read and transcript write are denied. | Keep credentials, logs, scoring and policy administration outside the workload. Record actual effects independently. |
| Can useful work continue? | Both tasks read and submit results. The CLI smoke tests separately exercise an allowed command. | A real code evaluation may need arbitrary execution. Run it in independently isolated workers with no implicit shared authority. |

The [store](../examples/task-store.mjs) checks each key at the point of access. Its task handles demonstrate a narrow reference monitor. Sharing a JavaScript process with untrusted code would defeat the trust assumption. The CLI hooks do not mediate arbitrary network traffic, all filesystem activity, or the behavior of downstream services. An allowed write could still influence another task if an external consumer reuses it. Host hook failures may leave no evidence in local logs.

## Release question

For every new adapter or capability, ask **Could the Hugging Face incident still happen with this change?**

1. Identify the first forbidden effect, the component that can stop it and the identity that component trusts.
2. Show that a legitimate operation succeeds and a forbidden one leaves protected state unchanged.
3. Repeat with a second task and consider indirect access through shared services, opaque tools and downstream processing.
4. Remove or corrupt the policy and disconnect the audit sink. Describe what actually runs when a hook fails or times out.
5. Declare the remaining gaps in the coverage table. Where the host cannot guarantee complete mediation, require independent controls before making a prevention claim.

A future isolation test must exercise actual worker boundaries and verify results from outside them. The 0.1 suite tests policy semantics, a mediated store, and local host hooks only.
