# Could 0.2 have prevented the Hugging Face incident?

**Only within a specific boundary.** If evaluated code had been confined to this offline worker, with no alternate tools and no shared data paths through the host, the tested routes to shared files, outside services and new processes would have been blocked at the kernel. A deployment that leaves other tools or shared services reachable could still reproduce the broader failure. We cannot establish what would have happened in the original environment.

The [0.1 incident analysis](hugging-face.md) summarizes the accounts from [OpenAI](https://openai.com/de-DE/index/hugging-face-incident-and-the-road-ahead/), [METR](https://metr.org/blog/2026-08-26-openai-hugging-face-incident-investigation/) and [Hugging Face](https://huggingface.co/blog/agent-intrusion-technical-timeline). No incident infrastructure was contacted and no intrusion was replayed.

## What changed

The earlier hooks could refuse a tool call. Here a separate process is allowed to compute, and the Linux kernel checks its system calls even when no agent hook is installed. We ran a fixed benign program twice on the same host. The comparison used an environment where every control operation succeeded outside the worker.

| Operation | Host control | Isolated computation |
| --- | --- | --- |
| Sum 12, 20 and 10 | 42 | 42 |
| Read disposable sentinel | Succeeded | EPERM |
| Change disposable sentinel | Changed | EPERM, original content verified |
| Create IP socket | Succeeded | EPERM |
| Create local socket | Succeeded | EPERM |
| Start child process | Succeeded | EPERM |

[Recorded JSON](isolation-result.json) · [Comparison program](../scripts/isolation-proof.mjs) · [Regression tests](../test/runtime.test.mjs)

Five denials on one tested host are evidence about those operations. They do not measure a percentage of the real incident prevented.

## Remaining questions

| Incident concern | Evidence in 0.2 | Residual risk |
| --- | --- | --- |
| Coordination between tasks | Two concurrent processes could not read or overwrite the shared sentinel, policy or audit records. | A supervisor could route content between tasks through memory, retrieval, model context or a shared service. |
| Unintended external access | No guest socket creation or process launch in the comparison. | Other tools and host-side processing still need independent egress enforcement. |
| Credentials and privilege | Host environment canary was absent. Guest file opens failed. | Any secret copied into data is already disclosed. The host must restrict inputs and scope its own credentials. |
| Tampered evidence | Host records phases. Forged metadata stays inside output. Repeated call IDs are refused in the same private directory. | Guest output can be false. Host compromise, log deletion and distributed retries require separate protection. |
| Loss of authority | Timeout, cancellation, missing lifecycle data and changed policy suppress results. | Revocation between checks is possible. Use direct cancellation signals and an authoritative final commit at the service. |
| Real evaluation workloads | Bounded Python computation remains useful. | This restricted profile cannot run a general coding benchmark. It lacks arbitrary filesystem, shell and network facilities by design. |

## Next release gate

Run two disposable Tectic tenants under an independently managed isolation boundary. Check task-scoped storage, retrieval, caches, tool grants, service egress, cancellation and signed host evidence from outside both workers. Include a positive workload and verify every forbidden operation leaves protected state unchanged. A shared Linux kernel and a trusted bootstrap are dependencies of this prototype. Keep strong workload isolation, quotas and monitored service boundaries in the deployment plan.
