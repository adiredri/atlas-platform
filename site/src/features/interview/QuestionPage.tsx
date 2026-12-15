import { useMemo, useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { AppLink, Button, EmptyState, SkeletonBlock } from '@/ui';
import { track } from '@/platform/progress/store';
import { AreaPage, INTERVIEW_NAV, Panel } from '@/features/progress/Frame';
import { useInterviewMeta, useQuestions } from '@/features/progress/hooks';
import { QuestionView } from './QuestionView';

/** One question to practise. Finishing records a spaced-repetition review: the question comes back after a day if it went badly. */
export default function QuestionPage({ params }: { params: { id?: string } }) {
  const bank = useQuestions();
  const meta = useInterviewMeta();
  const [saved, setSaved] = useState<number | null>(null);
  const siblings = useMemo(() => (bank.status === 'ready' ? bank.data.filter((x) => x.round === bank.data.find((y) => y.id === params.id)?.round) : []), [bank, params.id]);
  const q = bank.status === 'ready' ? bank.data.find((x) => x.id === params.id) : undefined;
  const i = q ? siblings.findIndex((x) => x.id === q.id) : -1;
  const next = i >= 0 ? siblings[i + 1] : undefined;

  let body;
  if (bank.status === 'loading') body = <SkeletonBlock lines={6} />;
  else if (bank.status === 'error' || !q)
    body = (
      <EmptyState
        icon={<CircleHelp />}
        title="לא מצאנו את השאלה"
        hint="ייתכן שהיא הוסרה מהבנק."
        action={
          <AppLink to="/interview/bank" className="no-underline">
            <Button tabIndex={-1} variant="secondary">
              לבנק השאלות
            </Button>
          </AppLink>
        }
      />
    );
  else
    body = (
      <>
        <QuestionView
          key={q.id}
          q={q}
          round={meta.status === 'ready' ? meta.data.rounds.find((r) => r.id === q.round) : undefined}
          doneLabel="שמור את התוצאה"
          onDone={({ percent }) => {
            track('srs_review', q.id, { correct: percent >= 60, ...(q.skills[0] ? { skill: q.skills[0] } : {}), ...(q.terms?.[0] ? { term: q.terms[0] } : {}) });
            setSaved(percent);
          }}
        />
        {saved !== null && (
          <Panel role="status">
            <b>{saved >= 60 ? 'שמרנו: תשובה טובה.' : 'שמרנו: כדאי לחזור על זה.'}</b>
            <p className="text-sm text-t2">{saved >= 60 ? 'השאלה תחזור לחזרה מרווחת בעוד כמה ימים.' : 'השאלה תחזור מחר, והנושא ייכנס לנקודות החולשה אם יש לו מושג מקושר.'}</p>
            <div className="flex flex-wrap gap-2">
              {next && (
                <AppLink to={`/interview/q/${next.id}`} className="no-underline">
                  <Button tabIndex={-1}>לשאלה הבאה בסבב</Button>
                </AppLink>
              )}
              <AppLink to="/interview/bank" className="no-underline">
                <Button tabIndex={-1} variant="secondary">
                  לבנק השאלות
                </Button>
              </AppLink>
            </div>
          </Panel>
        )}
      </>
    );
  return (
    <AreaPage title="תרגול שאלה" nav={INTERVIEW_NAV} navLabel="דפי חדר הראיונות">
      {body}
    </AreaPage>
  );
}
