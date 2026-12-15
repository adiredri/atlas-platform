import { useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import { AppLink, Button, EmptyState, SkeletonBlock } from '@/ui';
import { track } from '@/platform/progress/store';
import { useAuth } from '@/platform/auth/store';
import { AreaPage, PROGRESS_NAV, Panel } from './Frame';
import { Flashcard } from './Flashcard';
import { useIndex, useQuestions, useRoles, useTermsState } from './hooks';
import { useProgressData } from './lib/data';
import { resolveCard, termIdsOf, type ReviewCard } from './lib/review';
import { dueCards } from './lib/srs';
import { SignInNotice } from './parts';

const SESSION = 20;

export default function ReviewPage() {
  const auth = useAuth();
  const data = useProgressData();
  const roles = useRoles();
  const index = useIndex();
  const bank = useQuestions();
  const [session, setSession] = useState<{ ids: string[]; i: number; right: number } | null>(null);
  const now = useMemo(() => new Date(), []);
  const due = useMemo(() => dueCards(data.srs, now, SESSION).map((c) => c.card_id), [data.srs, now]);
  const { terms, ready: termsReady } = useTermsState(termIdsOf(session?.ids ?? due));

  const ctx = useMemo(
    () =>
      roles.status === 'ready' && index.status === 'ready' && bank.status === 'ready' && termsReady
        ? { lessons: new Map(index.data.lessons.map((l) => [l.id, l])), skills: roles.data.skills, bank: new Map(bank.data.map((q) => [q.id, q])), terms }
        : null,
    [roles, index, bank, terms, termsReady],
  );
  const cards = useMemo(() => (ctx && session ? session.ids.map((id) => resolveCard(id, ctx)).filter((c): c is ReviewCard => !!c) : []), [ctx, session]);

  let body;
  if (auth.status === 'anon') {
    body = (
      <>
        <SignInNotice />
        <EmptyState icon={<Layers />} title="החזרות המרווחות נשמרות בחשבון" hint="אחרי שתתחברו, כל שיעור שתסיימו יוסיף קלפים לחזרה." />
      </>
    );
  } else if (data.status === 'loading' || !ctx) {
    body = <SkeletonBlock lines={5} />;
  } else if (!session) {
    body = (
      <Panel>
        <b className="text-md">{due.length === 0 ? 'אין חזרות ממתינות עכשיו' : `${due.length} חזרות ממתינות`}</b>
        <p className="text-sm text-t2">
          {data.srs.length === 0 ? 'עוד אין קלפים. כשתסיימו שיעור, המושגים והשאלה שלו נכנסים לכאן.' : `בסך הכול ${data.srs.length} קלפים בחשבון. קלף חוזר אחרי יום, יומיים, 4, 8 ו-16 ימים.`}
        </p>
        {due.length > 0 ? (
          <Button onClick={() => setSession({ ids: due, i: 0, right: 0 })}>התחל חזרה</Button>
        ) : (
          <AppLink to="/path" className="no-underline">
            <Button tabIndex={-1} variant="secondary">
              למסלול
            </Button>
          </AppLink>
        )}
      </Panel>
    );
  } else if (session.i >= cards.length) {
    body = (
      <Panel>
        <h2 className="text-lg font-semibold">סיימתם את החזרה</h2>
        <p className="text-md">
          ידעתם {session.right} מתוך {cards.length}. הקלפים שלא ידעתם חוזרים מחר.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              data.refresh();
              setSession(null);
            }}
          >
            חזרה לסקירה
          </Button>
          <AppLink to="/progress/weak" className="no-underline">
            <Button tabIndex={-1} variant="secondary">
              נקודות חולשה
            </Button>
          </AppLink>
        </div>
      </Panel>
    );
  } else {
    // cards whose content is gone are left out of `cards`, so they are skipped and nothing is recorded for them
    const card = cards[session.i]!;
    body = (
      <Flashcard
        key={card.id}
        card={card}
        position={session.i + 1}
        total={cards.length}
        onGrade={(correct) => {
          track('srs_review', card.id, { correct, ...(card.skill ? { skill: card.skill } : {}), ...(card.term ? { term: card.term } : {}) });
          setSession((s) => (s ? { ...s, i: s.i + 1, right: s.right + (correct ? 1 : 0) } : s));
        }}
      />
    );
  }

  return (
    <AreaPage title="חזרות מרווחות" lead="שיטת ליטנר: חמש קופסאות, ומה שקשה חוזר בתדירות גבוהה יותר." nav={PROGRESS_NAV} navLabel="דפי ההתקדמות">
      {body}
    </AreaPage>
  );
}
