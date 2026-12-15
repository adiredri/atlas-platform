import { useState } from 'react';
import { Check, ExternalLink, X } from 'lucide-react';
import { Button, IsoNode, cn, highlight, type CodeLang } from '@/ui';
import { TOKEN_CLASS } from '@/ui/highlight';
import { progress, useProgress } from './progress';
import type { Lesson } from './types';

/** True when the picked lines are exactly the culprit lines. */
export function isSolved(picked: number[], culprit: number[]): boolean {
  const a = [...new Set(picked)].sort((x, y) => x - y);
  const b = [...new Set(culprit)].sort((x, y) => x - y);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Splits code into lines, dropping the empty last line a YAML block scalar leaves behind. */
export function codeLines(code: string): string[] {
  const lines = code.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function repoLink(lesson: Lesson, realFix: string): string | null {
  const [path, symbol] = realFix.split('#');
  const hit = lesson.code_refs.find((r) => r.path === path && (!symbol || r.symbol === symbol));
  return hit?.url ?? (path ? `https://github.com/adiredri/insurance-agent-commissions/blob/main/${path}` : null);
}

/** "Find the bug": a broken version of the code. Tap the lines you think are wrong, then check. */
export function BugHunt({ lesson }: { lesson: Lesson }) {
  const hunt = lesson.bug_hunt;
  const p = useProgress();
  const saved = p.lessons[lesson.id]?.bug;
  const [picked, setPicked] = useState<number[]>(saved?.picked ?? []);
  const [checked, setChecked] = useState<boolean>(Boolean(saved));
  const [giveUp, setGiveUp] = useState(false);
  const lines = codeLines(hunt.code);
  const lang: CodeLang = hunt.language === 'sql' ? 'sql' : hunt.language === 'python' ? 'python' : 'text';
  const solved = checked && isSolved(picked, hunt.culprit_lines);
  const done = solved || giveUp;
  const link = hunt.real_fix ? repoLink(lesson, hunt.real_fix) : null;

  const toggle = (n: number) => {
    if (done) return;
    setChecked(false);
    setPicked((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]));
  };

  return (
    <div className="grid gap-3">
      <div dir="ltr" role="group" tabIndex={0} aria-label="הקוד השבור. בחרו שורות" className="overflow-x-auto rounded-lg border border-bd bg-code-bg font-mono text-sm leading-[1.6] text-code-t">
        {lines.map((line, i) => {
          const n = i + 1;
          const on = picked.includes(n);
          const culprit = done && hunt.culprit_lines.includes(n);
          return (
            <button
              key={n}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(n)}
              className={cn(
                'flex min-h-touch w-full min-w-max items-start gap-3 border-0 bg-transparent px-3 py-0.5 text-start font-mono text-code-t lg:min-h-0',
                on && 'bg-pri-s',
                culprit && 'bg-bad-s',
                !done && 'hover:bg-code-line',
              )}
            >
              <span aria-hidden="true" className="w-6 shrink-0 select-none text-end text-code-mut">
                {n}
              </span>
              <span className="sr-only">שורה {n}: </span>
              <span className="whitespace-pre">
                {highlight(line || ' ', lang).map((t, k) => (
                  <span key={k} className={TOKEN_CLASS[t.kind]}>
                    {t.text}
                  </span>
                ))}
              </span>
              {on && (
                <span aria-hidden="true" className="ms-auto ps-3 text-pri">
                  ◀
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!done && (
          <Button
            disabled={picked.length === 0}
            onClick={() => {
              setChecked(true);
              progress.bug(lesson.id, picked, isSolved(picked, hunt.culprit_lines));
            }}
          >
            בדוק
          </Button>
        )}
        {checked && !solved && !giveUp && (
          <span role="status" className="inline-flex items-center gap-1.5 text-bad-ink">
            <X className="size-4" aria-hidden="true" /> לא בדיוק. בדקו שוב איזו שורה משנה את התוצאה.
          </span>
        )}
        {checked && !solved && !giveUp && (
          <Button variant="quiet" onClick={() => setGiveUp(true)}>
            הראה לי
          </Button>
        )}
        {solved && (
          <span role="status" className="inline-flex items-center gap-1.5 font-semibold text-ok-ink">
            <Check className="size-4" aria-hidden="true" /> מצאתם!
          </span>
        )}
      </div>

      {done && (
        <div className="grid gap-2 rounded-lg border border-bd bg-s1 p-3.5">
          <b>למה זה באג</b>
          <p>
            <IsoNode>{hunt.explanation}</IsoNode>
          </p>
          {link && (
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 font-semibold text-pri-ink">
              <ExternalLink className="size-4" aria-hidden="true" />
              <span dir="ltr">{hunt.real_fix}</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
