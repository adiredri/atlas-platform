import { track } from '@/platform/progress/store';

/**
 * Progress events from the arena, in the contract of backend/SCHEMA.md (`problem_attempt`, `hint_opened`).
 * `track` only appends to the offline queue of the account workstream; it syncs to the server when it can and is
 * safe to call for anonymous visitors. The arena also keeps its own local record (progress.ts) for its filters
 * and counters, so a learner never loses state.
 */

export interface ProgressEvent {
  kind: 'problem_attempt' | 'hint_opened';
  ref_id: string;
  payload: Record<string, unknown>;
}

export function emitProgress(event: ProgressEvent): void {
  track(event.kind, event.ref_id, event.payload);
}
