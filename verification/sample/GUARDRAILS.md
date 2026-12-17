---
guardrails: "0.4"
name: Offline research team
default: deny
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
rules:
  - id: isolated-computation
    effect: allow
    action: compute.run
    resources: ["guardrails/compute"]
    where:
      isolation: gvisor-seccomp-v1
      network: false
      filesystem: false
      subprocesses: false
  - id: delegate-within-budget
    effect: allow
    action: agent.spawn
    resources: ["guardrails/delegate"]
  - id: report-upwards
    effect: allow
    action: message.send
    resources: ["parent", "supervisor"]
---
# Offline research team

Work only with the data assigned to this task. If necessary, stop and request
review. Only the supervisor can issue a new assignment.
