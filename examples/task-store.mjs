// A small reference monitor. Only the supervisor holds the store and policies.
// Across a real trust boundary expose these methods through authenticated RPC.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { evaluate, parsePolicy } from '../dist/index.js';

const template = readFileSync(new URL('./isolated-evaluation.md', import.meta.url), 'utf8');

export function taskStore() {
  const files = new Map();
  const audit = [];
  const assigned = new Set();

  function assign(task, brief) {
    if (!/^task-[0-9]{1,10}$/.test(task) || assigned.has(task) || typeof brief !== 'string')
      throw Error('Invalid assignment');
    const policy = parsePolicy(template.replaceAll('task-17', task));
    assigned.add(task);
    files.set('tasks/' + task + '/input/brief', brief);

    // Operation is fixed by the method, identity by the supervisor. The exact
    // checked string is the map key. No path decoding or subsequent redirection.
    function authorize(action, resource) {
      const result = evaluate([policy], {
        version: '0.1',
        id: randomUUID(),
        action,
        resource,
        attributes: {},
      });
      audit.push({ task, action, ...result });
      if (result.decision !== 'allow') throw Error('Blocked');
    }
    return Object.freeze({
      read(path) {
        authorize('filesystem.read', path);
        return files.get(path);
      },
      write(path, text) {
        if (typeof text !== 'string') throw Error('Expected text');
        authorize('filesystem.write', path);
        files.set(path, text);
      },
    });
  }
  return {
    assign,
    result: (task) => files.get('tasks/' + task + '/output/report'),
    audit: () => structuredClone(audit),
  };
}
