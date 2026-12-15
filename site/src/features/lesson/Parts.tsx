import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, Lightbulb, Sparkles, Terminal } from 'lucide-react';
import { AppLink, Button, Chip, IsoNode, Ltr, cn } from '@/ui';
import { askTutor, tutorEnabled, TutorError } from '@/platform/tutor';
import { ROLE_LABEL_HE, WEIGHT_HE } from './curriculum';
import { content } from './content';
import { Prose, splitSimpler } from './Prose';
import type { Lesson, RoleKey, RoleWeights, Term } from './types';

/* ───────── the tutor seam: the accounts workstream sets the token provider once ───────── */

let tokenProvider: () => Promise<string | null> = async () => null;
export function setTutorTokenProvider(fn: () => Promise<string | null>) {
  tokenProvider = fn;
}

export function useTutorOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    tutorEnabled().then((v) => live && setOn(v), () => undefined);
    return () => {
      live = false;
    };
  }, []);
  return on;
}

/* ───────── "explain it simpler" ───────── */

/**
 * Section 2 has a "simpler" layer: a plain-language paragraph with an everyday picture. Normally it is behind a
 * button; in beginner mode it is open. When the tutor is on, a second button asks it for another way to say it.
 */
export function ConceptSection({ lessonId, title, html, beginner }: { lessonId: string; title: string; html: string; beginner: boolean }) {
  const { before, simpler, after } = splitSimpler(html);
  const [open, setOpen] = useState(false);
  const shown = open || beginner;
  const tutorOn = useTutorOn();
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const ask = async () => {
    setBusy(true);
    setErr('');
    setAnswer('');
    try {
      await askTutor(
        { mode: 'simpler', question: 'תסביר לי את זה אחרת, בפשטות, עם דימוי מהחיים.', context: { kind: 'lesson', id: lessonId, title, text: html.replace(/<[^>]+>/g, ' ').slice(0, 5000) } },
        { getToken: () => tokenProvider() },
        { onText: setAnswer },
      );
    } catch (e) {
      setErr(e instanceof TutorError ? e.message_he : 'המורה לא זמין כרגע.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <Prose html={before} />
      {simpler && (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" aria-expanded={shown} icon={<Lightbulb className="size-4" aria-hidden="true" />} onClick={() => setOpen((v) => !v)} disabled={beginner}>
              {shown ? 'ההסבר הפשוט' : 'תסביר יותר פשוט'}
            </Button>
            {tutorOn && (
              <Button variant="quiet" size="sm" loading={busy} icon={<Sparkles className="size-4" aria-hidden="true" />} onClick={ask}>
                שאל את המורה להסביר אחרת
              </Button>
            )}
          </div>
          {shown && <Prose html={simpler} className="rounded-lg border border-bd bg-s2 p-3.5" />}
          {answer && (
            <div role="status" className="whitespace-pre-wrap rounded-lg border border-bd bg-pri-s p-3.5 text-base">
              <b className="block">המורה</b>
              <IsoNode>{answer}</IsoNode>
            </div>
          )}
          {err && <p role="alert" className="text-bad-ink">{err}</p>}
        </div>
      )}
      {after && <Prose html={after} />}
    </div>
  );
}

/* ───────── before you start ───────── */

export function useTerms(ids: string[]): Record<string, Term | null> {
  const [terms, setTerms] = useState<Record<string, Term | null>>({});
  const key = ids.join(',');
  useEffect(() => {
    let live = true;
    Promise.all(ids.map((id) => content.term(id).catch(() => null))).then((list) => {
      if (live) setTerms(Object.fromEntries(ids.map((id, i) => [id, list[i] ?? null])));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return terms;
}

/** The "לפני שמתחילים" box: the terms the lesson assumes. Beginner mode writes each one out with its meaning. */
export function BeforeYouStart({ ids, beginner }: { ids: string[]; beginner: boolean }) {
  const terms = useTerms(ids);
  if (ids.length === 0) return null;
  return (
    <section aria-label="לפני שמתחילים" className="rounded-lg border border-bd bg-s2 p-3.5">
      <b className="mb-2 block">לפני שמתחילים: מה השיעור מניח שאתם מכירים</b>
      {beginner ? (
        <ul className="grid gap-2">
          {ids.map((id) => {
            const t = terms[id];
            return (
              <li key={id} className="text-base">
                {t ? (
                  <>
                    <AppLink to={`/term/${id}`} className="font-semibold text-pri-ink">
                      <IsoNode>{t.he}</IsoNode> <Ltr>{t.en}</Ltr>
                    </AppLink>
                    : <IsoNode>{t.short}</IsoNode>
                  </>
                ) : (
                  <Ltr>{id}</Ltr>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-wrap gap-2">
          {ids.map((id) => (
            <AppLink key={id} to={`/term/${id}`} className="no-underline" title={terms[id]?.short}>
              <Chip>{terms[id] ? <Ltr>{terms[id]!.en}</Ltr> : <Ltr>{id}</Ltr>}</Chip>
            </AppLink>
          ))}
        </div>
      )}
    </section>
  );
}

/* ───────── repo exercise and role lens ───────── */

export function CopyCommand({ cmd }: { cmd: string }) {
  const [done, setDone] = useState(false);
  return (
    <div dir="ltr" className="flex items-center gap-2 rounded-lg bg-code-bg p-2.5 ps-3.5 font-mono text-sm text-code-t">
      <Terminal className="size-4 shrink-0 text-code-mut" aria-hidden="true" />
      <code tabIndex={0} className="min-w-0 flex-1 overflow-x-auto whitespace-pre">{cmd}</code>
      <button
        type="button"
        aria-label="העתק פקודה"
        className="grid size-touch shrink-0 place-items-center rounded-md border-0 bg-transparent text-code-mut hover:text-code-t lg:size-ctl-sm"
        onClick={() => {
          void navigator.clipboard?.writeText(cmd);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }}
      >
        {done ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

export function ExerciseCard({ lesson }: { lesson: Lesson }) {
  const e = lesson.exercise;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border border-bd bg-s1 p-3.5">
      <b>התרגיל</b>
      {e.kind === 'repo' ? (
        <CopyCommand cmd={e.run} />
      ) : (
        <AppLink to={`/problem/${e.run}`} className="font-semibold text-pri-ink">
          פתח את הבעיה <Ltr>{e.run}</Ltr> בזירה
        </AppLink>
      )}
      <p className="text-sm text-t2">
        <b>מתי זה הצליח: </b>
        <IsoNode>{e.check}</IsoNode>
      </p>
    </div>
  );
}

const ROLE_ORDER: RoleKey[] = ['analyst', 'analytics_engineer', 'engineer', 'platform', 'architect', 'head'];

/** How much this lesson matters to each role (0-3 from the lesson front matter). */
export function RoleLens({ roles }: { roles: RoleWeights }) {
  return (
    <section aria-label="עדשת תפקידים" className="grid gap-2 rounded-lg border border-bd bg-s1 p-3.5">
      <b>כמה השיעור חשוב לכל תפקיד</b>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {ROLE_ORDER.map((r) => {
          const w = roles[r] ?? 0;
          return (
            <li key={r} className="flex items-center gap-2 text-sm">
              <span className="w-32 shrink-0">{ROLE_LABEL_HE[r]}</span>
              <span aria-hidden="true" className="flex flex-1 gap-1">
                {[1, 2, 3].map((n) => (
                  <i key={n} className={cn('h-bar flex-1 rounded-full', n <= w ? 'bg-pri' : 'bg-s2')} />
                ))}
              </span>
              <span className="w-16 shrink-0 text-end text-t2">{WEIGHT_HE[Math.max(0, Math.min(3, w))]}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function CodeRefs({ refs }: { refs: Lesson['code_refs'] }) {
  if (!refs.length) return null;
  return (
    <section aria-label="הקוד בשיעור" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
      <b className="text-sm text-t2">הקבצים והסמלים בשיעור (קישור לשורה ב-GitHub)</b>
      <ul className="flex flex-wrap gap-1.5">
        {refs.map((r) => (
          <li key={r.path + r.symbol} className="max-w-full">
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="block max-w-full no-underline" title={`${r.path}:${r.line}`}>
              <Chip className="max-w-full" icon={<Terminal className="size-3.5 shrink-0" aria-hidden="true" />}>
                <Ltr mono className="block max-w-full truncate">
                  {r.symbol === '@file' ? r.path.split('/').pop() : r.symbol}
                </Ltr>
              </Chip>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SectionShell({ id, n, title, children }: { id: string; n: number; title: string; children: ReactNode }) {
  return (
    <section id={`sec-${id}`} data-section={n} aria-labelledby={`h-${id}`} className="scroll-mt-24 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5">
      <h2 id={`h-${id}`} className="flex items-baseline gap-2.5 text-xl font-semibold">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-s2 text-sm text-t2">
          {n}
        </span>
        <IsoNode>{title}</IsoNode>
      </h2>
      {children}
    </section>
  );
}
