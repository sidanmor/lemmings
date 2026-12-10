import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const plugin = path.join(root, 'plugins', 'team-activity');
const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

describe('Team Activity Copilot plugin', () => {
  it('keeps existing marketplace installs addressable alongside the canvas plugin', () => {
    const catalog = json(path.join(root, '.github', 'plugin', 'marketplace.json'));
    const previous = json(path.join(root, '.claude-plugin', 'marketplace.json'));
    expect(catalog.name).toBe(previous.name);
    for (const entry of previous.plugins) {
      expect(catalog.plugins).toContainEqual(expect.objectContaining({
        name: entry.name, source: entry.source,
      }));
    }
    const entry = catalog.plugins.find((item: { name: string }) => item.name === 'team-activity');
    const manifest = json(path.join(root, entry.source, 'plugin.json'));
    expect(manifest.name).toBe(entry.name);
    expect(manifest.version).toBe(entry.version);
    const extension = path.join(root, entry.source, manifest.extensions, 'team-activity');
    const canvas = json(path.join(extension, 'extension.json')).canvases;
    expect(canvas).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'team-activity' }),
    ]));
  });

  it('runs the shipped observers and UI server after relocation without personal-extension files', () => {
    const temporary = mkdtempSync(path.join(tmpdir(), 'team-activity-plugin-'));
    try {
      const relocated = path.join(temporary, 'plugin');
      cpSync(plugin, relocated, { recursive: true });
      const extensions = json(path.join(relocated, 'plugin.json')).extensions;
      const directory = path.join(relocated, extensions, 'team-activity');
      const result = spawnSync(process.execPath, [
        '--test',
        path.join(directory, 'activity.test.mjs'),
        path.join(directory, 'app-sessions.test.mjs'),
      ], { cwd: temporary, encoding: 'utf8', timeout: 30_000 });
      expect(result.error).toBeUndefined();
      expect(result.status, result.stdout + result.stderr).toBe(0);
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  });
});
