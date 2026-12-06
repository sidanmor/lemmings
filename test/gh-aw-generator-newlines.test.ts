import { afterEach, describe, expect, it } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { WORKFLOW_NAMES, renderPackageWorkflow } from '../workflows/shared/squad-install-verifier.mjs';

const roots: string[] = [];

function fixture(): string {
  const parent = resolve('.test-workspaces');
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(join(parent, 'gh-aw-generator-newlines-'));
  roots.push(root);
  cpSync(resolve('workflows'), join(root, 'workflows'), { recursive: true });
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('gh-aw generator newline compatibility', () => {
  it('packages CRLF sources and both kinds of imports without rewriting authored line endings', () => {
    const root = fixture();
    const authored = new Map<string, string>();
    for (const name of [...WORKFLOW_NAMES, 'shared/squad', 'shared/squad-planning-ontology', 'shared/squad-planning-policy']) {
      const path = join(root, 'workflows', `${name}.md`);
      const content = readFileSync(path, 'utf8').replace(/\r?\n/g, '\r\n');
      authored.set(name, content);
      writeFileSync(path, content);
    }
    for (const name of WORKFLOW_NAMES) {
      expect(renderPackageWorkflow(root, name))
        .toBe(readFileSync(join('workflows', 'package', `${name}.md`), 'utf8'));
    }
    for (const [name, original] of authored) {
      const actual = readFileSync(join(root, 'workflows', `${name}.md`), 'utf8');
      expect(actual).toBe(original);
    }
  });

  it('fails closed on an unterminated CRLF frontmatter delimiter', () => {
    const root = fixture();
    writeFileSync(join(root, 'workflows', 'squad.md'), '---\r\nimports:\r\n  - shared/squad.md\r\n');
    expect(() => renderPackageWorkflow(root, 'squad')).toThrow('Workflow source has unterminated frontmatter: workflows/squad.md');
  });
});
