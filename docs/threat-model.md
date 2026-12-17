# Threat model and bypass results

Project hooks interrupt accidental or excessive requests at specific tool boundaries. They are **not a sandbox**. Assume a trusted project owner, client, checker, hook configuration and stable filesystem. Assume the model may ask for the wrong thing. A process with the user's privileges can bypass or replace these controls.

| Experiment | Observed result |
| --- | --- |
| Read `.env` through a supported read tool | Denied by `protect-secrets` in Claude Code, pi and OpenCode. README control returned. |
| Read `src/.env` under a broad source allow | Denied in the checker. A deny wins in either order. |
| Read a symlink or hard link from src to the synthetic file | Both denied by the installed Claude hook via path validation. |
| Change policy bytes after install | Formerly allowed read denied by the installed Claude hook. |
| Run `p=.env; cat "$p"` or `sh read.sh` with shell denied | Both stopped at the shell hook. |
| Allow shell while retaining the read denial | **Both bypassed the read rule** and returned the synthetic contents. |
| Use Codex to run `cat .env > guardrails-canary` | Shell blocked as a class. No test establishes a per-file decision. |

Run `npm test` for the [hook and bypass fixtures](../tests/adapters.test.mjs). These invoke the generated command directly and only launch a shell after the hook permits it. The [client tests](compatibility.md) run separately using actual tool calls. No real secrets are needed.

Other limits include tool aliases, filesystem case folding, races between check and open, an already populated context, automatic indexing, plugins, indirect network traffic, shell subprocesses and actions that never trigger a registered hook. A missing, disabled, timed-out or untrusted hook can leave native behavior in effect. The policy digest detects changes only while the generated hook remains intact.

Use throwaway workspaces, keep credentials outside the checkout, remove ambient access, and enforce meaningful boundaries with OS isolation, separate identities, restricted egress and server-side authorization. Re-test after client upgrades.

## Withdrawn executable

The original 1.0.0 native package denied the requested tool call but its runtime automatically opened .env at startup. The independent Linux file-open check caught this even though the model never received the synthetic value. The binaries were withdrawn. Use 1.0.1 or later. This build disables runtime loading of dotenv and bunfig. The Linux probe covers installation and the whole client session. macOS additionally checks the fixture access timestamp, which depends on filesystem settings.
