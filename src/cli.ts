#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { evaluate, type Action, type Policy } from './index.js';
import { normalize, readPolicy } from './normalize.js';
import { client, install } from './install.js';
import {
  checkConfig,
  checkPaths,
  claudeProfile,
  codexProfile,
  probeSandbox,
} from './codex.js';
import { init } from './init.js';

const [cmd, ...args] = process.argv.slice(2);
const help = `guardrails init [--import-claude]
guardrails lint [FILE]
guardrails check|explain ACTION RESOURCE [ATTRIBUTES_JSON] [--policy FILE]
guardrails install claude|codex|pi|opencode
guardrails verify codex    # project, hook approvals and default CLI sandbox
Exit 0 = success or allow, 2 = ask, 3 = deny, 1 = invalid`;
function describe(p: Policy, a: Action) {
  const d = evaluate([p], a);
  const winners = p.rules.filter(
    (r) => d.matched_rules.includes(r.id) && r.effect === d.decision,
  );
  const why =
    d.reason === 'incomplete'
      ? 'missing or mistyped required fact'
      : d.reason === 'default'
        ? 'no rule matched, using default'
        : winners.map((r) => r.id).join(', ') +
          ' matched ' +
          a.action +
          ' ' +
          a.resource;
  return { ...d, why };
}
function codexStart() {
  const [root, pin] = args;
  try {
    if (!/^[a-f0-9]{64}$/.test(pin) || realpathSync('.') !== root)
      throw Error();
    const event = JSON.parse(readFileSync(0, 'utf8'));
    if (
      event.hook_event_name !== 'SessionStart' ||
      realpathSync(event.cwd) !== root
    )
      throw Error();
    const profile = codexProfile(
      readPolicy(join(root, 'GUARDRAILS.md'), pin),
      pin,
    );
    checkConfig(root, profile.config);
    checkPaths(root, profile.patterns);
    const status = probeSandbox(root, profile.patterns);
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'SessionStart',
          additionalContext: status,
        },
      }),
    );
  } catch {
    const message =
      'GUARDRAILS.md: cannot verify the default Codex CLI sandbox. Run guardrails verify codex from a terminal in the project before using real data.';
    console.log(
      JSON.stringify({
        systemMessage: message,
        hookSpecificOutput: {
          hookEventName: 'SessionStart',
          additionalContext: message,
        },
      }),
    );
  }
}
function hook() {
  const [name, root, pin] = args;
  let decision = 'deny',
    reason = 'GUARDRAILS.md: deny · invalid action, path or policy pin';
  try {
    const host = client(name);
    if (!/^[0-9a-f]{64}$/.test(pin) || realpathSync(root) !== root)
      throw Error();
    const event = JSON.parse(readFileSync(0, 'utf8'));
    if (
      (host === 'claude' || host === 'codex') &&
      event.hook_event_name !== 'PreToolUse'
    )
      throw Error();
    const p = readPolicy(join(root, 'GUARDRAILS.md'), pin);
    const a = normalize(host, event, root);
    const d = describe(p, a);
    if (host === 'codex' && d.decision === 'allow') {
      const { config, patterns } = codexProfile(p, pin);
      try {
        checkConfig(root, config);
        if (a.action === 'shell.execute') checkPaths(root, patterns, 6000);
      } catch {
        reason =
          'GUARDRAILS.md: deny · Codex profile or protected path changed';
        throw Error();
      }
    }
    if (
      host === 'claude' &&
      a.action === 'shell.execute' &&
      d.decision !== 'deny'
    ) {
      try {
        checkPaths(root, claudeProfile(p).patterns, 6000);
      } catch {
        reason = 'GUARDRAILS.md: deny · protected path has an alias';
        throw Error();
      }
    }
    decision = d.decision;
    reason = 'GUARDRAILS.md: ' + decision + ' · ' + d.why;
    if (
      decision === 'ask' &&
      host !== 'pi' &&
      !(host === 'claude' && event.permission_mode === 'default')
    ) {
      decision = 'deny';
      reason += ' · no guaranteed prompt, blocked';
    }
  } catch {
    /* malformed or unsupported operations are refused */
  }
  if (name === 'claude' || name === 'codex') {
    console.log(
      JSON.stringify(
        decision === 'allow'
          ? {}
          : {
              hookSpecificOutput: {
                hookEventName: 'PreToolUse',
                permissionDecision: decision,
                permissionDecisionReason: reason,
              },
            },
      ),
    );
  } else console.log(JSON.stringify({ decision, reason }));
}

try {
  if (cmd === 'hook') hook();
  else if (cmd === 'codex-start') codexStart();
  else if (cmd === 'verify' && args.length === 1 && args[0] === 'codex')
    await install('codex', true);
  else if (cmd === 'install' && args.length === 1) install(client(args[0]));
  else if (
    cmd === 'init' &&
    (!args.length || (args.length === 1 && args[0] === '--import-claude'))
  )
    init(!!args.length);
  else if (cmd === 'lint' && args.length <= 1) {
    const p = readPolicy(args[0] ?? 'GUARDRAILS.md');
    console.log(
      'Valid ' +
        p.guardrails +
        ' · ' +
        p.rules.length +
        ' rules · default ' +
        p.default,
    );
  } else if (cmd === 'check' || cmd === 'explain') {
    const file =
      args.at(-2) === '--policy' ? args.splice(-2)[1] : 'GUARDRAILS.md';
    if (args.length < 2 || args.length > 3) throw Error(help);
    const p = readPolicy(file);
    const [action, resource, attrs = '{}'] = args;
    const d = describe(p, {
      id: 'cli',
      version: p.guardrails,
      action,
      resource,
      attributes: JSON.parse(attrs),
    });
    if (cmd === 'explain')
      console.log(
        d.decision +
          ' · ' +
          d.why +
          '\nMatches: ' +
          (d.matched_rules.join(', ') || 'none') +
          '\nStrongest effect wins: deny > ask > allow.',
      );
    else console.log(d.decision);
    process.exitCode = { allow: 0, ask: 2, deny: 3 }[d.decision];
  } else if (cmd === '--help' || cmd === '-h') console.log(help);
  else if (cmd === '--version')
    console.log(
      'guardrails 1.1.0 · policy 0.1 · specification set through 0.14',
    );
  else throw Error(help);
} catch (e) {
  console.error(e instanceof Error ? e.message : 'Invalid input');
  process.exitCode = 1;
}
