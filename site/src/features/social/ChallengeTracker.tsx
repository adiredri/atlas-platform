import { useEffect, useRef } from 'react';
import { useAuth } from '@/platform/auth/store';
import { finishEntry, loadChallenges, measureServerOffset, reportAttempts, saveSolution } from './api';
import { SUBMIT_EVENT, type SubmitDetail } from './challenge';
import { raceClock } from './lib/race';

/**
 * Mounted once on every page (a manifest overlay, renders nothing). When the arena reports an answer check, it looks for an open
 * challenge of mine on that problem and records the attempt; the first pass saves the solution and closes my side. Everything
 * after that (who won, the solutions side by side) is computed from the table by the challenge page.
 * Anonymous visitors and problems without a challenge cost nothing: no request is made until a check happens, and only for signed-in people.
 */
export default function ChallengeTracker() {
  const auth = useAuth();
  const me = auth.status === 'authed' ? auth.userId : null;
  const offset = useRef<number | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!me) return;
    const onSubmit = (ev: Event) => {
      const d = (ev as CustomEvent<SubmitDetail>).detail;
      if (!d || busy.current) return;
      busy.current = true;
      void (async () => {
        try {
          const { challenges, entries } = await loadChallenges();
          for (const ch of challenges) {
            if (ch.problem_id !== d.id || ch.status !== 'open') continue;
            const mine = entries.find((e) => e.challenge_id === ch.id && e.user_id === me);
            if (!mine || mine.status !== 'accepted') continue;
            const all = entries.filter((e) => e.challenge_id === ch.id);
            let solveMs: number | null = d.ms;
            if (ch.kind === 'race') {
              offset.current ??= await measureServerOffset();
              const clock = raceClock(ch, all, Date.now() + offset.current);
              if (clock.phase !== 'running') continue; // before the start or after the end, a check does not count
              solveMs = Math.max(0, Date.now() + offset.current - (clock.startMs ?? 0));
            }
            const attempts = mine.attempts + 1;
            if (d.passed) {
              await saveSolution(ch.id, d.code, d.lang).catch(() => undefined);
              await finishEntry(ch.id, me, { passed: true, attempts, solveMs });
            } else {
              await reportAttempts(ch.id, me, attempts);
            }
          }
        } catch {
          /* the challenge page shows the real state; a failed write is retried by the next check */
        } finally {
          busy.current = false;
        }
      })();
    };
    window.addEventListener(SUBMIT_EVENT, onSubmit);
    return () => window.removeEventListener(SUBMIT_EVENT, onSubmit);
  }, [me]);

  return null;
}
