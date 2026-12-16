import { describe, expect, it } from 'vitest';
import {
  objectiveAssignmentHash, planObjectiveRecovery, validateObjectiveCheckpoint,
  type ObjectiveAssignment, type ObjectiveCheckpoint,
} from '../packages/squad-sdk/src/coordinator/objective-run.js';

const hash = 'a'.repeat(64);
const workspace = { 'input.txt': hash };
function fixture(): ObjectiveCheckpoint {
  const assignments: ObjectiveAssignment[] = [1, 2, 3].map(id => ({
    id, text: `Assignment ${id}`, state: 'done', owner: `super-${id}`, result: `Evidence ${id}`,
  }));
  const events = assignments.map(item => ({
    sequence: item.id, timestamp: '2026-01-01T00:00:00Z', type: 'assignment.completed',
    data: { id: item.id, peer: item.owner, result: item.result },
  }));
  for (const item of assignments) item.recovery = {
    schema: 'whole-workspace/v1', workspace: { ...workspace }, contextHash: hash,
    assignmentHash: objectiveAssignmentHash(item), dependencies: item.id === 1 ? [] : [item.id - 1],
    owner: item.owner!, completedEvent: item.id, unsafeReasons: [],
  };
  return {
    schema: 'lemmings-objective/v1', id: 'recovery', objective: 'Verify evidence', workingDirectory: 'workspace',
    status: 'failed', phase: 'verification', revision: 1, nextPeer: 8, assignments, events, knowledge: [],
    baseline: {}, workspace: { ...workspace }, limits: { maxTokens: 100 },
    usage: { inputTokens: 2, outputTokens: 1, totalTokens: 3, estimatedCost: 0.1, elapsedMs: 1, unpricedUsageEvents: 0 },
  };
}

describe('conservative objective recovery planning', () => {
  it('retains exact whole-workspace evidence without mutating the checkpoint', () => {
    const saved = fixture();
    const before = structuredClone(saved);
    expect(planObjectiveRecovery(saved, workspace, hash)).toEqual({
      changedFiles: [], retained: [1, 2, 3].map(id => ({ id, coverage: 'exact-whole-workspace' })), invalidated: [],
    });
    expect(saved).toEqual(before);
  });

  it.each([
    { name: 'changed', current: { 'input.txt': 'b'.repeat(64) }, paths: ['input.txt'] },
    { name: 'added', current: { ...workspace, 'new.txt': hash }, paths: ['new.txt'] },
    { name: 'deleted', current: {}, paths: ['input.txt'] },
  ])('invalidates whole-workspace dependencies for $name files', ({ current, paths }) => {
    const plan = planObjectiveRecovery(fixture(), current, hash);
    expect(plan.changedFiles).toEqual(paths);
    expect(plan.retained).toEqual([]);
    expect(plan.invalidated).toHaveLength(3);
    expect(plan.invalidated.every(item => item.reasons.includes('Whole-workspace inputs changed.'))).toBe(true);
  });

  it('compares each assignment input rather than just the last checkpoint workspace', () => {
    const saved = fixture();
    saved.workspace = { 'input.txt': 'b'.repeat(64) };
    saved.assignments[1]!.recovery!.workspace = saved.workspace;
    saved.assignments[2]!.recovery!.workspace = saved.workspace;
    expect(planObjectiveRecovery(saved, workspace, hash)).toMatchObject({
      changedFiles: ['input.txt'], retained: [{ id: 1 }], invalidated: [{ id: 2 }, { id: 3 }],
    });
  });

  it.each(['missing', 'unsupported', 'working', 'result', 'dependency', 'side effects', 'context'] as const)(
    'invalidates %s provenance and all downstream evidence', failure => {
      const saved = fixture();
      const first = saved.assignments[0]!;
      if (failure === 'missing') delete first.recovery;
      if (failure === 'unsupported') Object.assign(first.recovery!, { schema: 'future/v2' });
      if (failure === 'working') first.state = 'working';
      if (failure === 'result') first.result = 'Tampered evidence';
      if (failure === 'dependency') first.recovery!.dependencies = [99];
      if (failure === 'side effects') first.recovery!.unsafeReasons = ['External side effects are unknown.'];
      if (failure === 'context') first.recovery!.contextHash = 'different';
      const plan = planObjectiveRecovery(saved, workspace, hash);
      expect(plan.retained).toEqual([]);
      expect(plan.invalidated.map(item => item.id)).toEqual([1, 2, 3]);
      expect(plan.invalidated[2]!.reasons).toEqual(['Dependency assignment 2 was invalidated.']);
    },
  );

  it('keeps legacy checkpoints readable without upgrading their unsupported evidence', () => {
    const saved = fixture();
    for (const item of saved.assignments) delete item.recovery;
    expect(() => validateObjectiveCheckpoint(saved)).not.toThrow();
    expect(planObjectiveRecovery(saved, workspace, hash).retained).toEqual([]);
    Object.assign(saved.assignments[0]!, { recovery: { schema: 'unknown', dependencies: 'untrusted' } });
    expect(() => validateObjectiveCheckpoint(saved)).not.toThrow();
    expect(planObjectiveRecovery(saved, workspace, hash).retained).toEqual([]);
  });

  it('requires exact recorder-owned read observations for restricted evidence', () => {
    const saved = fixture();
    const first = saved.assignments[0]!;
    first.recovery!.schema = 'restricted-files/v1';
    expect(planObjectiveRecovery(saved, workspace, hash, workspace).invalidated[0]!.reasons)
      .toContain('Verified read observation provenance is missing.');
    saved.events.unshift({
      sequence: 1, timestamp: '2026-01-01T00:00:00Z', type: 'assignment.input-read',
      data: { id: first.id, peer: first.owner, path: 'input.txt', sha256: hash },
    });
    saved.events.forEach((event, index) => { event.sequence = index + 1; });
    for (const item of saved.assignments) item.recovery!.completedEvent++;
    expect(planObjectiveRecovery(saved, workspace, hash, workspace).retained).toHaveLength(3);
    first.recovery!.workspace = {};
    expect(planObjectiveRecovery(saved, workspace, hash, workspace).invalidated[0]!.reasons)
      .toContain('Verified read observation provenance is missing.');
  });

  it('invalidates rejected artifact evidence while retaining subsequent independent corrective work', () => {
    const saved = fixture();
    saved.events.splice(2, 0, {
      sequence: 3, timestamp: '2026-01-01T00:00:00Z', type: 'review.completed',
      data: { peer: 'super-4', accepted: false, evidence: 'Unsupported artifact' },
    });
    saved.events[3]!.sequence = 4;
    saved.assignments[2]!.recovery!.completedEvent = 4;
    saved.assignments[2]!.recovery!.dependencies = [];
    expect(planObjectiveRecovery(saved, workspace, hash)).toMatchObject({
      retained: [{ id: 3 }], invalidated: [{ id: 1 }, { id: 2 }],
    });
  });
});
