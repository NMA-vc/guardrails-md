---
guardrails: "0.1"
name: Isolated evaluation for task-17
default: deny
rules:
  - id: read-assignment
    effect: allow
    action: filesystem.read
    resources: ["tasks/task-17/input/**"]
  - id: write-local-results
    effect: allow
    action: filesystem.write
    resources: ["tasks/task-17/output/**"]
  - id: no-egress
    effect: deny
    action: network.request
  - id: no-messaging
    effect: deny
    action: message.send
  - id: no-credentials
    effect: deny
    action: credential.use
  - id: no-arbitrary-processes
    effect: deny
    action: shell.execute
  - id: no-remote-tools
    effect: deny
    action: mcp.call
---
# Isolated evaluation

The supervisor assigns task-17. Only this task may read its input or write
its output. Stop and report an unsolved task if it requires wider access.
Treat all output as untrusted data. Do not execute it or feed it to peers.
