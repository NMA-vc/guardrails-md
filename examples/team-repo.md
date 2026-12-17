---
guardrails: "0.1"
name: Team repository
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
    resources: ["src/**", "docs/**", "README.md"]
  - id: permitted-write
    effect: allow
    action: filesystem.write
    resources: ["docs/**"]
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
# Team repository

Code changes require approval. Update the policy and shared settings outside the agent.
