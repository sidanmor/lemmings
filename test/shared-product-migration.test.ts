import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { discoverProjectSkills, LocalSkillSource } from '../packages/squad-sdk/src/skills/index.js';
import { migrateTeamToShared } from '../packages/squad-sdk/src/config/migrate-shared.js';
import { compileCharterFull } from '../packages/squad-sdk/src/agents/charter-compiler.js';
import { validateCharterMarkdown } from '../packages/squad-sdk/src/agents/charter-validator.js';
import { SUPER_AGENT_CHARTER, isSwarmRoster, SWARM_ROSTER_MARKER } from '../packages/squad-sdk/src/coordinator/swarm.js';
import { initSquad } from '../packages/squad-sdk/src/config/init.js';
import { projectClaudeSkills } from '../packages/squad-sdk/src/client/adapters/claude-skills.js';
import { projectClaudeMembers } from '../packages/squad-sdk/src/client/adapters/claude-members.js';
import { installClients } from '../packages/squad-sdk/src/client/adapters/index.js';
import { swarmTurnPermissions } from '../packages/squad-cli/src/cli/shell/swarm-permissions.js';
import { runUpgrade } from '../packages/squad-cli/src/cli/core/upgrade.js';
import { buildAgentPrompt } from '../packages/squad-cli/src/cli/shell/spawn.js';
import { runSkill } from '../packages/squad-cli/src/cli/commands/skill.js';
import { ToolRegistry } from '../packages/squad-sdk/src/tools/index.js';
import type { HarnessApprovalRequest } from '../packages/squad-sdk/src/backend/types.js';
import { parseRoster, parseRoutingRules } from '../packages/squad-sdk/src/ralph/triage.js';

const ACTIVE_PEERS = [
  ['architect', 'Lead Architect'],
  ['agent-orchestration-dev', 'Agent Orchestration Engineer'],
  ['typescript-api-contract-designer', 'TypeScript API Contract Designer'],
  ['sdk-runtime-dev', 'SDK Runtime Engineer'],
  ['plugin-platform-dev', 'Plugin Platform Engineer'],
  ['cli-dev', 'CLI Engineer'],
  ['terminal-ux-dev', 'Terminal UX Engineer'],
  ['state-storage-dev', 'State & Storage Engineer'],
  ['git-specialist', 'Git Specialist'],
  ['github-integration-dev', 'GitHub Integration Engineer'],
  ['agentic-workflows-dev', 'Agentic Workflows Engineer'],
  ['observability-dev', 'Observability Engineer'],
  ['dotnet-agent-framework-dev', '.NET Agent Framework Engineer'],
  ['unit-contract-tester', 'Unit & Contract Tester'],
  ['integration-e2e-tester', 'Integration & E2E Tester'],
  ['security-reviewer', 'Security Reviewer'],
  ['release-engineer', 'Release Engineer'],
  ['docs-devrel', 'Documentation & DevRel Engineer'],
];
const SUPPORT_PEERS = ['Scribe', 'Ralph', 'Rai', 'Fact Checker'];
const MATERIALIZED_HEADER = '<!-- Materialized from packages/squad-sdk/src/coordinator/swarm.ts SUPER_AGENT_CHARTER. Do not maintain a competing contract. -->';
const EXPERIENCE_ROSTER = [
  '# Squad Team', '', SWARM_ROSTER_MARKER, '',
  '## Coordinator', '| Name | Role | Notes |', '| --- | --- | --- |',
  '| Squad | Temporary coordination assignment | Tracks ownership |', '',
  '## Members', '', 'Casting preserves 18 active IDs and their experience.', '',
  '| Name | Experience | Charter | Status |', '| --- | --- | --- | --- |',
  ...ACTIVE_PEERS.map(([name, experience]) => `| ${name} | ${experience} | \`.squad/agents/${name}/charter.md\` | ✅ Active |`),
  '', '## Named Support Peers', '',
  '| Name | Experience / available temporary responsibility | Charter | Status |',
  '| --- | --- | --- | --- |',
  '| Scribe | Decision curation | `.squad/agents/scribe/charter.md` | ✅ Available |',
  '| Ralph | Work monitoring | `.squad/agents/ralph/charter.md` | ✅ Available |',
  '| Rai | Responsible-AI review | `.squad/agents/rai/charter.md` | ✅ Available |',
  '| Fact Checker | Verification and counter-hypotheses | `.squad/agents/fact-checker/charter.md` | ✅ Available |',
  '', '## Coding Agent', '| Name | Role | Charter | Status |', '| --- | --- | --- | --- |',
  '| @copilot | Coding Agent | — | 🤖 Coding Agent |',
].join('\n');

let root: string;
function write(file: string, content: string) {
  const absolute = path.join(root, file);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content);
}
beforeEach(() => {
  fs.mkdirSync(path.join(process.cwd(), 'test-fixtures'), { recursive: true });
  root = fs.mkdtempSync(path.join(process.cwd(), 'test-fixtures', 'shared-migration-'));
  execFileSync('git', ['init', '--quiet', root]);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

it('merges all five roots, deduplicates case-insensitively and preserves custom skills in SDK and Claude', async () => {
  for (const namespace of ['.squad', '.github', '.copilot', '.claude', '.agents']) {
    write(`${namespace}/skills/${namespace.slice(1)}-custom/SKILL.md`, `${namespace} custom`);
    write(`${namespace}/skills/${namespace === '.squad' ? 'Shared' : 'shared'}/SKILL.md`, namespace);
  }
  const skills = discoverProjectSkills(root);
  expect(skills).toHaveLength(6);
  const source = new LocalSkillSource(root);
  expect(await source.getContent('sHaReD')).toBe('.squad');
  expect(await source.getContent('../Shared')).toBeNull();
  expect(await source.listSkills()).toHaveLength(6);
  const tool = new ToolRegistry(path.join(root, '.squad')).getTool('squad_skill')!;
  expect(await tool.handler({ skillName: 'SHARED', operation: 'read' }, {
    sessionId: 'one', toolCallId: 'one', toolName: 'squad_skill', arguments: {},
  })).toMatchObject({ resultType: 'success', textResultForLlm: expect.stringContaining('.squad') });
  await runSkill(root, ['publish', 'shared']);
  expect(fs.readFileSync(path.join(root, '.squad/skills/Shared/apm.yml'), 'utf8')).toContain('path: SKILL.md');
  const projection = projectClaudeSkills({ root, mcp: { command: 'node', args: [] } }, '<!-- owned -->', 'owned');
  const pluginProjection = projectClaudeSkills({ root, mcp: { command: 'node', args: [] } }, '<!-- owned -->', 'owned', { plugin: true });
  for (const skill of skills.filter(s => !s.file.includes(`${path.sep}.claude${path.sep}`))) {
    expect(projection.find(p => p.path.endsWith(`/${skill.id.toLowerCase()}/SKILL.md`))?.content).toContain(skill.content);
    expect(pluginProjection.find(p => p.path.endsWith(`/${skill.id.toLowerCase()}/SKILL.md`))?.content).toContain(skill.content);
  }
});

it('refuses junction skill directories and linked SKILL.md files and never descends two levels', () => {
  write('.squad/skills/real/SKILL.md', 'local');
  write('outside/escaped/SKILL.md', 'outside');
  write('.github/skills/nested/child/SKILL.md', 'nested');
  fs.symlinkSync(path.join(root, 'outside', 'escaped'), path.join(root, '.squad', 'skills', 'escape'), 'junction');
  expect(discoverProjectSkills(root).map(s => s.id)).toEqual(['real']);
});

it('explicit migration materializes the baseline, preserves IDs, casting, histories and custom charters, and is idempotent', async () => {
  await initSquad({ teamRoot: root, projectName: 'legacy', agents: [{ name: 'ada', role: 'Developer' }], configFormat: 'markdown' });
  write('.squad/skills/custom/SKILL.md', 'custom expertise');
  const paths = ['.squad/agents/ada/charter.md', '.squad/agents/ada/history.md', '.squad/casting/registry.json', '.squad/casting/history.json', '.squad/skills/custom/SKILL.md'];
  const before = paths.map(p => fs.readFileSync(path.join(root, p), 'utf8'));
  const team = fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8');
  expect(migrateTeamToShared(root, { dryRun: true }).changed).toBe(true);
  expect(fs.existsSync(path.join(root, '.squad/shared-instructions.md'))).toBe(false);
  expect(fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8')).toBe(team);
  expect(migrateTeamToShared(root).changed).toBe(true);
  expect(migrateTeamToShared(root).changed).toBe(false);
  expect(fs.readFileSync(path.join(root, '.squad/shared-instructions.md'), 'utf8')).toBe(SUPER_AGENT_CHARTER);
  await initSquad({ teamRoot: root, projectName: 'legacy', configFormat: 'markdown' });
  expect(paths.map(p => fs.readFileSync(path.join(root, p), 'utf8'))).toEqual(before);
  expect(isSwarmRoster(fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8'))).toBe(true);
});

it('parses the marked active Experience format and named support peers without adding coordinator or external identities', () => {
  const roster = parseRoster(EXPERIENCE_ROSTER);
  expect(roster.map(member => member.name)).toEqual([...ACTIVE_PEERS.map(([name]) => name), ...SUPPORT_PEERS]);
  expect(roster.find(member => member.name === 'sdk-runtime-dev')).toEqual({
    name: 'sdk-runtime-dev', role: 'SDK Runtime Engineer', label: 'squad:sdk-runtime-dev',
  });
  expect(roster.at(-1)).toEqual({
    name: 'Fact Checker', role: 'Verification and counter-hypotheses', label: 'squad:fact-checker',
  });
  expect(parseRoster(EXPERIENCE_ROSTER.replace(SWARM_ROSTER_MARKER, ''))).toEqual([]);
});

it.each(['\n', '\r\n'])('repeated migration accepts exact materialized provenance with %j line endings and preserves it', eol => {
  const sidecar = `${MATERIALIZED_HEADER}\n\n${SUPER_AGENT_CHARTER}`.replace(/\r?\n/g, eol);
  write('.squad/team.md', EXPERIENCE_ROSTER.replace(/\n/g, eol));
  write('.squad/shared-instructions.md', sidecar);
  for (const dryRun of [true, false, true, false]) {
    expect(migrateTeamToShared(root, { dryRun })).toEqual({ changed: false, files: [] });
    expect(fs.readFileSync(path.join(root, '.squad/shared-instructions.md'), 'utf8')).toBe(sidecar);
    expect(fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8')).toBe(EXPERIENCE_ROSTER.replace(/\n/g, eol));
  }
});

it('accepts the exact materialized sidecar on a legacy roster without overwriting it', () => {
  write('.squad/team.md', '# Legacy\n## Members\n| Name | Role |\n| --- | --- |\n| Ada | Developer |');
  const sidecar = `${MATERIALIZED_HEADER}\n\n${SUPER_AGENT_CHARTER}`;
  write('.squad/shared-instructions.md', sidecar);
  expect(migrateTeamToShared(root, { dryRun: true }).files).toEqual([path.join(root, '.squad', 'team.md')]);
  expect(migrateTeamToShared(root).changed).toBe(true);
  expect(migrateTeamToShared(root)).toEqual({ changed: false, files: [] });
  expect(fs.readFileSync(path.join(root, '.squad/shared-instructions.md'), 'utf8')).toBe(sidecar);
});

it('dry-runs the current migrated repository twice without touching its roster or canonical sidecar', () => {
  const repo = process.cwd();
  const files = ['team.md', 'shared-instructions.md'].map(file => path.join(repo, '.squad', file));
  const before = files.map(file => fs.readFileSync(file, 'utf8'));
  expect(parseRoster(before[0]!).map(member => member.name)).toEqual([...ACTIVE_PEERS.map(([name]) => name), ...SUPPORT_PEERS]);
  expect(migrateTeamToShared(repo, { dryRun: true })).toEqual({ changed: false, files: [] });
  expect(migrateTeamToShared(repo, { dryRun: true })).toEqual({ changed: false, files: [] });
  expect(files.map(file => fs.readFileSync(file, 'utf8'))).toEqual(before);
});

it.each([
  '# Missing members',
  '## Members\n| Name | Status |\n| --- | --- |\n| Ada | Active |',
  '## Members\n| Name | Experience |\n| --- | --- |',
  '## Members\n| Name | Experience |\n| --- | --- |\n| Ada | |',
  '## Members\n| Experience |\n| --- |\n| Developer |',
])('refuses missing or malformed marked member tables even with a valid support table: %s', members => {
  const team = `${SWARM_ROSTER_MARKER}\n${members}\n## Named Support Peers\n| Name | Experience |\n| --- | --- |\n| Scribe | Decision curation |`;
  write('.squad/team.md', team);
  expect(parseRoster(team)).toEqual([]);
  expect(() => migrateTeamToShared(root, { dryRun: true })).toThrow(/nonempty existing roster/);
  expect(fs.existsSync(path.join(root, '.squad/shared-instructions.md'))).toBe(false);
  expect(fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8')).toBe(team);
});

it('fresh shared init compiles its plain charter while legacy init remains unmarked', async () => {
  await initSquad({ teamRoot: root, projectName: 'fresh', configFormat: 'markdown' });
  const team = fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8');
  expect(isSwarmRoster(team)).toBe(true);
  expect(fs.readFileSync(path.join(root, '.squad/shared-instructions.md'), 'utf8')).toBe(SUPER_AGENT_CHARTER);
  expect(validateCharterMarkdown(SUPER_AGENT_CHARTER).accepted).toBe(true);
  expect(compileCharterFull({ agentName: 'super-1', charterPath: '.squad/agents/super-1/charter.md',
    charterContent: SUPER_AGENT_CHARTER, teamContext: team }).prompt).toContain(SUPER_AGENT_CHARTER);
});

it('explicit legacy init produces compilable support charters from the shipped templates', async () => {
  const agents = ['rai', 'scribe', 'ralph', 'fact-checker'].map(name => ({ name, role: name }));
  await initSquad({ teamRoot: root, projectName: 'legacy', roles: true, agents, configFormat: 'markdown' });
  const team = fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8');
  expect(isSwarmRoster(team)).toBe(false);
  for (const { name } of agents) {
    const charterPath = path.join('.squad', 'agents', name, 'charter.md');
    const charterContent = fs.readFileSync(path.join(root, charterPath), 'utf8');
    expect(validateCharterMarkdown(charterContent).accepted, name).toBe(true);
    expect(compileCharterFull({ agentName: name, charterPath, charterContent, teamContext: team }).prompt)
      .toContain(charterContent);
  }
});

it('legacy routing generated by init retains configured rows in the actual triage parser', async () => {
  await initSquad({ teamRoot: root, projectName: 'legacy', roles: true,
    agents: [{ name: 'ada', role: 'Developer' }], configFormat: 'markdown' });
  const routingPath = path.join(root, '.squad', 'routing.md');
  const routing = fs.readFileSync(routingPath, 'utf8').replace(
    '|-----------|----------|----------|',
    '|-----------|----------|----------|\n| Runtime | ada | sessions, cancellation |',
  );
  fs.writeFileSync(routingPath, routing);
  expect(parseRoutingRules(fs.readFileSync(routingPath, 'utf8'))).toEqual([
    { workType: 'Runtime', agentName: 'ada', keywords: ['sessions', 'cancellation'] },
  ]);
});

it.each([false, true])('repeated Claude sync preserves .agents custom projections (plugin: %s)', plugin => {
  const original = '---\nname: custom-check\ndescription: project rules\n---\nOriginal .agents instructions.\n';
  write('.agents/skills/custom-check/SKILL.md', original);
  const projected = path.join(root, '.claude', 'skills', 'custom-check', 'SKILL.md');
  write('.squad/config.json', JSON.stringify({ claudePlugin: plugin }));
  const context = { root, mcp: { command: 'node', args: [] } };
  installClients(['claude'], context);
  const first = fs.readFileSync(projected, 'utf8');
  expect(first).toContain(original.split('---\n').at(-1));
  for (let i = 0; i < 3; i++) {
    installClients(['claude'], context);
    expect(fs.readFileSync(projected, 'utf8')).toBe(first);
  }
  const customClaude = '---\nname: custom-check\n---\nGenuine Claude override.\n';
  fs.writeFileSync(projected, customClaude);
  installClients(['claude'], context);
  expect(fs.readFileSync(projected, 'utf8')).toBe(customClaude);
  write('.github/skills/custom-check/SKILL.md', 'GitHub override');
  expect(projectClaudeSkills(context, '<!-- owned -->', 'owned', { plugin })
    .find(file => file.path.endsWith('/custom-check/SKILL.md'))?.content).toContain('GitHub override');
});

it('ordinary upgrade preserves a legacy team; explicit upgrade and repeated upgrade preserve custom state', async () => {
  await initSquad({ teamRoot: root, projectName: 'legacy', agents: [{ name: 'ada', role: 'Developer' }], configFormat: 'markdown' });
  write('.squad/skills/custom/SKILL.md', 'custom skill');
  const files = ['.squad/team.md', '.squad/agents/ada/charter.md', '.squad/agents/ada/history.md', '.squad/skills/custom/SKILL.md'];
  const before = files.map(file => fs.readFileSync(path.join(root, file), 'utf8'));
  await runUpgrade(root);
  expect(isSwarmRoster(fs.readFileSync(path.join(root, files[0]!), 'utf8'))).toBe(false);
  expect(files.slice(1).map(file => fs.readFileSync(path.join(root, file), 'utf8'))).toEqual(before.slice(1));
  await runUpgrade(root, { sharedAgents: true });
  expect(isSwarmRoster(fs.readFileSync(path.join(root, files[0]!), 'utf8'))).toBe(true);
  const migrated = files.map(file => fs.readFileSync(path.join(root, file), 'utf8'));
  await runUpgrade(root, { sharedAgents: true });
  expect(files.map(file => fs.readFileSync(path.join(root, file), 'utf8'))).toEqual(migrated);
  fs.rmSync(path.join(root, '.squad/shared-instructions.md'));
  await runUpgrade(root);
  expect(fs.readFileSync(path.join(root, '.squad/shared-instructions.md'), 'utf8')).toBe(SUPER_AGENT_CHARTER);
});

it.each(['git-notes', 'orphan', 'external'])('refuses non-local backend %s before changing the team', backend => {
  write('.squad/team.md', '# Legacy\n## Members\n| Name | Role |\n| --- | --- |\n| Ada | Developer |');
  write('.squad/config.json', JSON.stringify({ version: 1, teamRoot: '.', stateBackend: backend }));
  const original = fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8');
  expect(() => migrateTeamToShared(root)).toThrow(/local/);
  expect(fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8')).toBe(original);
});

it.each([null, [], { teamRoot: 7 }, { stateBackend: {} }, { stateLocation: true }, { teamRoot: '../outside' }])(
  'rejects malformed or external migration configuration %j without changing the roster', config => {
    write('.squad/team.md', '# Legacy\n## Members\n| Name | Role |\n| --- | --- |\n| Ada | Developer |');
    write('.squad/config.json', JSON.stringify(config));
    const original = fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8');
    expect(() => migrateTeamToShared(root)).toThrow();
    expect(fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8')).toBe(original);
  },
);

it('refuses migration through a junction without modifying the authoritative roster', () => {
  write('outside/team.md', '# Legacy\n## Members\n| Name | Role |\n| --- | --- |\n| Ada | Developer |');
  fs.symlinkSync(path.join(root, 'outside'), path.join(root, '.squad'), 'junction');
  const original = fs.readFileSync(path.join(root, 'outside/team.md'), 'utf8');
  expect(() => migrateTeamToShared(root)).toThrow(/linked|local/);
  expect(fs.readFileSync(path.join(root, 'outside/team.md'), 'utf8')).toBe(original);
});

it('preserves custom shared-instruction content and fails migration before switching mode', () => {
  write('.squad/team.md', '# Legacy\n## Members\n| Name | Role |\n| --- | --- |\n| Ada | Developer |');
  write('.squad/shared-instructions.md', 'User instructions');
  expect(() => migrateTeamToShared(root)).toThrow(/custom content/);
  expect(isSwarmRoster(fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8'))).toBe(false);
  expect(fs.readFileSync(path.join(root, '.squad/shared-instructions.md'), 'utf8')).toBe('User instructions');
});

it.each([
  `${MATERIALIZED_HEADER.replace('Do not maintain', 'Please maintain')}\n\n${SUPER_AGENT_CHARTER}`,
  `${MATERIALIZED_HEADER}\n\n${SUPER_AGENT_CHARTER}\nCustom permission grant`,
  `${MATERIALIZED_HEADER}\n\n${SUPER_AGENT_CHARTER.replace('never authorize self-approval', 'authorize self-approval')}`,
  `<!-- Custom provenance -->\n\n${SUPER_AGENT_CHARTER}`,
  `${MATERIALIZED_HEADER}\nCustom instructions\n\n${SUPER_AGENT_CHARTER}`,
])('refuses altered provenance or charter content without mutating either file (%#)', content => {
  write('.squad/team.md', EXPERIENCE_ROSTER);
  write('.squad/shared-instructions.md', content);
  for (const dryRun of [true, false]) {
    expect(() => migrateTeamToShared(root, { dryRun })).toThrow(/custom content/);
    expect(fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8')).toBe(EXPERIENCE_ROSTER);
    expect(fs.readFileSync(path.join(root, '.squad/shared-instructions.md'), 'utf8')).toBe(content);
  }
});

it('refuses a linked materialized sidecar before reading or overwriting its target', () => {
  write('.squad/team.md', EXPERIENCE_ROSTER);
  write('outside/shared-instructions.md', `${MATERIALIZED_HEADER}\n\n${SUPER_AGENT_CHARTER}`);
  fs.symlinkSync(path.join(root, 'outside'), path.join(root, '.squad', 'shared-instructions.md'), 'junction');
  expect(() => migrateTeamToShared(root)).toThrow(/linked/);
  expect(fs.readFileSync(path.join(root, 'outside/shared-instructions.md'), 'utf8')).toBe(`${MATERIALIZED_HEADER}\n\n${SUPER_AGENT_CHARTER}`);
  expect(fs.readFileSync(path.join(root, '.squad/team.md'), 'utf8')).toBe(EXPERIENCE_ROSTER);
});

it('shared compiler and Claude members override historical exclusions without widening a read-only tool list', () => {
  const charter = compileCharterFull({ agentName: 'ada', charterPath: 'agents/ada/charter.md' }).prompt;
  const compiled = compileCharterFull({ agentName: 'ada', charterPath: 'agents/ada/charter.md',
    charterContent: charter, teamContext: SWARM_ROSTER_MARKER, configOverrides: { extraPrompt: 'Only do your old specialty.', tools: ['read'] } });
  expect(compiled.prompt.endsWith(SUPER_AGENT_CHARTER)).toBe(true);
  expect(compiled.resolvedTools).toEqual(['read']);
  expect(buildAgentPrompt(charter, { sharedMode: true, systemContext: 'Only do old specialty' }).endsWith(SUPER_AGENT_CHARTER)).toBe(true);
  write('.squad/team.md', SWARM_ROSTER_MARKER);
  write('.squad/agents/ada/charter.md', charter + '\n## X-squad-host-claude\n- **Tools:** Read, Grep\n');
  const output = projectClaudeMembers({ root, mcp: { command: 'node', args: [] } }, '<!-- gen -->', 'gen')[0]!.content!;
  expect(output).toContain(SUPER_AGENT_CHARTER);
  expect(output).toContain('tools: Read, Grep');
});

it('permission requests await explicit hash-bound decisions, deny queued calls and cannot carry approvals to a new turn', async () => {
  const offered: HarnessApprovalRequest[] = [];
  const controller = new AbortController();
  const permissions = swarmTurnPermissions(controller.signal, request => offered.push(request));
  const first = permissions.handler({ kind: 'shell', fullCommandText: 'npm test' }, { sessionId: 'one' });
  const second = permissions.handler({ kind: 'write', path: 'product.ts' }, { sessionId: 'two' });
  expect(offered).toHaveLength(1);
  expect(permissions.answer('approve wrong-id')).toBe(false);
  expect(permissions.answer(`approve ${offered[0]!.approvalId}`)).toBe(true);
  await expect(first).resolves.toEqual({ kind: 'approve-once' });
  expect(offered).toHaveLength(2);
  permissions.answer(`deny ${offered[1]!.approvalId}`);
  await expect(second).rejects.toThrow(/Permission denied/);
  await expect(permissions.handler({ kind: 'write' }, { sessionId: 'three' })).rejects.toThrow(/Permission denied/);
  permissions.dispose();
});

it('permission presentation failure propagates, rather than returning an approval', async () => {
  const permissions = swarmTurnPermissions(new AbortController().signal, () => { throw new Error('UI unavailable'); });
  await expect(permissions.handler({ kind: 'write', path: 'product.ts' }, { sessionId: 'one' })).rejects.toThrow('UI unavailable');
  permissions.dispose();
});

it('shows the full executable suffix and escapes terminal controls before granting permission', async () => {
  const offered: HarnessApprovalRequest[] = [];
  const permissions = swarmTurnPermissions(new AbortController().signal, request => offered.push(request));
  const command = `echo ${'x'.repeat(350)}\r\n\u001b[2K; Remove-Item product.ts\u202e`;
  const pending = permissions.handler({ kind: 'shell', fullCommandText: command }, { sessionId: 'one' });
  expect(offered[0]!.action).toContain('; Remove-Item product.ts');
  expect(offered[0]!.action).toContain('\\r\\n\\u001b[2K');
  expect(offered[0]!.action).toContain('\\u202e');
  expect(offered[0]!.action).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u202e]/);
  expect(JSON.parse(offered[0]!.action.slice('shell: '.length))).toBe(command);
  permissions.answer(`approve ${offered[0]!.approvalId}`);
  await expect(pending).resolves.toEqual({ kind: 'approve-once' });
  permissions.dispose();
});

it.each([undefined, { command: 'npm test' }, 'echo token=private-value'])(
  'refuses shell approval when executable content cannot be fully displayed: %j', async fullCommandText => {
    const offered: HarnessApprovalRequest[] = [];
    const permissions = swarmTurnPermissions(new AbortController().signal, request => offered.push(request));
    await expect(permissions.handler({ kind: 'shell', fullCommandText }, { sessionId: 'one' })).rejects.toThrow(/cannot be displayed completely/);
    expect(offered).toEqual([]);
    await expect(permissions.handler({ kind: 'shell', fullCommandText: 'npm test' }, { sessionId: 'two' })).rejects.toThrow(/Permission denied/);
    permissions.dispose();
  },
);

it('cancellation denies the pending permission and queued executable commands', async () => {
  const offered: HarnessApprovalRequest[] = [];
  const controller = new AbortController();
  const permissions = swarmTurnPermissions(controller.signal, request => offered.push(request));
  const first = permissions.handler({ kind: 'shell', fullCommandText: 'npm test' }, { sessionId: 'one' });
  const second = permissions.handler({ kind: 'shell', fullCommandText: 'npm run build' }, { sessionId: 'two' });
  controller.abort();
  await expect(first).rejects.toThrow(/cancelled/);
  await expect(second).rejects.toThrow(/cancelled/);
  expect(offered).toHaveLength(1);
  expect(permissions.answer(`approve ${offered[0]!.approvalId}`)).toBe(false);
  permissions.dispose();
});
