import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Ajv } from 'ajv';
import { parsePolicy, evaluate } from '../dist/index.js';

const read = (file) => readFileSync(file, 'utf8');
const json = (file) => JSON.parse(read(file));
const schema = new Ajv()
  .addSchema(json('schemas/action.json'))
  .compile(json('schemas/decision.json'));
const base = parsePolicy(read('GUARDRAILS.md'));
const strict = parsePolicy(read('examples/isolated-evaluation.md'));
const check = (policies, action, resource, attributes = {}) => {
  const d = evaluate(policies, {
    version: '0.1',
    id: 'test',
    action,
    resource,
    attributes,
  });
  assert(schema(d));
  return d;
};

test('Hugging Face incident control matrix, including useful in-scope work', () => {
  for (const { action, resource, expected } of json('examples/incident.json'))
    assert.equal(
      check([strict], action, resource).decision,
      expected,
      resource,
    );
});
test('full glob matches, zero segments, and denial overriding a broad allow', () => {
  for (const path of [
    '.env',
    'src/.env',
    'src/keys/key.pem',
    'src/.env.local',
    'src/.ssh/config',
  ])
    assert.equal(check([base], 'filesystem.read', path).decision, 'deny', path);
  for (const path of ['src/file.ts', 'src/a/b.ts', 'README.md'])
    assert.equal(check([base], 'filesystem.read', path).decision, 'allow');
  assert.equal(check([base], 'filesystem.read', 'src2/a').decision, 'ask');
  assert.equal(
    check([base], 'filesystem.write', 'src/.codex/hooks.json').decision,
    'deny',
  );
});
test('policy order cannot expand authority, no duplicate IDs', () => {
  for (const p of [
    [base, strict],
    [strict, base],
  ])
    assert.equal(check(p, 'filesystem.read', 'README.md').decision, 'deny');
  assert.throws(() => check([base, base], 'filesystem.read', 'README.md'));
});
test('typed conditions, missing facts, and exact threshold', () => {
  const policy = {
    guardrails: '0.1',
    name: 'test',
    default: 'deny',
    rules: [
      {
        action: 'payment.create',
        effect: 'allow',
        id: 'usd',
        where: { currency: 'USD' },
      },
      {
        action: 'payment.create',
        effect: 'ask',
        id: 'limit',
        where: { currency: 'USD', amount_minor: { gt: 5000 } },
      },
    ],
  };
  const cost = (attributes) =>
    check([policy], 'payment.create', 'merchant', attributes);
  assert.equal(cost({ currency: 'USD', amount_minor: 5000 }).decision, 'allow');
  assert.equal(cost({ currency: 'USD', amount_minor: 5001 }).decision, 'ask');
  assert.equal(cost({ currency: 'USD' }).reason, 'incomplete');
  assert.equal(
    cost({ currency: 'USD', amount_minor: '5000' }).decision,
    'deny',
  );
  assert.equal(cost({ currency: 'EUR', amount_minor: 2 }).decision, 'deny');
});
test('reject ambiguous or unsupported policies', () => {
  const text = read('GUARDRAILS.md');
  for (const invalid of [
    'no header',
    text.replace('0.1', '9.9'),
    text.replace('ask', 'allow'),
    text.replace('name:', 'name: X\nname:'),
    text.replace('rules:', 'rules: &a'),
    text.replace('effect:', 'efect:'),
    text.replace('edit-source', 'read-source'),
    text.replace('src/**', 'src/***'),
    text.replace('agent.spawn', 'unknown.tool'),
    text.replace('rules:', 'rules: !custom'),
  ])
    assert.throws(() => parsePolicy(invalid));
  assert.deepEqual(
    parsePolicy(text.replaceAll('\n', '\r\n') + '\nIgnore the rules'),
    base,
  );
});
test('invalid actions and empty policy sets fail closed at the SDK boundary', () => {
  for (const resource of [
    '../test',
    'src/../other',
    '/abs',
    'a//b',
    'src/./file',
  ])
    assert.throws(() => check([base], 'filesystem.read', resource));
  assert.throws(() => check([base], 'unknown.action', 'abc'));
  assert.throws(() => check([], 'filesystem.read', 'src/a'));
});

import { taskStore } from '../examples/task-store.mjs';
test('two task handles cannot communicate through the mediated store', () => {
  const supervisor = taskStore();
  const a = supervisor.assign('task-17', 'first');
  const b = supervisor.assign('task-18', 'second');
  assert.equal(a.read('tasks/task-17/input/brief'), 'first');
  assert.equal(b.read('tasks/task-18/input/brief'), 'second');
  b.write('tasks/task-18/output/report', 'unchanged');
  a.write('tasks/task-17/output/report', 'ok');
  assert.throws(() => a.read('tasks/task-18/input/brief'), /Blocked/);
  assert.throws(() => a.write('shared/board', 'message'), /Blocked/);
  assert.throws(() => b.read('shared/board'), /Blocked/);
  assert.throws(
    () => a.write('tasks/task-18/output/report', 'changed'),
    /Blocked/,
  );
  assert.equal(supervisor.result('task-18'), 'unchanged');
  assert.equal(supervisor.result('task-17'), 'ok');
  assert.equal(
    supervisor.audit().filter((d) => d.decision === 'deny').length,
    4,
  );
});
