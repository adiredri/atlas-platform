/** What the arena tells the rest of the site after every "check my answer" press (see ProblemPage). */
export interface SubmitDetail {
  id: string;
  passed: boolean;
  code: string;
  lang: 'sql' | 'python';
  /** milliseconds since the learner opened the problem */
  ms: number;
}
export const SUBMIT_EVENT = 'atlas:submit';

export function emitSubmit(detail: SubmitDetail): void {
  try {
    window.dispatchEvent(new CustomEvent<SubmitDetail>(SUBMIT_EVENT, { detail }));
  } catch {
    /* no window (tests) */
  }
}

/** Link to a problem inside a challenge: the arena page does not need to know about it, the tracker reads the problem id. */
export const problemLink = (problemId: string, challengeId?: string): string => `/arena/${problemId}${challengeId ? `?challenge=${challengeId}` : ''}`;
