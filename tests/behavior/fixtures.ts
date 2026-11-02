/** Entirely synthetic fixtures. These are not real user observations or model evidence. */
import {EVENT_TYPES, type BehavioralEvent, type EventInput, type Preferences} from '../../lib/behavior';
export const NOW = Date.parse('2026-10-28T12:00:00.000Z');
export const USER_A = 'u_' + 'a'.repeat(64);
export const USER_B = 'u_' + 'b'.repeat(64);
export const ENABLED: Preferences = {collectionEnabled: true, interventionsEnabled: false, personalizationEnabled: false, recoveryHistoryEnabled: false, trainingEnabled: false, externalTransferEnabled: false, retentionDays: 90, maxEvents: 2000};
export const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
export const iso = (offset = 0) => new Date(NOW + offset).toISOString();
export function syntheticInput(n: number, type: EventInput['type'] = 'task_created', overrides: Partial<EventInput> = {}): EventInput {
  return {
    eventId: uuid(n), type, timestamp: iso(-1000), source: 'synthetic', taskId: 'task-1', context: {},
    ...(type.startsWith('step_') ? {stepId: 'step-1'} : {}),
    ...(type.startsWith('intervention_') ? {interventionId: uuid(999), interventionType: 'smaller_step', policyVersion: 'synthetic-policy-v0'} : {}),
    ...(['step_generated', 'task_breakdown_modified'].includes(type) ? {breakdownRevision: 'revision-1'} : {}),
    ...overrides,
  };
}
export function syntheticEvent(n: number, type: EventInput['type'] = 'task_created', overrides: Partial<BehavioralEvent> = {}): BehavioralEvent {
  return {...syntheticInput(n, type), context: {}, schemaVersion: 1, userId: USER_A, recordedAt: iso(), ...overrides} as BehavioralEvent;
}
export const allEventInputs = EVENT_TYPES.map((type, index) => syntheticInput(index + 1, type));
export function syntheticHistory(count: number, outcome: 'complete' | 'abandon'): EventInput[] {
  return Array.from({length: count}, (_, index) => {
    const taskId = `synthetic-task-${index}`;
    return [
      syntheticInput(index * 3 + 1, 'task_created', {taskId, timestamp: iso(-60_000)}),
      syntheticInput(index * 3 + 2, 'task_started', {taskId, timestamp: iso(-50_000)}),
      syntheticInput(index * 3 + 3, outcome === 'complete' ? 'task_completed' : 'task_abandoned', {taskId, timestamp: iso(-1000)}),
    ];
  }).flat();
}
