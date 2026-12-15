import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  selectEvidenceMemory,
  type EvidenceMemoryEntry,
} from '../packages/squad-sdk/src/coordinator/evidence-memory.js';

const now = '2026-12-15T10:00:00.000Z';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
let workspace: string;
let fixture: string;

function entry(id: string, overrides: Partial<EvidenceMemoryEntry> = {}): EvidenceMemoryEntry {
  return { id, text: 'Verified memory storage', provenance: ['test/source.ts:10'], verifiedAt: '2026-12-14T10:00:00Z', ...overrides };
}

function select(entries: EvidenceMemoryEntry[], options: Record<string, unknown> = {}) {
  return selectEvidenceMemory(entries, { query: 'memory storage', workingDirectory: workspace, now, ...options });
}

beforeEach(async () => {
  fixture = await mkdtemp(path.join(process.cwd(), '.evidence-memory-test-'));
  workspace = path.join(fixture, 'workspace');
  await mkdir(workspace);
});

afterEach(async () => {
  await rm(fixture, { recursive: true, force: true });
});

describe('selectEvidenceMemory', () => {
  it('ranks distinct case-insensitive text/tag overlap deterministically and excludes unrelated evidence', async () => {
    const entries = [
      entry('one', { text: 'MEMORY memory memory' }),
      entry('two', { text: 'Memory guidance', tags: ['storage'] }),
      entry('tie', { text: 'Storage guidance', tags: ['memory'] }),
      entry('unrelated', { text: 'Routing costs' }),
    ];
    expect((await select(entries)).map(value => value.id)).toEqual(['two', 'tie', 'one']);
    expect(await select(entries, { query: '  !!!  ' })).toEqual([]);
    expect(await select(entries, { query: 'unknown' })).toEqual([]);
    expect((await select(entries))[0]?.provenance).toEqual(['test/source.ts:10']);
  });

  it('enforces count and serialized character limits without truncating evidence', async () => {
    const large = entry('large', { text: `memory storage ${'x'.repeat(500)}` });
    const small = entry('small', { text: 'memory' });
    const size = JSON.stringify(small).length;
    expect(await select([large, small], { maxCharacters: size })).toEqual([small]);
    expect(await select([small], { maxCharacters: size - 1 })).toEqual([]);
    expect(await select([large, small], { maxEntries: 1 })).toEqual([large]);
    expect(await select([small], { maxEntries: 0 })).toEqual([]);
    expect(await select([small], { maxCharacters: 0 })).toEqual([]);
    expect(await select([entry('oversized', { text: `memory ${'x'.repeat(8000)}` })])).toEqual([]);
    expect(await select(Array.from({ length: 7 }, (_, i) => entry(String(i))))).toHaveLength(5);
  });

  it('omits future verification and expired entries, including expiry at now', async () => {
    const valid = entry('valid', { verifiedAt: now, expiresAt: '2026-12-15T10:00:01Z' });
    expect(await select([
      entry('future', { verifiedAt: '2026-12-15T10:00:01Z' }),
      entry('expired', { expiresAt: '2026-12-01T10:00:00Z' }),
      entry('boundary', { expiresAt: now }),
      valid,
    ])).toEqual([valid]);
    expect(await select([valid], { now: new Date(now) })).toEqual([valid]);
    expect(await select([entry('offset', { verifiedAt: '2026-12-15T12:00:00+02:00' })])).toHaveLength(1);
  });

  it('requires all file hashes to match and omits missing or changed files', async () => {
    await mkdir(path.join(workspace, 'src'));
    await writeFile(path.join(workspace, 'src', 'file.ts'), 'original');
    const evidence = entry('valid', { fileConditions: [{ path: 'src/file.ts', sha256: hash('original') }] });
    expect(await select([evidence])).toEqual([evidence]);
    await writeFile(path.join(workspace, 'src', 'file.ts'), 'changed');
    expect(await select([evidence])).toEqual([]);
    expect(await select([entry('missing', { fileConditions: [{ path: 'absent.ts', sha256: hash('') }] })])).toEqual([]);
    evidence.fileConditions = [
      { path: 'src\\file.ts', sha256: hash('changed') },
      { path: 'missing/file.ts', sha256: hash('') },
    ];
    expect(await select([evidence])).toEqual([]);
  });

  it.each([
    null, {}, { id: '' }, { text: ' ' }, { provenance: [] }, { provenance: [''] },
    { provenance: [1] }, { verifiedAt: 'yesterday' }, { verifiedAt: '2026-02-30T00:00:00Z' },
    { expiresAt: '2026-01-01' }, { tags: [1] }, { fileConditions: {} },
    { fileConditions: [{ path: 'safe.ts', sha256: 'A'.repeat(64) }] },
    { fileConditions: [{ path: 'safe.ts' }] }, { unexpected: 'field' },
  ])('rejects malformed entries even when unrelated or out of budget: %j', async invalid => {
    const value = invalid === null ? null : { ...entry('invalid'), ...invalid };
    // An empty object is itself malformed, rather than a patch to a valid entry.
    const candidate = invalid && Object.keys(invalid).length === 0 ? {} : value;
    await expect(select([candidate as EvidenceMemoryEntry], { query: 'unrelated', maxEntries: 0 })).rejects.toThrow();
  });

  it('rejects duplicate ids, malformed containers, and malformed options', async () => {
    await expect(select([entry('same'), entry('same')])).rejects.toThrow('Duplicate');
    await expect(selectEvidenceMemory(null as never, {} as never)).rejects.toThrow('entries');
    await expect(selectEvidenceMemory([], null as never)).rejects.toThrow('options');
    for (const options of [
      { query: null }, { workingDirectory: '' }, { maxEntries: -1 }, { maxEntries: 1.5 }, { maxEntries: null },
      { maxCharacters: null }, { maxCharacters: NaN }, { maxCharacters: Infinity }, { now: new Date(NaN) }, { now: 'bad' },
    ]) {
      await expect(select([], options)).rejects.toThrow();
    }
  });

  it.each(['/absolute', '\\rooted', 'C:\\absolute', 'C:relative', '\\\\server\\share', '../outside',
    'src/../outside', 'src\\..\\outside', './file', 'file:stream', 'src//file', 'src/evil. /file', 'nul\u0000'])
  ('rejects unsafe portable paths: %s', async unsafe => {
    await expect(select([entry('unsafe', { fileConditions: [{ path: unsafe, sha256: hash('') }] })]))
      .rejects.toThrow('relative workspace');
  });

  it('rejects directory junctions/symlinks and file symlinks before following them', async () => {
    const outside = path.join(fixture, 'outside');
    await mkdir(outside);
    await writeFile(path.join(outside, 'secret'), 'outside');
    await symlink(outside, path.join(workspace, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
    await expect(select([entry('escape', { fileConditions: [{ path: 'link/secret', sha256: hash('outside') }] })]))
      .rejects.toThrow('symbolic links or junctions');
    await symlink(workspace, path.join(workspace, 'internal'), process.platform === 'win32' ? 'junction' : 'dir');
    await expect(select([entry('internal', { fileConditions: [{ path: 'internal/file', sha256: hash('') }] })]))
      .rejects.toThrow('symbolic links or junctions');
    if (process.platform !== 'win32') {
      await symlink(path.join(outside, 'secret'), path.join(workspace, 'file-link'));
      await expect(select([entry('file', { fileConditions: [{ path: 'file-link', sha256: hash('outside') }] })]))
        .rejects.toThrow('symbolic links or junctions');
    }
  });

  it('propagates unexpected filesystem errors instead of treating them as stale evidence', async () => {
    await mkdir(path.join(workspace, 'directory'));
    await expect(select([entry('directory', { fileConditions: [{ path: 'directory', sha256: hash('') }] })]))
      .rejects.toThrow('regular files');
    await expect(select([], { workingDirectory: path.join(workspace, 'absent') })).rejects.toThrow();
  });
});
