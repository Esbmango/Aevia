import {eventSchema, userIdSchema, type BehavioralEvent, type BehavioralContext} from './schema';

export const FEATURE_VERSION = 'behavior-features-v1';
export interface FeatureQuery {
  userId: string;
  asOf: string;
  taskId?: string;
  includeSynthetic?: boolean;
}

/** Point-in-time observations, never probabilities, failure labels or causal effects. */
export function extractBehavioralFeatures(input: readonly BehavioralEvent[], query: FeatureQuery) {
  userIdSchema.parse(query.userId);
  const asOf = Date.parse(query.asOf);
  if (!Number.isFinite(asOf)) throw new Error('Invalid feature cutoff');
  const seen = new Set<string>();
  const events = input.map(event => eventSchema.parse(event)).filter(event => {
    if (event.userId !== query.userId || Date.parse(event.timestamp) > asOf ||
        Date.parse(event.recordedAt) > asOf || (!query.includeSynthetic && event.source === 'synthetic') ||
        seen.has(event.eventId)) return false;
    seen.add(event.eventId);
    return true;
  }).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) ||
    Date.parse(a.recordedAt) - Date.parse(b.recordedAt) || a.eventId.localeCompare(b.eventId));

  const started = new Map<string, number>();
  const created = new Set<string>();
  const completed = new Set<string>();
  const byGranularity = {
    micro: {started: 0, completed: 0},
    balanced: {started: 0, completed: 0},
    coarse: {started: 0, completed: 0},
  };
  let taskContext: BehavioralContext = {};
  for (const event of events) {
    if (event.type === 'task_created') created.add(event.taskId!);
    if (event.type === 'task_started' && !started.has(event.taskId!)) {
      started.set(event.taskId!, Date.parse(event.timestamp));
    }
    if (query.taskId && event.taskId === query.taskId) {
      // An outcome duration must never become an input feature of that same task.
      const {actualMinutes, ...prospectiveContext} = event.context;
      void actualMinutes;
      taskContext = {...taskContext, ...prospectiveContext};
    }
    if (event.context.granularity && event.type === 'step_started') byGranularity[event.context.granularity].started++;
    if (event.context.granularity && event.type === 'step_completed') byGranularity[event.context.granularity].completed++;
  }
  // Separate pass handles a start and completion sharing the same timestamp.
  for (const event of events) {
    const start = event.taskId ? started.get(event.taskId) : undefined;
    if (event.type === 'task_completed' && start !== undefined && Date.parse(event.timestamp) >= start) {
      completed.add(event.taskId!);
    }
  }
  const taskEvents = query.taskId ? events.filter(event => event.taskId === query.taskId) : [];
  const count = (type: BehavioralEvent['type']) => events.filter(event => event.type === type).length;
  const durationObservations = events.filter(event => event.type === 'task_completed' &&
    event.taskId !== query.taskId && event.context.actualMinutes !== undefined).map(event => event.context.actualMinutes!);

  return {
    featureVersion: FEATURE_VERSION, asOf: new Date(asOf).toISOString(), userId: query.userId,
    evidence: events.length === 0 ? 'no_history' as const : 'observed_history' as const,
    eventCount: events.length, synthetic: events.some(event => event.source === 'synthetic'),
    history: {
      createdTasks: created.size, startedTasks: started.size,
      completedAfterObservedStart: completed.size,
      startedWithoutObservedCompletion: started.size - completed.size,
      explicitAbandonments: count('task_abandoned'),
    },
    taskContext,
    interruptionCount: taskEvents.filter(event => event.type === 'step_blocked' || event.type === 'task_abandoned').length,
    interventions: {shown: count('intervention_shown'), accepted: count('intervention_accepted'), dismissed: count('intervention_dismissed')},
    byGranularity, durationObservations,
    // Mature observation windows and outcome labels belong to M2, not event collection.
  };
}
