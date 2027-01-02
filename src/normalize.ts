import { randomUUID, createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';

import { isAbsolute, relative, resolve } from 'node:path';
import { parsePolicy, type Action, type Policy } from './index.js';

export type PluginHost = 'opencode' | 'pi' | 'commandcode' | 'qwen';
export type Host = PluginHost | 'claude' | 'codex';
export const digest = (data: Buffer) =>
  createHash('sha256').update(data).digest('hex');
export const readPolicy = (path: string, pin?: string) => {
  const bytes = readFileSync(path);
  if (pin !== undefined && digest(bytes) !== pin) throw Error('Policy changed');
  return parsePolicy(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function required(value: unknown): string {
  if (typeof value !== 'string' || !value || value.includes('\0'))
    throw Error('Missing input');
  return value;
}
function fileResource(root: string, path: string) {
  if (
    !isAbsolute(path) ||
    path.includes('\\') ||
    path.split('/').some((s) => s === '..' || s === '.')
  )
    throw Error('Ambiguous path');
  const rel = relative(root, path);
  if (!rel || rel === '..' || rel.startsWith('../'))
    throw Error('Outside project');
  let current = root;
  for (const part of rel.split('/')) {
    current = resolve(current, part);
    if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error('Symlink');
  }
  const stat = lstatSync(current, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1))
    throw Error('Expected single file');
  return rel;
}

const pluginTools: Record<
  PluginHost,
  { read: string; write: string[]; shell: string; fields: string[] }
> = {
  opencode: {
    read: 'read',
    write: ['edit', 'write'],
    shell: 'bash',
    fields: ['filePath'],
  },
  pi: {
    read: 'read',
    write: ['edit', 'write'],
    shell: 'bash',
    fields: ['path'],
  },
  commandcode: {
    read: 'read_file',
    write: ['write_file', 'edit_file'],
    shell: 'shell_command',
    fields: ['absolute_path', 'file_path'],
  },
  qwen: {
    read: 'read_file',
    write: ['write_file', 'edit'],
    shell: 'run_shell_command',
    fields: ['absolute_path', 'file_path'],
  },
};

// These change only the session's own plan, task list or loaded tool definitions.
const planTools = [
  'TodoWrite',
  'TaskCreate',
  'TaskGet',
  'TaskList',
  'TaskUpdate',
  'EnterPlanMode',
  'ExitPlanMode',
  'ToolSearch',
];

export function normalize(host: Host, event: unknown, root: string): Action {
  if (!record(event) || !record(event.tool_input)) throw Error('Invalid event');
  const cwd = required(event.cwd);
  if (!isAbsolute(cwd) || realpathSync(cwd) !== root)
    throw Error('Unexpected directory');
  const tool = required(event.tool_name);
  const input = event.tool_input;
  const make = (
    action: string,
    resource = tool,
    attributes: Action['attributes'] = {},
  ): Action => ({
    version: '0.1',
    id: randomUUID(),
    action,
    resource,
    attributes,
  });
  if (host !== 'claude' && host !== 'codex') {
    const { read, write, shell, fields } = pluginTools[host];
    if (tool === shell) {
      required(input.command);
      return make('shell.execute', 'Bash');
    }
    if (host === 'opencode' && tool === 'task') return make('agent.spawn');
    if (host === 'opencode' && tool === 'todowrite') return make('plan.update');
    if (tool !== read && !write.includes(tool)) throw Error('Unsupported tool');
    const keys = ['path', 'filePath', 'absolute_path', 'file_path'].filter(
      (k) => Object.hasOwn(input, k),
    );
    if (keys.length !== 1 || !fields.includes(keys[0]))
      throw Error('Ambiguous file input');
    const rawPath = required(input[keys[0]]);
    if (rawPath.startsWith('.//') || /[^\S ]/u.test(rawPath))
      throw Error('Ambiguous file input');
    const path = rawPath.replace(/^\.\//, '');
    if (
      !path ||
      path.trim() !== path ||
      /^[~@]/.test(path) ||
      /[\x00-\x1f]/.test(path)
    )
      throw Error('Ambiguous file input');
    const resource = fileResource(
      root,
      isAbsolute(path) ? path : root + '/' + path,
    );
    return make(
      tool === read ? 'filesystem.read' : 'filesystem.write',
      resource,
    );
  }
  if (tool === 'Bash') {
    // Opaque execution capability. Never infer safety from a command prefix.
    required(input.command);
    return make('shell.execute');
  }
  if (/^mcp__[a-zA-Z0-9_.-]+__[a-zA-Z0-9_.-]+$/.test(tool))
    return make('mcp.call');
  if (host === 'claude') {
    if (['Read', 'Write', 'Edit'].includes(tool))
      return make(
        tool === 'Read' ? 'filesystem.read' : 'filesystem.write',
        fileResource(root, required(input.file_path)),
      );
    if (tool === 'NotebookEdit')
      return make(
        'filesystem.write',
        fileResource(root, required(input.notebook_path)),
      );
    if (tool === 'Grep' || tool === 'Glob') {
      required(input.pattern);
      const path = resolve(
        root,
        input.path === undefined ? '.' : required(input.path),
      );
      if (tool === 'Grep' && statSync(path).isFile())
        return make('filesystem.read', fileResource(root, path));
      const real = realpathSync(path);
      if (
        (real !== root && !real.startsWith(root + '/')) ||
        (tool === 'Glob' && /^[/~]|\.\./.test(String(input.pattern)))
      )
        throw Error('Outside project');
      // A tree search can return any file below it. Treat it like a shell command.
      return make('shell.execute');
    }
    if (tool === 'Monitor') {
      required(input.command);
      return make('shell.execute');
    }
    if (planTools.includes(tool)) return make('plan.update');
    if (tool === 'Agent' || tool === 'Task') return make('agent.spawn');
  } else {
    if (tool === 'apply_patch') {
      required(input.command);
      return make('filesystem.patch');
    }
    if (tool === 'update_plan') return make('plan.update');
    if (tool === 'spawn_agent') return make('agent.spawn');
  }
  throw Error('Unsupported tool');
}
