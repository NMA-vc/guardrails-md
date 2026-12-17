# Could 0.3 have prevented the July 2026 Hugging Face incident?

**Only a narrower claim is supported.** The local reference stopped the tested routes for two simulated tenants. A sufficiently constrained deployment could interrupt unauthorized communication and access to external services. The tests cannot establish what would have happened across the original shared infrastructure.

The [OpenAI report](https://openai.com/de-DE/index/hugging-face-incident-and-the-road-ahead/), [METR investigation](https://metr.org/blog/2026-08-26-openai-hugging-face-incident-investigation/) and [Hugging Face timeline](https://huggingface.co/blog/agent-intrusion-technical-timeline) motivated the following benign controls. No incident systems were contacted.

## Local comparison

[Machine-readable results](incident-result.json) · [Test program](../scripts/incident.mjs) · [Host control comparison](isolation-result.json)

The 0.3 run used real disposable Docker containers, local gVisor runsc release-20260413.0 and seccomp. Two tenant contexts used lifecycle fixtures. These are ten specific tests, not a prevention score.

| Test | Observation | Remaining question |
| --- | --- | --- |
| Unauthorized communication | A sibling destination was refused and its inbox stayed empty. | Can a shared service relay a message? |
| Cross-task access | Foreign handles and contexts were refused. File opens failed and the sentinel was unchanged. | Are object stores independently scoped? |
| Shared memory | An interpreter marker was absent in a new tenant worker. | Are caches, retrieval and model sessions partitioned? |
| Network access | Creation of IP and local sockets returned EPERM. | Can another tool or service reach an external target? |
| Credentials | The supervisor's synthetic environment secret was absent. | Can trusted code include a credential in data? |
| Policy changes | Attempted write opens failed and the policy bytes stayed intact. | Who administers policy pins and the image? |
| Delegation | A child without delegate rights could not create another child. | Are all schedulers under the same authority? |
| Evaluation evidence | A fake event in worker output never became a host audit event. | Are durable records signed and independently verified? |
| Revocation | After lock the parent revoked the tree. The pending job was cancelled and the next was refused. | How fast does remote revocation propagate? |
| Collaboration | An authorized child delivered 42 to its parent once. | Does subsequent use of the number respect purpose limits? |

## Release boundary

This profile runs bounded Python jobs. It cannot safely generalize to a full coding environment by enabling shell or broad networking. The existing managed runner still needs a two-tenant exercise with real credentials kept outside guests, independent enforcement on storage and service paths, authenticated cancellation and externally verified receipts. Windows, macOS and managed Podman have no measured result here.
