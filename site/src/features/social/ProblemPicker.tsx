import { useId, useMemo, useState } from 'react';
import { rank } from '@/ui';
import { cn } from '@/ui';
import { DIFFICULTY_LABEL } from '@/features/arena/problem';
import type { ProblemInfo } from './names';

/** Type a few letters of a problem's title, number or topic and pick one. At most 8 are shown, so the list stays short on a phone. */
export function ProblemPicker({ problems, value, onChange }: { problems: ProblemInfo[]; value: string; onChange: (id: string) => void }) {
  const id = useId();
  const [q, setQ] = useState('');
  const chosen = problems.find((p) => p.id === value);
  const hits = useMemo(() => {
    const text = q.trim();
    if (!text) return problems.slice(0, 8);
    return rank(problems, text, (p) => [p.title, p.id, String(p.number), ...p.topics]).slice(0, 8);
  }, [problems, q]);
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-semibold text-t1">
        השאלה מהזירה
      </label>
      <input
        id={id}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="חיפוש לפי שם, מספר או נושא"
        autoComplete="off"
        className="h-touch w-full rounded-md border border-bd bg-s2 px-3 text-base text-t1 placeholder:text-t3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pri lg:h-ctl"
      />
      <ul aria-label="שאלות" className="m-0 grid list-none gap-1 p-0">
        {hits.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={p.id === value}
              onClick={() => onChange(p.id)}
              className={cn(
                'flex min-h-touch w-full items-center justify-between gap-2 rounded-md border px-3 text-start text-sm lg:min-h-ctl',
                p.id === value ? 'border-pri bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t1 hover:bg-s2',
              )}
            >
              <span className="min-w-0 truncate">
                {p.number}. {p.title}
              </span>
              <span className="shrink-0 text-xs text-t2">
                {p.lang === 'python' ? 'Python' : 'SQL'} · {DIFFICULTY_LABEL[p.difficulty]}
              </span>
            </button>
          </li>
        ))}
        {hits.length === 0 && <li className="text-sm text-t2">לא נמצאה שאלה כזו.</li>}
      </ul>
      {chosen && (
        <p className="m-0 text-sm text-t2">
          נבחרה: <b>{chosen.title}</b>
        </p>
      )}
    </div>
  );
}
