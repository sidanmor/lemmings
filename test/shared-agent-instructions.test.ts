import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSwarmRoster, SUPER_AGENT_CHARTER } from '../packages/squad-sdk/src/coordinator/swarm.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path: string) => readFileSync(resolve(root, path), 'utf8').replace(/\r\n/g, '\n');
const compact = (text: string) => text.replace(/\s+/g, ' ').trim();
const working = [
  'architect', 'agent-orchestration-dev', 'typescript-api-contract-designer',
  'sdk-runtime-dev', 'plugin-platform-dev', 'cli-dev', 'terminal-ux-dev',
  'state-storage-dev', 'git-specialist', 'github-integration-dev', 'agentic-workflows-dev',
  'observability-dev', 'dotnet-agent-framework-dev', 'unit-contract-tester',
  'integration-e2e-tester', 'security-reviewer', 'release-engineer', 'docs-devrel',
];
const support = ['scribe', 'ralph', 'rai', 'fact-checker'];
const commonCharter = read('.squad/agents/architect/charter.md').split('## Shared Baseline')[1];

function charterViolations(text: string): string[] {
  const problems = [];
  if (text.split('## Shared Baseline')[1] !== commonCharter) problems.push('baseline drift');
  if (/## (?:Non-Responsibilities|Accountable Responsibilities)|\b(?:may not|must not|cannot) (?:implement|write code)|deferred onboarding required/i.test(text)) {
    problems.push('permanent exclusion');
  }
  return problems;
}

function reviewViolations(text: string): string[] {
  const value = compact(text).toLowerCase();
  const checks: [string, RegExp][] = [
    ['independent review', /independent non-author/],
    ['artifact-scoped lockout', /authors? (?:are )?locked out of that artifact's revision cycle/],
    ['advice/pairing lockout', /including (?:implementation, )?advice and pairing/],
    ['rejecting-reviewer separation', /rejecting reviewer (?:does not|cannot|must not) implement/],
    ['independent rereview', /(?:independent (?:non-author )?rereview|rereview is focused)/],
  ];
  return checks.filter(([, rule]) => !rule.test(value)).map(([name]) => name);
}

const completion = /read-only (?:investigations|analysis) and plan-only requests.*?no files, issues, decisions, logs or background mutations/i;
const precedence = /\.squad > \.github > \.copilot > \.claude > \.agents/;

describe('shared agent instruction sources', () => {
  it('materializes the product common contract without an independently maintained policy', () => {
    const materialized = read('.squad/shared-instructions.md');
    expect(materialized).toContain('packages/squad-sdk/src/coordinator/swarm.ts');
    expect(materialized.replace(/^<!--[\s\S]*?-->\s*/, '').trim()).toBe(SUPER_AGENT_CHARTER);
  });

  it('preserves stable active IDs and support addresses in a marked roster', () => {
    const team = read('.squad/team.md');
    expect(isSwarmRoster(team)).toBe(true);
    const rows = [...team.matchAll(/`\.squad\/agents\/([^/]+)\/charter\.md`/g)].map(match => match[1]);
    expect(rows).toEqual([...working, ...support]);
    const registry = JSON.parse(read('.squad/casting/registry.json'));
    expect(Object.keys(registry.agents).sort()).toEqual([...working].sort());
    expect(team).toContain('copilot-auto-assign: false');
    expect(compact(team)).toMatch(/@copilot.*externally and asynchronously through GitHub/);
  });

  it('gives every working and support charter the same baseline and assignment contract', () => {
    for (const name of [...working, ...support]) {
      const charter = read(`.squad/agents/${name}/charter.md`);
      expect(charter, name).toContain(`**ID:** \`${name}\``);
      expect(charter, name).toContain('**Experience:**');
      expect(charterViolations(charter), name).toEqual([]);
    }
    const original = read('.squad/agents/architect/charter.md');
    expect(charterViolations(original.replace('## Shared Baseline', '## Lightweight persona'))).toContain('baseline drift');
    expect(charterViolations(original.replace('## Identity', '## Non-Responsibilities\nCannot implement product source.\n\n## Identity'))).toContain('permanent exclusion');
    expect(charterViolations(`${original}\nOnly the security peer can review.`)).toContain('baseline drift');
  });

  it('requires temporary ownership and independent artifact revision, including advice/pairing', () => {
    const governance = read('.squad/governance.md');
    expect(compact(governance)).toContain('Every concrete task has exactly one accountable owner');
    expect(reviewViolations(governance)).toEqual([]);
    const sharedProtocol = read('.squad-templates/squad.agent.md').split('### Super Agent Swarm')[1]
      .split('## Legacy Team Reference')[0];
    expect(reviewViolations(sharedProtocol)).toEqual([]);
    expect(reviewViolations(governance.replace('independent non-author', 'same author'))).toContain('independent review');
    expect(reviewViolations(governance.replace('including implementation, advice and pairing', 'implementation only'))).toContain('advice/pairing lockout');
    expect(reviewViolations(governance.replace('rejecting reviewer does not implement', 'rejecting reviewer implements'))).toContain('rejecting-reviewer separation');
  });

  it('keeps the full baseline in lightweight and bounded retrieval prompts', () => {
    for (const path of [
      '.squad-templates/skills/coordinator-response-mode/SKILL.md',
      '.squad-templates/skills/iterative-retrieval/SKILL.md',
      '.github/skills/iterative-retrieval/SKILL.md',
    ]) {
      const skill = read(path);
      expect(skill, path).toContain('{full contents of .squad/shared-instructions.md, materialized from SUPER_AGENT_CHARTER}');
      expect(skill, path).toMatch(/lightweight/i);
      expect(reviewViolations(skill), path).toEqual([]);
    }
  });

  it('allows evidence-only completion instead of mandatory files, trackers or support spawns', () => {
    for (const path of [
      '.squad/shared-instructions.md', '.squad/governance.md', '.squad-templates/squad.agent.md',
      '.squad-templates/skills/coordinator-response-mode/SKILL.md',
      '.squad-templates/after-agent-reference.md', '.squad-templates/prd-intake.md',
      '.github/copilot-instructions.md', '.squad/rai/policy.md', '.squad/fact-checker/policy.md',
    ]) {
      expect(compact(read(path)), path).toMatch(completion);
    }
    const protocol = read('.squad-templates/skills/coordinator-response-mode/SKILL.md');
    expect(compact(protocol.replace('no files, issues, decisions, logs or background mutations', 'mandatory logs'))).not.toMatch(completion);
  });

  it('scopes legacy role and standing support restrictions away from marked shared mode', () => {
    const coordinator = read('.squad-templates/squad.agent.md');
    const boundary = coordinator.indexOf('## Legacy Team Reference');
    expect(boundary).toBeGreaterThan(coordinator.indexOf('### Super Agent Swarm'));
    expect(boundary).toBeLessThan(coordinator.indexOf('## Built-in Support Agents'));
    for (const path of [
      '.squad-templates/charter.md', '.squad-templates/roster.md',
      '.squad-templates/scribe-charter.md', '.squad-templates/ralph-charter.md',
      '.squad-templates/rai-charter.md', '.squad-templates/fact-checker-charter.md',
      '.squad-templates/session-init-reference.md', '.squad-templates/casting-reference.md',
      '.squad-templates/skills/init-mode/SKILL.md',
      '.squad-templates/skills/coordinator-init-mode/SKILL.md', '.copilot/skills/init-mode/SKILL.md',
    ]) {
      const text = read(path);
      expect(text, path).toContain('SUPER_AGENT_CHARTER');
      expect(text, path).toMatch(/legacy/i);
      expect(text, path).toContain('--roles');
    }
    expect(coordinator).toContain('Legacy Routing Enforcement Reminder');
  });

  it('uses one merged skill precedence contract and does not invent a backend requirement', () => {
    for (const path of [
      '.squad/governance.md', '.squad-templates/squad.agent.md',
      '.squad-templates/skills/reskill/SKILL.md', '.copilot/skills/reskill/SKILL.md',
      '.squad-templates/skills/coordinator-source-of-truth/SKILL.md',
      'docs/src/content/docs/features/skills.md',
    ]) {
      const text = compact(read(path)).replace(/[`*]/g, '');
      expect(text, path).toMatch(precedence);
      expect(text, path).toMatch(/case-insensitiv/i);
      expect(text, path).toMatch(/one.level/i);
      expect(text, path).toMatch(/reparse/i);
    }
    expect(compact(read('.squad/governance.md'))).toContain('filesystem operations are valid');
    expect(read('.squad/governance.md')).toContain('governed state');
    expect(JSON.parse(read('.squad/config.json')).stateBackend).toBe('local');
  });
});
