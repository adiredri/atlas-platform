import { useState } from 'react';
import { Check, Eye, X } from 'lucide-react';
import { AppLink, Button, IsoNode } from '@/ui';
import type { ReviewCard } from './lib/review';
import { Panel } from './Frame';

/**
 * One spaced-repetition card: the prompt, then "show the answer", then an honest "I knew it" or "I did not".
 * The self-grade is the only input; the review page turns it into the srs_review event.
 */
export function Flashcard({ card, position, total, onGrade }: { card: ReviewCard; position: number; total: number; onGrade: (correct: boolean, ticked: number) => void }) {
  const [shown, setShown] = useState(false);
  const [ticked, setTicked] = useState<number[]>([]);
  return (
    <Panel>
      <p className="text-sm text-t2" aria-live="polite">
        כרטיס {position} מתוך {total}
      </p>
      <h2 className="text-lg font-semibold leading-snug">
        <IsoNode>{card.front}</IsoNode>
      </h2>
      {card.sub && (
        <p className="text-sm text-t2">
          <IsoNode>{card.sub}</IsoNode>
        </p>
      )}
      {!shown ? (
        <Button variant="secondary" onClick={() => setShown(true)} icon={<Eye className="size-4" aria-hidden="true" />}>
          הצג תשובה
        </Button>
      ) : (
        <div className="grid gap-3">
          <div className="grid gap-2 rounded-md bg-s2 p-3 text-base">
            <p className="whitespace-pre-line">
              <IsoNode>{card.back}</IsoNode>
            </p>
            {card.rubric && (
              <fieldset className="grid gap-1.5 border-0 p-0">
                <legend className="mb-1 text-sm font-semibold">סמנו מה כיסיתם בתשובה</legend>
                {card.rubric.map((r, i) => (
                  <label key={i} className="flex min-h-touch items-start gap-2 text-sm lg:min-h-0">
                    <input
                      type="checkbox"
                      className="mt-1 size-4"
                      checked={ticked.includes(i)}
                      onChange={() => setTicked((t) => (t.includes(i) ? t.filter((x) => x !== i) : [...t, i]))}
                    />
                    <span>
                      <IsoNode>{r}</IsoNode>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            {card.link && (
              <AppLink to={card.link.to} className="text-sm font-semibold text-pri-ink">
                {card.link.label}
              </AppLink>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="danger" onClick={() => onGrade(false, ticked.length)} icon={<X className="size-4" aria-hidden="true" />}>
              לא ידעתי
            </Button>
            <Button variant="primary" onClick={() => onGrade(true, ticked.length)} icon={<Check className="size-4" aria-hidden="true" />}>
              ידעתי
            </Button>
          </div>
        </div>
      )}
    </Panel>
  );
}
