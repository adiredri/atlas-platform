import { useMemo } from 'react';
import { Mic } from 'lucide-react';
import { AppLink, Badge, Button, EmptyState, IsoNode, SkeletonBlock } from '@/ui';
import { AreaPage, INTERVIEW_NAV, Panel, Section } from '@/features/progress/Frame';
import { useInterviewMeta, useQuestions, useRoleChoice, useRoles } from '@/features/progress/hooks';
import { useProgressData } from '@/features/progress/lib/data';
import { roleReadiness } from '@/features/progress/lib/readiness';
import { MissingList, RolePicker } from '@/features/progress/parts';
import { useMockCount } from '@/features/progress/lib/mock';

export const DEPTH_HE = ['לא נשאל', 'כדאי להכיר', 'חשוב', 'ליבה'] as const;

export default function InterviewPage() {
  const roles = useRoles();
  const meta = useInterviewMeta();
  const bank = useQuestions();
  const data = useProgressData();
  const mocks = useMockCount();
  const [roleId, setRoleId] = useRoleChoice();
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    if (bank.status === 'ready') for (const q of bank.data) m.set(q.round, (m.get(q.round) ?? 0) + 1);
    return m;
  }, [bank]);

  let body;
  if (roles.status === 'error' || meta.status === 'error' || bank.status === 'error') {
    body = <EmptyState icon={<Mic />} title="לא הצלחנו לטעון את חדר הראיונות" hint="בדקו את החיבור ונסו שוב." action={<Button onClick={() => location.reload()}>נסה שוב</Button>} />;
  } else if (roles.status !== 'ready' || meta.status !== 'ready' || bank.status !== 'ready') {
    body = <SkeletonBlock lines={8} />;
  } else {
    const { roles: list, skills } = roles.data;
    const role = list.find((r) => r.id === roleId) ?? list[0]!;
    const readiness = roleReadiness(role, skills, data.levels);
    const rounds = meta.data.rounds.filter((r) => (r.depth[role.id] ?? 0) > 0).sort((a, b) => (b.depth[role.id] ?? 0) - (a.depth[role.id] ?? 0));
    const total = rounds.reduce((s, r) => s + (counts.get(r.id) ?? 0), 0);
    body = (
      <>
        <Section id="role" title="לאיזה תפקיד אתם מתכוננים?" hint={role.summary}>
          <RolePicker roles={list} value={role.id} onChange={setRoleId} />
        </Section>
        <section aria-label="מוכנות" className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
          <Panel>
            <b className="text-xl [direction:ltr] [text-align:start] rtl:text-end">{readiness.percent}%</b>
            <span className="text-sm text-t2">
              מוכנות ל{role.he}, מתוך יעד של {role.target ?? 80}%. היא מחושבת מרמות השליטה שלכם במיומנויות שהתפקיד דורש.
            </span>
            <MissingList role={role} readiness={readiness} />
          </Panel>
          <Panel>
            <h3 className="text-md font-semibold">ראיון מדומה של 45 דקות</h3>
            <p className="text-sm text-t2">שלושה שלבים: חימום, שאלות ליבה, תכנון ואנשים. השאלות נבחרות לפי התפקיד ונקודות החולשה שלכם.</p>
            <p className="text-sm text-t2">ראיונות שסיימתם: {mocks}</p>
            <AppLink to="/interview/mock" className="no-underline">
              <Button tabIndex={-1}>התחל ראיון מדומה</Button>
            </AppLink>
          </Panel>
        </section>
        <Section id="rounds" title={`${rounds.length} סבבים שמראיינים ל${role.he} שואלים`} hint={`${total} שאלות בבנק, כולן עם תשובה לדוגמה ומחוון.`}>
          <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2 p-0 lg:grid-cols-2">
            {rounds.map((r) => (
              <li key={r.id} className="grid gap-1.5 rounded-lg border border-bd bg-s1 p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-md font-semibold">
                    <IsoNode>{r.he}</IsoNode>
                  </h3>
                  <Badge tone={(r.depth[role.id] ?? 0) >= 3 ? 'brand' : 'neutral'}>{DEPTH_HE[r.depth[role.id] ?? 0]}</Badge>
                </div>
                <p className="text-sm text-t2">
                  <IsoNode>{r.asks}</IsoNode>
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <AppLink to={`/interview/bank?round=${r.id}`} className="font-semibold text-pri-ink">
                    {counts.get(r.id) ?? 0} שאלות לתרגול
                  </AppLink>
                  {r.link && (
                    <AppLink to={r.link} className="font-semibold text-pri-ink">
                      <IsoNode>{r.practice}</IsoNode>
                    </AppLink>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Section>
        <Section id="story" title="הפרויקט כסיפור">
          <Panel>
            <p className="text-sm text-t2">הפרויקט הזה הוא החומר הכי טוב שיש לכם בראיון: פיץ׳ של שתי דקות, ארבעה סיפורי STAR והמגבלות שכדאי להודות בהן.</p>
            <AppLink to="/interview/stories" className="no-underline">
              <Button tabIndex={-1} variant="secondary">
                לסיפורים
              </Button>
            </AppLink>
          </Panel>
        </Section>
      </>
    );
  }
  return (
    <AreaPage title="חדר ראיונות" lead="שאלות לפי תפקיד ורמה, תשובות לדוגמה עם מחוון, וראיון מדומה." nav={INTERVIEW_NAV} navLabel="דפי חדר הראיונות">
      {body}
    </AreaPage>
  );
}
