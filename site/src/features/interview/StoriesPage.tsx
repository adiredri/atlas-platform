import { BookOpen } from 'lucide-react';
import { AppLink, EmptyState, IsoNode, SkeletonBlock } from '@/ui';
import { AreaPage, INTERVIEW_NAV, Panel, Section } from '@/features/progress/Frame';
import { useInterviewMeta } from '@/features/progress/hooks';

const PARTS = [
  ['situation', 'מצב'],
  ['task', 'משימה'],
  ['action', 'פעולה'],
  ['result', 'תוצאה'],
] as const;

/** The project as an interview story: the two-minute pitch, four STAR stories, and the limits worth admitting. */
export default function StoriesPage() {
  const meta = useInterviewMeta();
  let body;
  if (meta.status === 'loading') body = <SkeletonBlock lines={8} />;
  else if (meta.status === 'error' || !meta.data.stories) body = <EmptyState icon={<BookOpen />} title="לא הצלחנו לטעון את הסיפורים" hint="בדקו את החיבור ונסו שוב." />;
  else {
    const s = meta.data.stories;
    body = (
      <>
        <Section id="pitch" title="הפיץ׳ של שתי דקות" hint="באנגלית, כי רוב הראיונות לתפקידי דאטה מתנהלים כך. הערות בעברית מתחת.">
          <Panel>
            <p dir="ltr" className="whitespace-pre-line text-start text-base">
              {s.pitch.en}
            </p>
            <p className="whitespace-pre-line text-sm text-t2">
              <IsoNode>{s.pitch.he_notes}</IsoNode>
            </p>
            <div className="grid gap-1">
              <b className="text-sm">מה חשוב שיהיה בפיץ׳</b>
              <ul className="m-0 grid gap-1 ps-5 text-sm">
                {s.pitch.rubric.map((r, i) => (
                  <li key={i}>
                    <IsoNode>{r}</IsoNode>
                  </li>
                ))}
              </ul>
            </div>
          </Panel>
        </Section>
        <Section id="star" title="ארבעה סיפורי STAR" hint="כל סיפור מבוסס על בעיה אמיתית שקרתה בפרויקט.">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
            {s.stories.map((st) => (
              <Panel key={st.id}>
                <h3 className="text-md font-semibold">
                  <IsoNode>{st.title_he}</IsoNode>
                </h3>
                <dl className="m-0 grid gap-2">
                  {PARTS.map(([k, label]) => (
                    <div key={k} className="grid gap-0.5">
                      <dt className="text-xs font-semibold text-t2">{label}</dt>
                      <dd className="m-0 text-sm">
                        <IsoNode>{st[k]}</IsoNode>
                      </dd>
                    </div>
                  ))}
                </dl>
                {st.adr && st.adr.length > 0 && (
                  <p className="text-xs text-t2">
                    החלטות קשורות:{' '}
                    <AppLink to="/hub/adrs" className="font-semibold text-pri-ink">
                      ADR {st.adr.join(', ')}
                    </AppLink>
                  </p>
                )}
              </Panel>
            ))}
          </div>
        </Section>
        <Section id="limits" title="מה אפשר להודות שחסר" hint="מראיין בכיר מעריך כנות. אלה המגבלות האמיתיות של הפרויקט, ומה הייתם עושים בהמשך.">
          <Panel>
            <ul className="m-0 grid gap-1.5 ps-5 text-sm">
              {s.limits.map((l, i) => (
                <li key={i}>
                  <IsoNode>{l}</IsoNode>
                </li>
              ))}
            </ul>
          </Panel>
        </Section>
      </>
    );
  }
  return (
    <AreaPage title="הפרויקט כסיפור" lead="איך לספר את הפרויקט בראיון: פיץ׳, סיפורי STAR והמגבלות." nav={INTERVIEW_NAV} navLabel="דפי חדר הראיונות">
      {body}
    </AreaPage>
  );
}
