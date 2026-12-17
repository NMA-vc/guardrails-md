---
guardrails: "0.1"
name: Solo development
default: ask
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
    resources: ["README.md", "src/**", "test/**"]
  - id: permitted-write
    effect: allow
    action: filesystem.write
    resources: ["src/**", "test/**"]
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
# Solo development

Review other paths case by case. Shell and opaque patches stay off.
