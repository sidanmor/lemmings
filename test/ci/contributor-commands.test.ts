import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unknownCommands } from '../../scripts/check-doc-commands.mjs';

const markdown = readFileSync('CONTRIBUTING.md', 'utf8');
const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));

describe('contributor command references', () => {
  it('resolves every documented root npm script', () => {
    expect(unknownCommands(markdown, scripts)).toEqual([]);
  });

  it('rejects a realistic stale build-command mutation with its line number', () => {
    const mutated = markdown.replace('npm run build', 'npm run missing-build');
    const [failure] = unknownCommands(mutated, scripts);
    expect(failure.command).toBe('missing-build');
    expect(mutated.split('\n')[failure.line - 1]).toContain('npm run missing-build');
  });

  it('checks inline and fenced commands while allowing script arguments', () => {
    expect(unknownCommands('`npm run build --workspace sdk`\n```sh\nnpm run missing:watch\n```', { build: '' }))
      .toEqual([{ command: 'missing:watch', line: 3 }]);
  });
});
