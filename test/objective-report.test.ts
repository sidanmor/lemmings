import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { formatObjectiveDebugger, previewObjectiveBundle, serializeObjectiveBundle } from '../packages/squad-sdk/src/coordinator/objective-report.js';
import type { ObjectiveCheckpoint } from '../packages/squad-sdk/src/coordinator/objective-run.js';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function fixture(): ObjectiveCheckpoint {
  return {
    schema: 'lemmings-objective/v1', id: 'report-test', objective: 'Prove the result',
    workingDirectory: 'C:\\Users\\private\\repo', status: 'completed', phase: 'verification', revision: 0, nextPeer: 3,
    assignments: [
      { id: 1, text: 'Implement', state: 'done', owner: 'peer-1', result: 'RAW REPLY' },
      { id: 2, text: 'Verify independently', state: 'done', owner: 'peer-2', independentOf: 1, result: 'RAW REVIEW REPLY' },
    ],
    knowledge: [{ from: 'peer-1', text: 'RAW KNOWLEDGE' }],
    baseline: { 'modified.ts': hash('before'), 'deleted.ts': hash('deleted'), 'same.ts': hash('same') },
    workspace: { 'modified.ts': hash('after'), 'added.ts': hash('new'), 'same.ts': hash('same') },
    limits: {}, usage: { inputTokens: 2, outputTokens: 1, totalTokens: 3, elapsedMs: 42, estimatedCost: 0.1, unpricedUsageEvents: 1 },
    events: [
      { sequence: 1, timestamp: '2026-01-01T00:00:00Z', type: 'peer.message', data: { from: 'peer-1', target: 'peer-2', text: 'RAW MESSAGE' } },
      { sequence: 2, timestamp: '2026-01-01T00:00:01Z', type: 'evidence.published', data: { peer: 'peer-1', text: 'Tests passed' } },
      { sequence: 3, timestamp: '2026-01-01T00:00:02Z', type: 'review.completed', data: { peer: 'peer-2', accepted: true, evidence: 'Independent check passed' } },
      { sequence: 4, timestamp: '2026-01-01T00:00:03Z', type: 'objective.completed', data: {} },
    ],
    acceptance: [{ id: 'tests', passed: true, evidence: 'Exit 0' }], answer: 'Verified',
  };
}

describe('share-safe objective bundles', () => {
  it('exports changed paths and independent verification without raw workspace or peer transcripts', () => {
    const checkpoint = fixture();
    const original = JSON.stringify(checkpoint);
    const preview = previewObjectiveBundle(checkpoint);
    expect(preview.bundle.changedPaths.map(({ path, change }) => ({ path, change }))).toEqual([
      { path: 'added.ts', change: 'added' }, { path: 'deleted.ts', change: 'deleted' }, { path: 'modified.ts', change: 'modified' },
    ]);
    expect(preview.bundle.changedPaths[2]).toMatchObject({ baselineHash: hash('before'), workspaceHash: hash('after') });
    expect(preview.bundle.reviews[0]?.data).toEqual({ peer: 'peer-2', accepted: true, evidence: 'Independent check passed' });
    expect(preview.bundle.acceptance[0]?.passed).toBe(true);
    expect(preview.bundle.result).toBe('Verified');
    expect(preview.bundle.risks).toEqual([]);
    expect(preview.bundle.usageScope).toContain('Overall');
    expect(preview.bundle.evidence[0]?.data.text).toBe('Tests passed');
    const serialized = serializeObjectiveBundle(preview);
    for (const raw of ['RAW REPLY', 'RAW REVIEW REPLY', 'RAW KNOWLEDGE', 'RAW MESSAGE', checkpoint.workingDirectory]) {
      expect(serialized).not.toContain(raw);
    }
    expect(JSON.stringify(checkpoint)).toBe(original);
  });

  it('redacts literal metacharacters, root variants and obvious credentials from the preview itself', () => {
    const checkpoint = fixture();
    const token = 'ghp_abcdefghijklmnopqrstuvwxyz123456';
    const privateKey = '-----BEGIN RSA PRIVATE KEY-----\nprivate-material\n-----END RSA PRIVATE KEY-----';
    checkpoint.objective = `C:\\Users\\private\\repo C:/Users/private/repo ${token} ${privateKey} literal.*[x]`;
    checkpoint.answer = 'password="very-secret" Bearer top.secret.value api_key=other-secret OPENAI_API_KEY=env-secret Authorization: Basic dXNlcjpwYXNz https://name:pass@example.org /home/person/outside C:\\elsewhere\\file';
    checkpoint.events[1]!.data.text = 'literal.*[x] literalAAAx';
    const preview = previewObjectiveBundle(checkpoint, { redact: ['literal.*[x]', ''] });
    const all = JSON.stringify(preview);
    for (const raw of [token, privateKey, 'private-material', 'very-secret', 'top.secret.value', 'other-secret',
      'env-secret', 'dXNlcjpwYXNz', 'name:pass', '/home/person', 'elsewhere', 'literal.*[x]', 'Users', 'private/repo']) expect(all).not.toContain(raw);
    expect(all).toContain('literalAAAx');
    expect(preview.redactions).toContainEqual({ label: 'Literal 1', count: 2 });
    expect(preview.warning).toContain('NOT guaranteed secret removal');
    expect(preview.redactions.every(item => item.count > 0)).toBe(true);
  });

  it('preserves ordinary URLs while still redacting Windows and UNC paths', () => {
    const checkpoint = fixture();
    const urls = ['https://example.org/evidence', 'http://example.org/result', 'ftp://example.org/report', 'x://example.org/resource'];
    checkpoint.answer = `${urls.join(' ')} C:\\elsewhere\\secret.txt D:/private/evidence.txt \\\\server\\share\\secret.txt`;
    const preview = previewObjectiveBundle(checkpoint);
    for (const url of urls) expect(preview.bundle.result).toContain(url);
    expect(preview.bundle.result).not.toContain('secret.txt');
    expect(preview.bundle.result).not.toContain('private/evidence');
    expect(preview.bundle.result).not.toContain('server');
    expect(preview.redactions).toContainEqual({ label: 'Absolute local path', count: 3 });
  });

  it('produces deterministic, human-readable exact-byte export digests, including reordered maps', () => {
    const first = fixture();
    const second = fixture();
    second.baseline = Object.fromEntries(Object.entries(second.baseline).reverse());
    const preview = previewObjectiveBundle(first);
    expect(preview.digest).toBe(hash(serializeObjectiveBundle(preview)));
    expect(previewObjectiveBundle(second)).toEqual(preview);
    expect(serializeObjectiveBundle(preview)).toContain('\n  "bundle": {');
    first.answer = 'Different answer';
    expect(previewObjectiveBundle(first).digest).not.toBe(preview.digest);
  });

  it('retains failed evidence and failure without presenting a verified result', () => {
    const checkpoint = fixture();
    checkpoint.status = 'failed';
    delete checkpoint.answer;
    checkpoint.error = 'Verification failed in C:\\Users\\private\\repo';
    checkpoint.acceptance![0] = { id: 'tests', passed: false, evidence: 'Exit 1' };
    checkpoint.events[2]!.data = { peer: 'peer-2', accepted: false, evidence: 'Regression found' };
    const preview = previewObjectiveBundle(checkpoint);
    expect(preview.bundle.failure).toContain('Verification failed');
    expect(preview.bundle.result).toBeNull();
    expect(preview.bundle.acceptance[0]?.passed).toBe(false);
    expect(preview.bundle.risks.join('\n')).toContain('Regression found');
    expect(preview.bundle.risks.join('\n')).toContain('Failed acceptance');
    expect(preview.bundle.risks.join('\n')).toContain('no completed, verified result');
  });

  it('drops arbitrary nested event data and extra usage fields rather than sharing transcripts', () => {
    const checkpoint = fixture();
    checkpoint.events[0]!.data.transcript = { nested: 'HIDDEN TRANSCRIPT' };
    Object.assign(checkpoint.usage, { rawSession: 'HIDDEN USAGE' });
    checkpoint.events.push({ sequence: 5, timestamp: '2026-01-01T00:00:04Z', type: 'extension.custom', data: { anything: 'HIDDEN EXTENSION' } });
    expect(JSON.stringify(previewObjectiveBundle(checkpoint))).not.toContain('HIDDEN');
  });

  it('includes only allowlisted recovery evidence with redacted paths and reasons and safe debugger rendering', () => {
    const checkpoint = fixture();
    const token = 'ghp_abcdefghijklmnopqrstuvwxyz123456';
    const hostile = '</script><img src=x onerror=alert(1)>';
    checkpoint.events.push(
      { sequence: 5, timestamp: '2026-01-01T00:00:04Z', type: 'assignment.input-read', data: {
        id: 1, peer: 'peer-1', path: `${checkpoint.workingDirectory}\\input.ts`, sha256: hash('input'),
        transcript: 'HIDDEN INPUT TRANSCRIPT',
      } },
      { sequence: 6, timestamp: '2026-01-01T00:00:05Z', type: 'objective.recovery-planned', data: {
        changedFiles: [`${checkpoint.workingDirectory}\\input.ts`, 'safe.ts', 123],
        retained: [
          { id: 1, coverage: 'verified-file-reads', transcript: 'HIDDEN RETAINED TRANSCRIPT' },
          { id: 2, coverage: 'exact-whole-workspace' }, { id: 3, coverage: 'HIDDEN UNKNOWN COVERAGE' },
        ],
        invalidated: [{ id: 3, reasons: [`Changed ${checkpoint.workingDirectory}\\input.ts ${token} ${hostile} literal.*[x]`, 123],
          transcript: 'HIDDEN INVALIDATED TRANSCRIPT' }],
        transcript: 'HIDDEN RECOVERY TRANSCRIPT',
      } },
    );
    const preview = previewObjectiveBundle(checkpoint, { redact: ['literal.*[x]', 'peer-1', hash('input'), 'verified-file-reads'] });
    expect(preview.bundle.timeline[4]?.data).toEqual({
      id: 1, peer: '[REDACTED]', path: '[REDACTED]\\input.ts', sha256: '[REDACTED]',
    });
    expect(preview.bundle.timeline[5]?.data).toEqual({
      changedFiles: ['[REDACTED]\\input.ts', 'safe.ts'],
      retained: [{ id: 1, coverage: '[REDACTED]' }, { id: 2, coverage: 'exact-whole-workspace' }],
      invalidated: [{ id: 3, reasons: [`Changed [REDACTED]\\input.ts [REDACTED] ${hostile} [REDACTED]`] }],
    });
    const serialized = serializeObjectiveBundle(preview);
    for (const raw of ['HIDDEN', token, checkpoint.workingDirectory, 'literal.*[x]']) expect(serialized).not.toContain(raw);
    const html = formatObjectiveDebugger(checkpoint);
    expect(html).not.toContain(hostile);
    expect(html).not.toContain(token);
    expect(html).not.toContain('HIDDEN');
    expect(html).toContain('objective.recovery-planned');
  });

  it('redacts partial private keys and hash literals without losing review classifications', () => {
    const checkpoint = fixture();
    checkpoint.answer = '-----BEGIN OPENSSH PRIVATE KEY-----\ntruncated-key-material';
    const preview = previewObjectiveBundle(checkpoint, { redact: [hash('before'), 'review.completed'] });
    expect(JSON.stringify(preview)).not.toContain('truncated-key-material');
    expect(JSON.stringify(preview)).not.toContain(hash('before'));
    expect(preview.bundle.reviews).toHaveLength(1);
    expect(preview.bundle.risks).toEqual([]);
  });

  it('validates checkpoints, optional report evidence and redaction options', () => {
    expect(() => previewObjectiveBundle({ ...fixture(), schema: 'future' } as never)).toThrow();
    expect(() => formatObjectiveDebugger({ ...fixture(), usage: {} } as never)).toThrow();
    expect(() => previewObjectiveBundle({ ...fixture(), acceptance: [{ passed: 'yes' }] } as never)).toThrow('evidence');
    expect(() => previewObjectiveBundle(fixture(), { redact: [123] } as never)).toThrow('literal');
  });
});

class Element {
  textContent = '';
  value = '';
  children: Element[] = [];
  listeners: Record<string, () => void> = {};
  appendChild(child: Element) { this.children.push(child); }
  replaceChildren() { this.children = []; }
  addEventListener(name: string, callback: () => void) { this.listeners[name] = callback; }
}

describe('interactive objective debugger', () => {
  it('contains hostile data without HTML/script injection and renders searchable, filterable event details', () => {
    const checkpoint = fixture();
    const hostile = '</script><img src=x onerror=alert(1)><script>alert("pwn")</script>\u2028&';
    checkpoint.objective = hostile;
    checkpoint.events[1]!.data.text = hostile;
    const html = formatObjectiveDebugger(checkpoint);
    expect(html).not.toContain(hostile);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('innerHTML');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('aria-live="polite"');
    const payload = html.match(/<script type="application\/json" id="report-data">([\s\S]*?)<\/script>/)![1]!;
    const code = html.match(/<script>([\s\S]*?)<\/script>/)![1]!;
    const elements = new Map<string, Element>();
    for (const id of ['report-data', 'objective', 'status', 'warning', 'summary', 'search', 'event-type', 'peer', 'events', 'count']) {
      elements.set(id, new Element());
    }
    elements.get('report-data')!.textContent = payload;
    runInNewContext(code, { document: { getElementById: (id: string) => elements.get(id), createElement: () => new Element() } });
    expect(elements.get('objective')!.textContent).toBe(hostile);
    expect(elements.get('events')!.children).toHaveLength(4);
    expect(elements.get('events')!.children[1]!.children[0]!.children[1]!.textContent).toContain('</script>');
    elements.get('search')!.value = 'independent check';
    elements.get('search')!.listeners.input!();
    expect(elements.get('events')!.children).toHaveLength(1);
    elements.get('search')!.value = '';
    elements.get('event-type')!.value = 'evidence.published';
    elements.get('event-type')!.listeners.change!();
    expect(elements.get('events')!.children).toHaveLength(1);
    elements.get('peer')!.value = 'peer-2';
    elements.get('peer')!.listeners.change!();
    expect(elements.get('events')!.children).toHaveLength(0);
    expect(elements.get('count')!.textContent).toBe('0 of 4 events');
    expect(html).toContain(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
  });
});
