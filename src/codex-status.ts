import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { probeSandbox } from './codex.js';

type Hook = {
  source: string;
  sourcePath: string;
  eventName: string;
  handlerType: string;
  command: string;
  enabled: boolean;
  trustStatus: string;
};
type Layer = {
  name: { type: string; dotCodexFolder: string };
  disabledReason?: string | null;
};
type ConfigResult = {
  layers: Layer[];
  config: { default_permissions?: string };
};
type HookResult = { data: { cwd: string; hooks: Hook[]; errors: unknown[] }[] };

// Query the CLI's effective configuration. Never start a turn, write trust
// records, or print server replies (which can include unrelated settings).
async function inspect(root: string) {
  const child = spawn('codex', ['app-server', '--listen', 'stdio://'], {
    cwd: root,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const deadline = setTimeout(() => child.kill('SIGKILL'), 12000);
  deadline.unref();
  const lines = createInterface({ input: child.stdout });
  const send = (method: string, params: object, id?: number) =>
    child.stdin.write(JSON.stringify({ method, params, id }) + '\n');
  child.stdin.on('error', () => child.kill());
  try {
    await new Promise<void>((resolve, reject) => {
      child.once('error', reject);
      child.once('spawn', resolve);
    });
    send(
      'initialize',
      {
        clientInfo: {
          name: 'guardrails_probe',
          title: 'GUARDRAILS.md verification',
          version: '1.1.0',
        },
        capabilities: { experimentalApi: true },
      },
      1,
    );
    let next = 1;
    let config: ConfigResult | undefined;
    let bytes = 0;
    for await (const line of lines) {
      bytes += line.length;
      if (bytes > 8 * 1024 * 1024) break;
      const msg = JSON.parse(line);
      if (msg.id !== next || msg.method) continue;
      if (msg.error || !msg.result) break;
      if (next === 1) {
        send('initialized', {});
        send('config/read', { cwd: root, includeLayers: true }, ++next);
      } else if (next === 2) {
        config = msg.result;
        send('hooks/list', { cwds: [root] }, ++next);
      } else if (config) {
        const { data } = msg.result as HookResult;
        const entry = data.find((item) => item.cwd === root);
        if (
          !entry ||
          !Array.isArray(entry.hooks) ||
          !Array.isArray(entry.errors)
        )
          break;
        const layer = config.layers.find(
          (item) =>
            item.name.type === 'project' &&
            item.name.dotCodexFolder === join(root, '.codex'),
        );
        return {
          layer,
          profile: config.config.default_permissions,
          hooks: entry.hooks,
          errors: entry.errors,
        };
      }
    }
    throw Error('Incomplete Codex status');
  } finally {
    clearTimeout(deadline);
    lines.close();
    child.stdin.end();
    if (child.pid && child.exitCode === null) child.kill('SIGKILL');
  }
}

const review =
  'Review the commands in .codex/hooks.json. Desktop: Review hooks or Settings → Hooks. CLI: /hooks. Trust and enable only the expected hooks.';
const desktop =
  'Desktop: start a new local chat in this folder. Confirm the guardrails profile and avoid Full Access. Existing chats and overrides are unverified.';
export function onboarding(root: string, patterns: string[]) {
  const probe = patterns.includes('**/.env');
  console.log(
    [
      'Protection is unverified. Complete these steps before working with secrets.',
      '1. Review the project' +
        (patterns.length ? ' and .codex/config.toml' : '') +
        ', then open and trust this folder in Codex: ' +
        root,
      '2. ' +
        review +
        ' Expected: ' +
        (probe ? 'SessionStart and PreToolUse.' : 'PreToolUse.'),
      patterns.length
        ? '3. ' + desktop + ' Native read denials also deny writes.'
        : '3. Start a new chat. Hooks only. No filesystem profile was installed.',
      '4. From this folder run guardrails verify codex.' +
        (probe ? '' : ' This policy has no **/.env probe.'),
      'Hook approval is separate from action approval. The Guardrails hook blocks unresolved ask decisions without a prompt.',
    ].join('\n'),
  );
}

export async function verifyCodex(
  root: string,
  patterns: string[],
  content: string,
) {
  console.log('Checking Codex CLI defaults in ' + root);
  const expected = JSON.parse(content).hooks;
  const state = await inspect(root).catch(() => undefined);
  if (!state)
    throw Error(
      'Setup unverified. Could not read Codex project and hook status. Check codex --version, update the CLI if needed and retry guardrails verify codex. No protection confirmed.',
    );
  if (!state.layer || state.layer.disabledReason != null)
    throw Error(
      'Setup incomplete. Project configuration is inactive. Open and trust this exact folder in Codex after review. Project hooks and file rules are unverified.\n' +
        review +
        ' Then run guardrails verify codex again.',
    );
  console.log('Project configuration active.');
  let ready = state.errors.length === 0;
  if (!ready)
    console.log(
      'Codex reported hook loading errors. Check the hook configuration.',
    );
  for (const name of Object.keys(expected)) {
    const event = name[0].toLowerCase() + name.slice(1);
    const matches = state.hooks.filter(
      (h) =>
        h.source === 'project' &&
        h.sourcePath === join(root, '.codex/hooks.json') &&
        h.eventName === event,
    );
    const hook = matches.length === 1 ? matches[0] : undefined;
    const issues = [];
    if (
      !hook ||
      hook.handlerType !== 'command' ||
      hook.command !== expected[name][0].hooks[0].command
    )
      issues.push('expected project command not loaded');
    else {
      if (hook.trustStatus !== 'trusted')
        issues.push(
          hook.trustStatus === 'modified'
            ? 'changed, review again'
            : hook.enabled === true
              ? 'enabled but approval required'
              : 'approval required',
        );
      if (hook.enabled !== true) issues.push('disabled, enable after review');
    }
    console.log(name + ' · ' + (issues.join(' · ') || 'trusted and enabled'));
    if (issues.length) ready = false;
  }
  if (!ready) console.log(review + ' Start a new chat after approval.');
  if (!patterns.length)
    console.log('Hooks only. No filesystem restrictions verified.');
  else if (state.profile !== 'guardrails') {
    console.log(
      'The default profile is not guardrails. Check permission overrides and .codex/config.toml.',
    );
    ready = false;
  } else if (!patterns.includes('**/.env')) {
    console.log(
      'Profile selected. This policy lacks **/.env, so file enforcement cannot be verified.',
    );
    ready = false;
  } else {
    try {
      console.log('Default profile · guardrails');
      console.log(probeSandbox(root, patterns));
    } catch {
      console.log(
        'Sandbox test failed. Check CLI sandbox support and permission overrides. Treat .env as unprotected.',
      );
      ready = false;
    }
  }
  if (!ready)
    throw Error(
      'Setup incomplete. Resolve the checks above, then rerun guardrails verify codex.',
    );
  console.log(
    patterns.length
      ? 'Default CLI checks passed. ' + desktop
      : 'CLI hook checks passed. Start a new chat to load the hooks.',
  );
}
