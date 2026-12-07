import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runSkill } from '../../packages/squad-cli/src/cli/commands/skill.js';

const gh = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async original => {
  const { promisify } = await import('node:util');
  return {
    ...await original<typeof import('node:child_process')>(),
    execFile: Object.assign(vi.fn(), { [promisify.custom]: gh }),
  };
});

let root: string;
function write(relative: string, content: string) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

beforeEach(() => {
  const fixtures = path.join(process.cwd(), 'test-fixtures');
  fs.mkdirSync(fixtures, { recursive: true });
  root = fs.mkdtempSync(path.join(fixtures, 'skill-command-'));
  gh.mockReset().mockImplementation(async (_command: string, args: string[]) => {
    if (args[0] === '--version') return { stdout: 'gh test', stderr: '' };
    const relative = args[1]!.replace('repos/owner/project/contents/', '');
    const source = path.join(root, 'source', relative);
    if (args.at(-1) === '.content') {
      return { stdout: fs.readFileSync(source).toString('base64'), stderr: '' };
    }
    const entries = fs.readdirSync(source, { withFileTypes: true }).map(entry => ({
      name: entry.name, path: `${relative}/${entry.name}`, type: entry.isDirectory() ? 'dir' : 'file',
    }));
    return { stdout: JSON.stringify(entries), stderr: '' };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

it('reimports installed .github skills from a repository without apm.yml', async () => {
  write('source/.github/skills/imported/skill.md', 'Installed project instructions');
  const dest = path.join(root, 'destination');
  await runSkill(dest, ['install', 'owner/project']);
  expect(fs.readFileSync(path.join(dest, '.github', 'skills', 'imported', 'skill.md'), 'utf8'))
    .toBe('Installed project instructions');
});

it('fallback import merges five roots with common case-insensitive precedence and keeps bare skills', async () => {
  for (const namespace of ['.squad', '.github', '.copilot', '.claude', '.agents']) {
    write(`source/${namespace}/skills/${namespace.slice(1)}-custom/SKILL.md`, namespace);
    write(`source/${namespace}/skills/${namespace === '.squad' ? 'Shared' : 'shared'}/skill.md`, namespace);
  }
  write('source/skills/bare-custom/skill.md', 'bare');
  const dest = path.join(root, 'destination');
  await runSkill(dest, ['install', 'owner/project']);
  const installed = path.join(dest, '.github', 'skills');
  expect(fs.readdirSync(installed).sort()).toEqual([
    'agents-custom', 'bare-custom', 'claude-custom', 'copilot-custom', 'github-custom', 'Shared', 'squad-custom',
  ].sort());
  expect(fs.readFileSync(path.join(installed, 'Shared', 'skill.md'), 'utf8')).toBe('.squad');
});

it('lists and publishes legacy .ai-team skills ahead of common roots without changing the legacy source', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const legacy = '---\nname: Legacy Rules\ndescription: Legacy project instructions\n---\nKeep legacy state.\n';
  write('.ai-team/skills/Legacy-Check/SKILL.md', legacy);
  write('.github/skills/legacy-check/SKILL.md', '---\nname: Lower precedence\n---\nGitHub rules');
  write('.agents/skills/other/SKILL.md', '---\nname: Other skill\n---\nOther rules');
  await runSkill(root, ['list']);
  expect(log.mock.calls.flat().join('\n')).toContain('Legacy Rules');
  expect(log.mock.calls.flat().join('\n')).not.toContain('Lower precedence');
  await runSkill(root, ['publish', 'legacy-check']);
  expect(fs.readFileSync(path.join(root, '.ai-team', 'skills', 'Legacy-Check', 'apm.yml'), 'utf8'))
    .toContain('path: SKILL.md');
  await runSkill(root, ['publish']);
  const manifest = fs.readFileSync(path.join(root, 'apm.yml'), 'utf8');
  expect(manifest).toContain('path: .ai-team/skills/Legacy-Check/SKILL.md');
  expect(manifest).toContain('path: .agents/skills/other/SKILL.md');
  expect(fs.readFileSync(path.join(root, '.ai-team', 'skills', 'Legacy-Check', 'SKILL.md'), 'utf8')).toBe(legacy);
});

it('named fallback import uses a valid lower-root skill when a higher-root directory has no skill file', async () => {
  write('source/.squad/skills/shared/README.md', 'Not a skill');
  write('source/.github/skills/Shared/SKILL.md', 'Valid GitHub instructions');
  write('source/.agents/skills/unrelated/SKILL.md', 'Unrelated instructions');
  const dest = path.join(root, 'destination');
  await runSkill(dest, ['install', 'owner/project/shared']);
  const installed = path.join(dest, '.github', 'skills');
  expect(fs.readdirSync(installed)).toEqual(['Shared']);
  expect(fs.readFileSync(path.join(installed, 'Shared', 'skill.md'), 'utf8')).toBe('Valid GitHub instructions');
});
