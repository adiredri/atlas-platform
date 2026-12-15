/** Wire format between the tutor client (browser) and `site/api/tutor.ts` (Vercel function). */

export type TutorMode = 'explain' | 'hint' | 'simpler' | 'interviewer';

export interface TutorContext {
  kind: 'lesson' | 'problem' | 'interview' | 'free';
  /** Lesson id (`m05-l3`), problem id (`sql-042`), and so on. For logging, never trusted. */
  id?: string;
  title?: string;
  /** The lesson section, the problem statement, or the interview question with its rubric. */
  text?: string;
  /** The learner's current code. */
  code?: string;
  lang?: 'sql' | 'python' | 'design';
  /** What running that code printed or returned, or the error. */
  result?: string;
}

export interface TutorTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface TutorRequest {
  mode: TutorMode;
  question: string;
  context: TutorContext;
  history?: TutorTurn[];
  /** Only the learner pressing "show me the answer" may set this. Default false. */
  allowSolution?: boolean;
  /** 1 = a nudge, 2 = the approach, 3 = an outline. Used with mode `hint`. */
  hintLevel?: 1 | 2 | 3;
}

/** Server-sent events, one JSON object per `data:` line. */
export type TutorEvent =
  | { t: 'delta'; text: string }
  | { t: 'done' }
  | { t: 'error'; code: TutorErrorCode };

export type TutorErrorCode =
  | 'unavailable'
  | 'unauthorized'
  | 'rate_limited'
  | 'bad_request'
  | 'upstream'
  | 'network'
  | 'cancelled';

export const LIMITS = {
  question: 2_000,
  contextText: 6_000,
  code: 4_000,
  result: 1_500,
  title: 200,
  historyTurns: 8,
  historyTurn: 4_000,
} as const;
