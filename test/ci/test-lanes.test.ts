import { readFileSync, globSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { integrationTests } from '../../vitest.config.js';

const workflow = parse(readFileSync('.github/workflows/squad-ci.yml', 'utf8'));

describe('CI test lanes', () => {
  it('discovers every existing test file exactly once across both projects', () => {
    const listed: Array<{ file: string; projectName: string }> = JSON.parse(execFileSync(process.execPath, [
      join('node_modules', 'vitest', 'vitest.mjs'), 'list', '--filesOnly', '--json',
    ], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }));
    const normalize = (file: string) => resolve(file).replace(/\\/g, '/');
    const expected = globSync('test/**/*.test.ts').map(normalize).sort();
    const actual = listed.map(test => normalize(test.file)).sort();
    expect(actual).toEqual(expected);
    expect(new Set(listed.map(test => test.projectName))).toEqual(new Set(['unit', 'integration']));
  }, 30_000);

  it('uses the committed lockfile without installing integration tools in the unit lane', () => {
    for (const id of ['unit-test', 'integration-test']) {
      const commands = workflow.jobs[id].steps.map((step: { run?: string }) => step.run ?? '').join('\n');
      expect(commands).toContain('workspace-lockfile.mjs check');
      expect(commands).toContain('npm ci');
      expect(commands).not.toMatch(/npm install|workspace-lockfile\.mjs fix/);
    }
    const unit = JSON.stringify(workflow.jobs['unit-test']);
    expect(unit).toContain('npm run test:unit');
    expect(unit).not.toMatch(/playwright|gh extension install|Install docs dependencies/);
    const integration = JSON.stringify(workflow.jobs['integration-test']);
    expect(integration).toContain('npm run test:integration');
    expect(integration).toContain('playwright install');
    expect(integration).toContain('gh extension install --pin');
  });

  it('keeps the existing required test check dependent on both lanes', () => {
    expect(workflow.jobs.test.needs).toEqual(['changes', 'unit-test', 'integration-test']);
    expect(workflow.jobs.test.if).toContain('always()');
    const step = workflow.jobs.test.steps[0];
    expect(step.env.UNIT_RESULT).toBe('${{ needs.unit-test.result }}');
    expect(step.env.INTEGRATION_RESULT).toBe('${{ needs.integration-test.result }}');
    expect(step.run).toBe('test "$UNIT_RESULT" = success && test "$INTEGRATION_RESULT" = success');
  });

  it('routes browser, compiled-workflow and docs-build suites to integration', () => {
    const integration = new Set(integrationTests.flatMap(pattern => globSync(pattern).map(file => file.replace(/\\/g, '/'))));
    for (const file of ['test/aspire-integration.test.ts', 'test/gh-aw-quality.test.ts', 'test/docs-build.test.ts']) {
      expect(integration.has(file), file).toBe(true);
    }
    expect(integration.has('test/storage-provider.test.ts')).toBe(false);
  });
});
