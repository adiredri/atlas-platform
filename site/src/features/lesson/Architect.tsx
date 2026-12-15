import { useState } from 'react';
import { Check } from 'lucide-react';
import { Button, IsoNode, cn } from '@/ui';
import { progress, useProgress } from './progress';
import type { Lesson } from './types';

export const MIN_ANSWER = 40;

/**
 * The senior or architect question. Write an answer first (it stays in this browser), then see the model
 * answer and tick the rubric yourself. Nothing is graded by a machine.
 */
export function ArchitectQuestion({ lesson }: { lesson: Lesson }) {
  const p = useProgress();
  const st = p.lessons[lesson.id];
  const [text, setText] = useState(st?.answer ?? '');
  const revealed = Boolean(st?.revealed);
  const ticked = st?.rubric ?? [];
  const enough = text.trim().length >= MIN_ANSWER;
  const rubric = lesson.interview.rubric;

  return (
    <div className="grid gap-3">
      <p className="rounded-lg border border-bd bg-s2 p-3.5 text-md font-semibold">
        <IsoNode>{lesson.interview.q}</IsoNode>
      </p>
      <label className="grid gap-1.5">
        <span className="text-sm text-t2">התשובה שלך (נשמרת רק בדפדפן הזה)</span>
        <textarea
          dir="auto"
          value={text}
          rows={6}
          readOnly={revealed}
          onChange={(e) => {
            setText(e.target.value);
            progress.patch(lesson.id, { answer: e.target.value });
          }}
          className="w-full resize-y rounded-lg border border-bd bg-s1 p-3 text-base text-t1 [unicode-bidi:plaintext]"
        />
      </label>
      {!revealed && (
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!enough} onClick={() => progress.reveal(lesson.id)}>
            הצג תשובה לדוגמה
          </Button>
          {!enough && <span className="text-sm text-t2">כתבו לפחות כמה משפטים ({MIN_ANSWER} תווים) לפני שמסתכלים.</span>}
        </div>
      )}
      {revealed && (
        <div className="grid gap-3">
          <div className="rounded-lg border border-ok bg-ok-s p-3.5">
            <b className="block">תשובה לדוגמה</b>
            <p>
              <IsoNode>{lesson.interview.model_answer}</IsoNode>
            </p>
          </div>
          <fieldset className="grid gap-1.5 border-0 p-0">
            <legend className="mb-1 font-semibold">מחוון לבדיקה עצמית: האם התשובה שלך כללה</legend>
            {rubric.map((r, i) => {
              const on = ticked.includes(i);
              return (
                <label key={i} className={cn('flex min-h-touch cursor-pointer items-start gap-2.5 rounded-lg border p-2.5', on ? 'border-ok bg-ok-s' : 'border-bd bg-s1')}>
                  <input
                    type="checkbox"
                    checked={on}
                    className="mt-1 size-4"
                    onChange={() => progress.patch(lesson.id, { rubric: on ? ticked.filter((x) => x !== i) : [...ticked, i] })}
                  />
                  <span>
                    <IsoNode>{r}</IsoNode>
                  </span>
                </label>
              );
            })}
            <p role="status" className="inline-flex items-center gap-1.5 text-sm text-t2">
              <Check className="size-4" aria-hidden="true" />
              {ticked.length} מתוך {rubric.length} נקודות
            </p>
          </fieldset>
        </div>
      )}
    </div>
  );
}
