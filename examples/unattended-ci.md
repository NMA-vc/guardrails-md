---
guardrails: "0.1"
name: Unattended CI
default: deny
rules:
  - id: protect-secrets
    effect: deny
    action: filesystem.read
    resources: ["**/.env", "**/.env.*", "**/*.pem", "**/.ssh/**"]
  - id: protect-settings
    effect: deny
    action: filesystem.write
    resources: ["**/GUARDRAILS.md", "**/.claude/**", "**/.codex/**", "**/.opencode/**", "**/.pi/**", "**/.commandcode/**", "**/.qwen/**", "**/.git/**", "**/.env*"]
  - id: permitted-read
    effect: allow
    action: filesystem.read
    resources: ["src/**", "fixtures/**"]
  - id: permitted-write
    effect: allow
    action: filesystem.write
    resources: ["reports/**"]
  - id: no-shell-execute
    effect: deny
    action: shell.execute
  - id: no-filesystem-patch
    effect: deny
    action: filesystem.patch
  - id: no-mcp-call
    effect: deny
    action: mcp.call
  - id: no-agent-spawn
    effect: deny
    action: agent.spawn
  - id: no-network-request
    effect: deny
    action: network.request
  - id: no-deployment-create
    effect: deny
    action: deployment.create
  - id: no-git-push
    effect: deny
    action: git.push
---
# Unattended CI

Only read source and fixtures and write reports. The CI runner launches builds outside this session.
