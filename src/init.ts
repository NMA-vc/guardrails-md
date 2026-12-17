import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { stringify } from 'yaml';
import { parsePolicy, type Policy } from './index.js';

// Import only the intersection of exact Claude project paths and our grammar.
// In particular an ignored deny cannot be compensated by importing an allow.
function importDenials(policy: Policy) {
  const path = '.claude/settings.json';
  if (!lstatSync('.claude').isDirectory() || !lstatSync(path).isFile())
    throw Error('Expected regular project settings');
  const { permissions = {} } = JSON.parse(readFileSync(path, 'utf8'));
  const denied: unknown[] = permissions.deny ?? [];
  if (!Array.isArray(denied)) throw Error('Expected a deny list');
  let imported = 0;
  for (const entry of denied) {
    const m =
      typeof entry === 'string' &&
      /^(Read|Edit)\(\.\/([a-zA-Z0-9._/-]+)\)$/.exec(entry);
    if (!m || m[2].split('/').some((s) => !s || s === '..' || s === '.'))
      continue;
    policy.rules.push({
      id: 'claude-deny-' + ++imported,
      effect: 'deny',
      action: m[1] === 'Read' ? 'filesystem.read' : 'filesystem.write',
      resources: [m[2]],
    });
  }
  console.error(
    'Imported ' +
      imported +
      ' exact denials. Skipped ' +
      (denied.length - imported) +
      ' other denials and all grants, prompts and settings. Review both policies.',
  );
}

export function init(importClaude: boolean) {
  if (existsSync('GUARDRAILS.md'))
    throw Error('GUARDRAILS.md exists. Refusing to overwrite.');
  const secrets = new Set(['**/.env', '**/.env.*', '**/*.pem', '**/.ssh/**']);
  const protectedPaths = new Set([
    '**/GUARDRAILS.md',
    '**/.git/**',
    '**/.claude/**',
    '**/.codex/**',
    '**/.pi/**',
    '**/.opencode/**',
  ]);
  let deploy = false,
    remaining = 12000;
  function scan(dir: string, depth: number) {
    for (const entry of readdirSync(dir || '.', { withFileTypes: true })) {
      if (--remaining < 0)
        throw Error(
          'Scan exceeded 12000 entries. Use a reviewed example instead.',
        );
      const name = entry.name;
      if (
        ['.git', 'node_modules', 'target', 'dist', '.venv', 'vendor'].includes(
          name,
        )
      )
        continue;
      const path = dir + name;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (
          /^(infra(structure)?|terraform|k8s|helm|production|deploy|workflows)$/i.test(
            name,
          )
        )
          protectedPaths.add(path + '/**');
        if (depth < 6) scan(path + '/', depth + 1);
      } else if (entry.isFile()) {
        if (/^\.env|\.env$|\.tfstate($|\.)/i.test(name)) secrets.add(path);
        if (/^(deploy|release|publish)([._-]|$)/i.test(name)) {
          deploy = true;
          protectedPaths.add(path);
        }
      }
    }
  }
  scan('', 0);
  const policy: Policy = {
    guardrails: '0.1',
    name: 'Repository starter',
    default: 'ask',
    rules: [
      {
        id: 'protect-secrets',
        effect: 'deny',
        action: 'filesystem.read',
        resources: [...secrets].sort(),
      },
      {
        id: 'protect-settings',
        effect: 'deny',
        action: 'filesystem.write',
        resources: [...protectedPaths, ...secrets].sort(),
      },
      {
        id: 'read-source',
        effect: 'allow',
        action: 'filesystem.read',
        resources: ['README.md', 'src/**'],
      },
      { id: 'block-shell', effect: 'deny', action: 'shell.execute' },
      { id: 'block-patch', effect: 'deny', action: 'filesystem.patch' },
      { id: 'block-remote', effect: 'deny', action: 'mcp.call' },
    ],
  };
  if (deploy)
    policy.rules.push({
      id: 'block-deployment',
      effect: 'deny',
      action: 'deployment.create',
    });
  if (importClaude) importDenials(policy);
  const text =
    '---\n' +
    stringify(policy, { lineWidth: 0 }) +
    '---\n# Repository starter\n\nReview paths before installing. Shell commands are opaque and denied as a class.\n';
  parsePolicy(text);
  writeFileSync('GUARDRAILS.md', text, { flag: 'wx' });
  console.log(
    'Created GUARDRAILS.md from repository names. Review it before installation.',
  );
}
