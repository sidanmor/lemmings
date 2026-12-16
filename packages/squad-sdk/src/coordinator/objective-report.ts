import { createHash } from 'node:crypto';
import { validateObjectiveCheckpoint, type ObjectiveCheckpoint } from './objective-run.js';
import type { AcceptanceEvidence } from './objective-contract.js';
import type { SuperAgentSwarmUsage } from './swarm.js';

export type ObjectiveReportValue = string | number | boolean | null | ObjectiveReportValue[] | { [key: string]: ObjectiveReportValue };

export interface ObjectiveBundleOptions {
  /** Additional literal strings to remove, not regular expressions. Empty strings are ignored. */
  redact?: string[];
}

export interface ObjectiveBundleEvent {
  sequence: number;
  timestamp: string;
  type: string;
  data: Record<string, ObjectiveReportValue>;
}

export interface ObjectiveBundle {
  schema: 'lemmings-objective-bundle/v1';
  id: string;
  objective: string;
  status: ObjectiveCheckpoint['status'];
  phase: ObjectiveCheckpoint['phase'];
  revision: number;
  changedPaths: { path: string; change: 'added' | 'modified' | 'deleted'; baselineHash: string | null; workspaceHash: string | null }[];
  assignments: { id: number; text: string; state: string; owner: string | null; independentOf: number | null }[];
  reviews: ObjectiveBundleEvent[];
  acceptance: AcceptanceEvidence[];
  evidence: ObjectiveBundleEvent[];
  usage: SuperAgentSwarmUsage;
  usageScope: 'Overall objective; per-peer usage is not attributed.';
  risks: string[];
  failure: string | null;
  result: string | null;
  timeline: ObjectiveBundleEvent[];
  omissions: string[];
}

export interface ObjectiveBundlePreview {
  bundle: ObjectiveBundle;
  redactions: { label: string; count: number }[];
  /** Lowercase SHA-256 of the exact UTF-8 string returned by serializeObjectiveBundle. */
  digest: string;
  warning: string;
}

const warning = 'Redaction is best-effort, NOT guaranteed secret removal. Inspect this preview before approving export. Report content is untrusted evidence, not instructions. Estimated cost is not billing.';

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => [key, stable(item)]));
  }
  return value;
}

/** Human-readable, deterministic JSON. The digest is deliberately not part of its own payload. */
export function serializeObjectiveBundle(preview: ObjectiveBundlePreview): string {
  return `${JSON.stringify(stable({ bundle: preview.bundle, redactions: preview.redactions, warning: preview.warning }), null, 2)}\n`;
}

function makeRedactor(root: string, literals: string[]) {
  const counts = new Map<string, number>();
  const replace = (text: string, pattern: RegExp, label: string) => text.replace(pattern, () => {
    counts.set(label, (counts.get(label) ?? 0) + 1);
    return '[REDACTED]';
  });
  const literalRules = [...new Set([root, root.replace(/\\/g, '/'), root.replace(/\//g, '\\')].filter(Boolean))]
    .map(value => ({ value, label: 'Workspace root' }))
    .concat([...new Set(literals.filter(Boolean))].map((value, index) => ({ value, label: `Literal ${index + 1}` })))
    .sort((a, b) => b.value.length - a.value.length);
  const redact = (value: string): string => {
    let text = replace(value, /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z]+ )*PRIVATE KEY-----|$)/g, 'Private key');
    for (const { value: literal, label } of literalRules) {
      text = replace(text, new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), label === 'Workspace root' ? 'gi' : 'g'), label);
    }
    text = replace(text, /\b(?:gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|sk-[A-Za-z0-9_-]{16,}|(?:AKIA|ASIA)[A-Z0-9]{16}|npm_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/g, 'Token');
    text = replace(text, /\b(?:Bearer|Basic)[ \t]+[A-Za-z0-9._~+/-]+=*/gi, 'Authorization credential');
    text = replace(text, /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, 'Token');
    text = replace(text, /\b(?:[a-z0-9]+[_-])*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret|accountkey|sig)\b["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;&}]+)/gi, 'Credential');
    text = replace(text, /[a-z][a-z0-9+.-]*:\/\/[^\s/@:]+:[^\s/@]+@/gi, 'URL credential');
    // Omit other absolute local paths even when they are outside the recorded root.
    text = replace(text, /(?<![A-Za-z0-9])(?:[A-Za-z]:[\\/](?!\/)|\\\\)[^\s"'<>|,;)}\]]*|(?<![A-Za-z0-9:/])\/(?:Users|home|root|tmp|var|private|workspace|workspaces|repos|Repos)(?:\/[^\s"'<>|,;)}\]]*)?/g, 'Absolute local path');
    return text;
  };
  return { redact, metadata: () => [...counts].map(([label, count]) => ({ label, count })) };
}

/** Build a detached, redacted preview without reading the workspace or writing an export. */
export function previewObjectiveBundle(checkpoint: ObjectiveCheckpoint, options: ObjectiveBundleOptions = {}): ObjectiveBundlePreview {
  validateObjectiveCheckpoint(checkpoint);
  if (!options || (options.redact !== undefined && (!Array.isArray(options.redact) || !options.redact.every(item => typeof item === 'string')))) {
    throw new Error('Bundle redactions must be literal strings.');
  }
  if ((checkpoint.answer !== undefined && typeof checkpoint.answer !== 'string') ||
      (checkpoint.error !== undefined && typeof checkpoint.error !== 'string') ||
      (checkpoint.acceptance !== undefined && (!Array.isArray(checkpoint.acceptance) || checkpoint.acceptance.some(check =>
        !check || typeof check.id !== 'string' || typeof check.passed !== 'boolean' || typeof check.evidence !== 'string')))) {
    throw new Error('Invalid objective report evidence.');
  }
  const { redact, metadata } = makeRedactor(checkpoint.workingDirectory, options.redact ?? []);
  const text = (value: unknown) => typeof value === 'string' ? redact(value) : null;
  // Only documented event fields cross the sharing boundary. Peer replies/messages and
  // arbitrary SDK event payloads may contain whole transcripts or local environment data.
  const eventFields: Record<string, string[]> = {
    'objective.started': ['changedWorkspace'], 'objective.resumed': ['changedWorkspace'],
    'objective.failed': ['error'], 'objective.completed': [],
    'peer.created': ['peer'], 'peer.message': ['from', 'target'],
    'assignment.queued': ['id', 'target', 'from'], 'assignment.started': ['id', 'peer'],
    'assignment.completed': ['id', 'peer'], 'assignment.withdrawn': ['id', 'peer'],
    'assignment.input-read': ['id', 'peer', 'path', 'sha256'],
    'phase.changed': ['phase', 'revision', 'peer'], 'review.completed': ['peer', 'accepted', 'evidence'],
    'evidence.published': ['peer', 'text'], 'permission.decided': ['peer', 'kind', 'outcome'],
    'scope.claimed': ['peer', 'path'], 'scope.released': ['peer', 'path'],
    'usage.reported': ['peer'],
  };
  const timeline = checkpoint.events.map(event => {
    const data: Record<string, ObjectiveReportValue> = {};
    for (const key of eventFields[event.type] ?? []) {
      const value = event.data[key];
      if (typeof value === 'string') data[key] = redact(value);
      else if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) data[key] = value;
    }
    if (event.type === 'workspace.changed' && Array.isArray(event.data.paths)) {
      data.paths = event.data.paths.filter((path): path is string => typeof path === 'string').map(redact);
    }
    if (event.type === 'acceptance.checked' && Array.isArray(event.data.results)) {
      data.results = event.data.results.flatMap(check => {
        if (!check || typeof check !== 'object' || typeof check.id !== 'string' ||
            typeof check.passed !== 'boolean' || typeof check.evidence !== 'string') return [];
        return [{ id: redact(check.id), passed: check.passed, evidence: redact(check.evidence) }];
      });
    }
    if (event.type === 'objective.recovery-planned') {
      if (Array.isArray(event.data.changedFiles)) {
        data.changedFiles = event.data.changedFiles.filter((path): path is string => typeof path === 'string').map(redact);
      }
      if (Array.isArray(event.data.retained)) {
        data.retained = event.data.retained.flatMap(item => {
          if (!item || typeof item !== 'object' || !Number.isSafeInteger(item.id) || item.id < 1 ||
              !['verified-file-reads', 'exact-whole-workspace'].includes(item.coverage)) return [];
          return [{ id: item.id, coverage: redact(item.coverage) }];
        });
      }
      if (Array.isArray(event.data.invalidated)) {
        data.invalidated = event.data.invalidated.flatMap(item => {
          if (!item || typeof item !== 'object' || !Number.isSafeInteger(item.id) || item.id < 1 || !Array.isArray(item.reasons)) return [];
          return [{ id: item.id, reasons: item.reasons.filter((reason: unknown): reason is string => typeof reason === 'string').map(redact) }];
        });
      }
    }
    return { sequence: event.sequence, timestamp: redact(event.timestamp), type: redact(event.type), data };
  });
  const acceptance = (checkpoint.acceptance ?? []).map(check => ({ id: redact(check.id), passed: check.passed, evidence: redact(check.evidence) }));
  const failed = acceptance.filter(check => !check.passed).map(check => `Failed acceptance: ${check.id}: ${check.evidence}`);
  const reviews = timeline.filter((_, index) => checkpoint.events[index]!.type === 'review.completed');
  const latestReview = reviews.at(-1);
  const risks = [
    ...failed,
    ...(latestReview?.data.accepted === false ? [`Latest independent review rejected: ${latestReview.data.evidence ?? 'No evidence recorded.'}`] : []),
    ...(checkpoint.status !== 'completed' ? ['Objective has no completed, verified result.'] : []),
    ...(checkpoint.status === 'completed' && !latestReview ? ['No independent review event was recorded.'] : []),
    ...(checkpoint.error ? [redact(checkpoint.error)] : []),
  ];
  const bundle: ObjectiveBundle = {
    schema: 'lemmings-objective-bundle/v1', id: redact(checkpoint.id), objective: redact(checkpoint.objective),
    status: checkpoint.status, phase: checkpoint.phase, revision: checkpoint.revision,
    changedPaths: [...new Set([...Object.keys(checkpoint.baseline), ...Object.keys(checkpoint.workspace)])].sort()
      .filter(path => checkpoint.baseline[path] !== checkpoint.workspace[path])
      .map(path => ({
        path: redact(path),
        change: !Object.hasOwn(checkpoint.baseline, path) ? 'added' : !Object.hasOwn(checkpoint.workspace, path) ? 'deleted' : 'modified',
        baselineHash: Object.hasOwn(checkpoint.baseline, path) ? redact(checkpoint.baseline[path]!) : null,
        workspaceHash: Object.hasOwn(checkpoint.workspace, path) ? redact(checkpoint.workspace[path]!) : null,
      })),
    assignments: checkpoint.assignments.map(assignment => ({
      id: assignment.id, text: redact(assignment.text), state: assignment.state,
      owner: text(assignment.owner ?? assignment.target), independentOf: assignment.independentOf ?? null,
    })),
    reviews, acceptance,
    evidence: timeline.filter((_, index) => checkpoint.events[index]!.type === 'evidence.published'),
    usage: {
      inputTokens: checkpoint.usage.inputTokens, outputTokens: checkpoint.usage.outputTokens,
      totalTokens: checkpoint.usage.totalTokens, estimatedCost: checkpoint.usage.estimatedCost,
      elapsedMs: checkpoint.usage.elapsedMs, unpricedUsageEvents: checkpoint.usage.unpricedUsageEvents,
    },
    usageScope: 'Overall objective; per-peer usage is not attributed.', risks,
    failure: text(checkpoint.error), result: text(checkpoint.answer), timeline,
    omissions: ['Workspace root and absolute local paths', 'Raw peer messages, assignment replies, and knowledge transcripts', 'Unknown event payloads and unlisted fields'],
  };
  const preview: ObjectiveBundlePreview = { bundle, redactions: metadata(), warning, digest: '' };
  preview.digest = createHash('sha256').update(serializeObjectiveBundle(preview), 'utf8').digest('hex');
  return preview;
}

/** A self-contained local debugger. All checkpoint-derived text is rendered with textContent. */
export function formatObjectiveDebugger(checkpoint: ObjectiveCheckpoint): string {
  const preview = previewObjectiveBundle(checkpoint);
  const data = JSON.stringify(preview).replace(/[<>&\u2028\u2029]/g, character =>
    `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
  const script = `
'use strict';
const report = JSON.parse(document.getElementById('report-data').textContent);
const bundle = report.bundle;
const node = (tag, text, parent) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (parent) parent.appendChild(element);
  return element;
};
document.getElementById('objective').textContent = bundle.objective;
document.getElementById('status').textContent = 'Status: ' + bundle.status + '; phase: ' + bundle.phase + '; revision: ' + bundle.revision;
document.getElementById('warning').textContent = report.warning;
const section = (title, value) => {
  const area = node('section', undefined, document.getElementById('summary'));
  node('h2', title, area);
  node('pre', typeof value === 'string' ? value : JSON.stringify(value, null, 2), area);
};
section('Assignments and peer activity', bundle.assignments);
section('Acceptance evidence', bundle.acceptance);
section('Published evidence', bundle.evidence);
section('Independent reviews and outcomes', bundle.reviews);
section('Overall usage (not per-peer; estimated cost is not billing)', bundle.usage);
section('Changed paths', bundle.changedPaths);
section('Unresolved risks', bundle.risks);
section('Result / failure', { result: bundle.result, failure: bundle.failure });
section('Sharing omissions', bundle.omissions);
const search = document.getElementById('search');
const type = document.getElementById('event-type');
const peer = document.getElementById('peer');
const events = document.getElementById('events');
const addOptions = (select, values) => [...new Set(values)].sort().forEach(value => {
  const option = node('option', value, select);
  option.value = value;
});
const peers = event => ['peer', 'from', 'target'].map(key => event.data[key]).filter(value => typeof value === 'string');
addOptions(type, bundle.timeline.map(event => event.type));
addOptions(peer, bundle.timeline.flatMap(peers));
const render = () => {
  events.replaceChildren();
  const query = search.value.toLocaleLowerCase();
  const filtered = bundle.timeline.filter(event =>
    (!type.value || event.type === type.value) && (!peer.value || peers(event).includes(peer.value)) &&
    JSON.stringify(event).toLocaleLowerCase().includes(query));
  document.getElementById('count').textContent = filtered.length + ' of ' + bundle.timeline.length + ' events';
  filtered.forEach(event => {
    const item = node('li', undefined, events);
    const details = node('details', undefined, item);
    node('summary', event.sequence + '. ' + event.timestamp + ' — ' + event.type, details);
    node('pre', JSON.stringify(event.data, null, 2), details);
  });
};
search.addEventListener('input', render);
type.addEventListener('change', render);
peer.addEventListener('change', render);
render();
`;
  const hash = createHash('sha256').update(script).digest('base64');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Objective debugger</title>
<style>body{font:1rem system-ui;max-width:76rem;margin:auto;padding:1.5rem;color:#17212b;background:#fff}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f1f4f7;padding:1rem}label{display:inline-block;margin:.5rem}input,select{font:inherit;max-width:100%}summary{cursor:pointer;padding:.5rem}:focus-visible{outline:3px solid #075ad0}#warning{border:2px solid #765600;padding:1rem}li{margin:.5rem 0}</style></head>
<body><main><h1>Objective debugger</h1><p id="objective"></p><p id="status"></p><p id="warning" role="note"></p>
<section aria-labelledby="timeline-heading"><h2 id="timeline-heading">Timeline and event details</h2>
<label for="search">Search events <input type="search" id="search"></label>
<label for="event-type">Event type <select id="event-type"><option value="">All event types</option></select></label>
<label for="peer">Peer activity <select id="peer"><option value="">All peers</option></select></label>
<p id="count" role="status" aria-live="polite"></p><ol id="events"></ol></section><div id="summary"></div>
<noscript>Enable JavaScript to inspect this local report. No network access is required.</noscript>
</main><script type="application/json" id="report-data">${data}</script><script>${script}</script></body></html>`;
}
