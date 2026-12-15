import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button, Chip, IsoNode, QuizOption, type QuizState } from '@/ui';
import { progress, useProgress } from './progress';
import type { QuizQuestion } from './types';

const LETTERS = ['א', 'ב', 'ג', 'ד', 'ה'];

/** How one option looks once the question was answered: the chosen one, and the right one if the choice was wrong. */
export function optionState(q: QuizQuestion, chosen: number | undefined, i: number): QuizState {
  if (chosen === undefined) return 'idle';
  const right = q.options[i]?.correct === true;
  if (i === chosen) return right ? 'correct' : 'wrong';
  return right ? 'correct' : 'idle';
}

export function score(questions: QuizQuestion[], answers: Record<string, number> | undefined) {
  let right = 0;
  let answered = 0;
  for (const q of questions) {
    const a = answers?.[q.id];
    if (a === undefined) continue;
    answered++;
    if (q.options[a]?.correct) right++;
  }
  return { right, answered, total: questions.length };
}

/** The quiz: every question has one right answer and an explanation for every option, the right one included. */
export function Quiz({ lessonId, questions }: { lessonId: string; questions: QuizQuestion[] }) {
  const p = useProgress();
  const answers = p.lessons[lessonId]?.quiz;
  const [showAll, setShowAll] = useState(false);
  const s = score(questions, answers);
  return (
    <div className="grid gap-5">
      {questions.map((q, qi) => {
        const chosen = answers?.[q.id];
        return (
          <fieldset key={q.id} className="grid gap-2 border-0 p-0">
            <legend className="mb-1 text-md font-semibold [overflow-wrap:anywhere]">
              <span className="text-t2">{qi + 1}. </span>
              <IsoNode>{q.q}</IsoNode>
            </legend>
            <div role="radiogroup" aria-label={`שאלה ${qi + 1}`} className="grid gap-2">
              {q.options.map((o, i) => {
                const state = optionState(q, chosen, i);
                const reveal = chosen !== undefined && (i === chosen || o.correct);
                return (
                  <QuizOption
                    key={i}
                    letter={LETTERS[i] ?? String(i + 1)}
                    state={state}
                    disabled={chosen !== undefined}
                    explanation={reveal ? o.explain : undefined}
                    onSelect={() => progress.answer(lessonId, q.id, i, o.correct)}
                  >
                    {o.text}
                  </QuizOption>
                );
              })}
              {chosen !== undefined && showAll &&
                q.options.map((o, i) =>
                  i === chosen || o.correct ? null : (
                    <p key={`x${i}`} className="ps-9 text-sm text-t2">
                      <b>{LETTERS[i]}:</b> <IsoNode>{o.explain}</IsoNode>
                    </p>
                  ),
                )}
            </div>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-bd bg-s2 p-3" role="status">
        <Chip tone={s.answered === s.total && s.right === s.total ? 'ok' : 'neutral'}>
          {s.answered === 0 ? 'עוד לא ענית' : `${s.right} נכון מתוך ${s.total}`}
        </Chip>
        {s.answered === s.total && (
          <Button variant="quiet" size="sm" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'הסתר את שאר ההסברים' : 'הסבר גם על האפשרויות האחרות'}
          </Button>
        )}
        {s.answered > 0 && (
          <Button variant="quiet" size="sm" icon={<RotateCcw className="size-4" aria-hidden="true" />} onClick={() => progress.patch(lessonId, { quiz: {} })}>
            נסה שוב
          </Button>
        )}
      </div>
    </div>
  );
}
