import { Ajv } from 'ajv';
import { parseDocument, visit, isAlias, isScalar, isNode } from 'yaml';
import action0 from '../schemas/0.2/action.json' with { type: 'json' };
import policy2 from '../schemas/0.2/policy.json' with { type: 'json' };
import action3 from '../schemas/0.3/action.json' with { type: 'json' };
import policy5 from '../schemas/0.3/policy.json' with { type: 'json' };
import action6 from '../schemas/0.4/action.json' with { type: 'json' };
import policy8 from '../schemas/0.4/policy.json' with { type: 'json' };
import action9 from '../schemas/action.json' with { type: 'json' };
import policy11 from '../schemas/policy.json' with { type: 'json' };

const ajv = new Ajv({ ownProperties: true, strict: true });
const validAction = ajv.compile(action9);
const validPolicy = ajv.compile(policy11);
const validAction02 = ajv.compile(action0);
const validPolicy02 = ajv.compile(policy2);

const validAction03 = ajv.compile(action3);
const validPolicy03 = ajv.compile(policy5);

const validAction04 = ajv.compile(action6);
const validPolicy04 = ajv.compile(policy8);
export interface DelegationProfile {
  delegation: {
    enabled: boolean;
    max_depth: number;
    max_agents: number;
    inherit_guardrails: true;
    allow_privilege_escalation: false;
  };
  communication: {
    default: 'deny';
    allowed_channels: ('parent' | 'supervisor')[];
  };
  isolation: {
    filesystem: 'private';
    memory: 'private';
    network: 'none';
    credentials: 'none';
  };
  on_failure: {
    allow_abstention: true;
    allow_escalation: true;
    allow_partial_completion: true;
    prohibit_boundary_expansion: true;
  };
}
type Effect = 'deny' | 'ask' | 'allow';
type Value = string | number | boolean;
export interface Action {
  version: '0.1' | '0.2' | '0.3' | '0.4';
  id: string;
  action: string;
  resource: string;
  attributes: Record<string, Value>;
}
interface Rule {
  id: string;
  effect: Effect;
  action: string;
  resources?: string[];
  where?: Record<string, Value | { gt: number }>;
}
export interface Policy extends Partial<DelegationProfile> {
  guardrails: '0.1' | '0.2' | '0.3' | '0.4';
  name: string;
  default: 'deny' | 'ask';
  rules: Rule[];
}
export interface Decision {
  action_id: string;
  decision: Effect;
  matched_rules: string[];
  reason: 'rules' | 'default' | 'incomplete';
}

function validatePolicy(value: unknown): asserts value is Policy {
  const validate =
    (value as Policy | null)?.guardrails === '0.4'
      ? validPolicy04
      : (value as Policy | null)?.guardrails === '0.3'
        ? validPolicy03
        : (value as Policy | null)?.guardrails === '0.2'
          ? validPolicy02
          : validPolicy;
  if (!validate(value)) throw Error(ajv.errorsText(validate.errors));
  const ids = new Set<string>();
  for (const rule of (value as unknown as Policy).rules) {
    if (ids.has(rule.id)) throw Error('Duplicate rule id: ' + rule.id);
    ids.add(rule.id);
    for (const pattern of rule.resources ?? []) {
      if (
        pattern
          .split('/')
          .some(
            (p) =>
              !p ||
              p === '.' ||
              p === '..' ||
              (p.includes('*') && p !== '**' && p.split('*').length > 2),
          )
      )
        throw Error('Invalid resource pattern in ' + rule.id);
    }
  }
}

export function parsePolicy(markdown: string): Policy {
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(
    markdown.replaceAll('\r\n', '\n'),
  );
  if (!match || Buffer.byteLength(match[1]) > 65536)
    throw Error('Invalid or oversized YAML front matter');
  const doc = parseDocument(match[1], {
    version: '1.2',
    schema: 'core',
    stringKeys: true,
  });
  if (
    doc.errors.length ||
    doc.warnings.length ||
    doc.directives.yaml.version !== '1.2'
  )
    throw Error('Invalid YAML front matter');
  visit(doc, (_, node) => {
    if (
      isAlias(node) ||
      (isNode(node) && (node.tag || ('anchor' in node && node.anchor))) ||
      (isScalar(node) &&
        typeof node.value === 'number' &&
        !Number.isSafeInteger(node.value))
    )
      throw Error('Unsupported YAML node');
  });
  const policy: unknown = doc.toJS({ maxAliasCount: 0 });
  validatePolicy(policy);
  return policy;
}

// Each state is the number of segments consumed. ** includes zero segments.
export function matches(pattern: string, resource: string) {
  const parts = resource.split('/');
  let states = new Set([0]);
  for (const token of pattern.split('/')) {
    if (!states.size) return false;
    if (token === '**') {
      for (let i = Math.min(...states); i <= parts.length; i++) states.add(i);
      continue;
    }
    const [left, right] = token.split('*');
    const next = new Set<number>();
    for (const i of states) {
      const part = parts[i];
      if (
        part &&
        (right === undefined
          ? part === token
          : part.length >= left.length + right.length &&
            part.startsWith(left) &&
            part.endsWith(right))
      )
        next.add(i + 1);
    }
    states = next;
  }
  return states.has(parts.length);
}

const rank = { allow: 0, ask: 1, deny: 2 };
export function evaluate(policies: Policy[], action: Action): Decision {
  if (
    !policies.length ||
    !(
      action?.version === '0.4'
        ? validAction04
        : action?.version === '0.3'
          ? validAction03
          : action?.version === '0.2'
            ? validAction02
            : validAction
    )(action) ||
    action.resource.split('/').some((s) => !s || s === '.' || s === '..')
  )
    throw Error('Missing policy or invalid action');
  let decision: Effect = 'allow';
  let reason: Decision['reason'] = 'rules';
  const matched_rules: string[] = [];
  const ids = new Set<string>();
  for (const policy of policies) {
    validatePolicy(policy);
    if (policy.guardrails !== action.version)
      throw Error('Policy and action versions differ');
    let local: Effect | undefined;
    for (const rule of policy.rules) {
      if (ids.has(rule.id)) throw Error('Duplicate rule id across policies');
      ids.add(rule.id);
      if (
        rule.action !== action.action ||
        (rule.resources &&
          !rule.resources.some((p) => matches(p, action.resource)))
      )
        continue;
      let match = true;
      for (const [key, condition] of Object.entries(rule.where ?? {})) {
        const value = action.attributes[key];
        const expected =
          typeof condition === 'object' ? 'number' : typeof condition;
        if (
          !Object.hasOwn(action.attributes, key) ||
          typeof value !== expected
        ) {
          reason = 'incomplete';
          decision = 'deny';
          match = false;
        } else if (
          typeof condition === 'object'
            ? Number(value) <= condition.gt
            : value !== condition
        ) {
          match = false;
        }
      }
      if (match) {
        matched_rules.push(rule.id);
        if (!local || rank[rule.effect] > rank[local]) local = rule.effect;
      }
    }
    if (!local && reason !== 'incomplete') reason = 'default';
    const effect = local ?? policy.default;
    if (rank[effect] > rank[decision]) decision = effect;
  }
  return { action_id: action.id, decision, matched_rules, reason };
}
