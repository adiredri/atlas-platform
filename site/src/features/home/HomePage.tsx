import { ArrowLeft } from 'lucide-react';
import { AppLink, Button, Chip, IsoNode, LessonCard, ProgressRing, StatTile, cn } from '@/ui';
import { AREAS } from '@/app/areas';
import { Reveal } from './Reveal';

/* Placeholder content, clearly marked as sample. WS-K replaces it with real progress. */
const SAMPLE_STATS = [
  { value: 5, label: 'ימים ברצף', hint: 'המטרה: 7' },
  { value: '12/84', label: 'שיעורים שהושלמו' },
  { value: 31, label: 'בעיות שנפתרו' },
  { value: '38%', label: 'מוכנות לתפקיד מהנדס נתונים' },
];

const SAMPLE_COUNTS: Record<string, string> = {
  path: '84 שיעורים',
  sql: '40 שיעורים',
  python: '50 שיעורים',
  arena: '300 בעיות',
  hub: '24 טבלאות',
  library: '600 מונחים',
  interview: '120 שאלות',
  progress: '3 מדדים',
  tutor: 'ניסוי',
};

/** Which areas get a large tile in the bento grid (two columns wide on desktop). */
const WIDE = new Set(['path', 'arena']);

export default function HomePage() {
  const areas = AREAS.filter((a) => a.id !== 'home');
  return (
    <div className="grid gap-8 lg:gap-10">
      <section aria-labelledby="home-title" className="grid gap-4 pt-2 lg:pt-6">
        <Chip tone="warn" dot className="w-fit max-w-full whitespace-normal">
          נתוני דוגמה: ההתקדמות האמיתית תתחבר בהמשך
        </Chip>
        <h1 id="home-title" className="text-display font-display tracking-display [text-wrap:balance]">
          ממשיכים מ<em className="bg-grad bg-clip-text pe-1 text-transparent not-italic">איפה שעצרת</em>
        </h1>
        <p className="max-w-prose text-md text-t2">
          <IsoNode>אטלס הדאטה מלמד את כל עולם הנתונים על גבי פרויקט אמיתי: עמלות סוכני ביטוח, מהקליטה ועד הדשבורד.</IsoNode>
        </p>
      </section>

      <Reveal>
        <section aria-label="המשך מאיפה שעצרת" className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="grid items-center gap-4 rounded-xl border border-bd bg-s1 p-4 sm:grid-cols-[auto_minmax(0,1fr)] lg:p-5">
            <ProgressRing value={62} label="התקדמות במודול 5: 62%" />
            <div className="grid gap-2">
              <span className="text-sm text-t2">מודול 5 · אחסון</span>
              <h2 className="text-lg font-semibold">
                <IsoNode>SCD2: לזכור מי היה הסוכן אז, ולא רק מי הוא היום</IsoNode>
              </h2>
              <div>
                <AppLink to="/lesson/m05-l3" className="no-underline">
                  <Button tabIndex={-1} icon={<ArrowLeft className="size-4" aria-hidden="true" />}>
                    המשך שיעור
                  </Button>
                </AppLink>
              </div>
            </div>
          </div>
          <LessonCard
            title="Merge ו-upsert: איך כותבים רק מה שהשתנה"
            summary="השיעור הבא במסלול שלך."
            domain="processing"
            level={3}
            minutes={18}
            status="new"
            to="/lesson/m06-l1"
          />
        </section>
      </Reveal>

      <Reveal>
        <section aria-label="סיכום" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {SAMPLE_STATS.map((s) => (
            <StatTile key={s.label} {...s} />
          ))}
        </section>
      </Reveal>

      <section aria-labelledby="areas-title" className="grid gap-3">
        <h2 id="areas-title" className="text-xl font-semibold">
          כל האזורים
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          {areas.map((a) => (
            <Reveal key={a.id} className={cn(WIDE.has(a.id) && 'lg:col-span-2')}>
              <AppLink
                to={a.path}
                className={cn(
                  'motion-state flex h-full flex-col gap-3 rounded-xl border border-bd bg-s1 p-4 text-t1 no-underline transition-[transform,box-shadow] hover:-translate-y-(--lift) hover:shadow-1 lg:p-5',
                  WIDE.has(a.id) && 'lg:min-h-48',
                )}
              >
                <span aria-hidden="true" className="grid size-11 place-items-center rounded-md bg-pri-s text-pri-ink [&_svg]:size-5.5">
                  {a.icon}
                </span>
                <span className="grid gap-1">
                  <span className="text-lg font-semibold">{a.label}</span>
                  <span className="text-sm text-t2">
                    <IsoNode>{a.blurb}</IsoNode>
                  </span>
                </span>
                <span className="mt-auto text-sm font-semibold text-pri-ink">{SAMPLE_COUNTS[a.id] ?? ''}</span>
              </AppLink>
            </Reveal>
          ))}
        </div>
      </section>
    </div>
  );
}
