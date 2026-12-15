import { AppLink, Callout, IsoNode, Ltr, StatTile } from '@/ui';
import { CodeLink, HubPage, Section, TableChipLink } from './HubFrame';
import { tableIndex } from './lib';

export default function StoryPage() {
  return (
    <HubPage title="מסלול של שקל עמלה" lead="עסקה אחת, מהחתימה של הלקוח ועד הדשבורד של הסוכן. בדרך נפגוש כל כלל עסקי וכל טבלה.">
      {(d) => {
        const { byKey } = tableIndex(d);
        const adrById = new Map(d.adrs.map((a) => [a.id, a]));
        return (
          <>
            <p className="max-w-prose text-md"><IsoNode>{d.story.intro}</IsoNode></p>

            <Section id="rules" title="ארבעה כללים עסקיים" hint="הכללים האלה חיים במקום אחד בקוד, ומשם כל הצינור קורא אותם.">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {d.story.rules.map((r) => (
                  <StatTile key={r.label} value={r.value} label={r.label} hint={r.text} />
                ))}
              </div>
              {d.story.code && (
                <p className="text-sm text-t2">
                  הקוד: <CodeLink to={d.story.code} />
                </p>
              )}
            </Section>

            <Section id="steps" title="התחנות">
              <ol className="m-0 grid grid-cols-[minmax(0,1fr)] list-none gap-0 p-0">
                {d.story.steps.map((s, i) => (
                  <li key={s.id} className="relative grid grid-cols-[auto_minmax(0,1fr)] gap-3 pb-5 last:pb-0">
                    <div className="flex flex-col items-center">
                      <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-pri-s text-sm font-semibold text-pri-ink">{i + 1}</span>
                      {i < d.story.steps.length - 1 && <span aria-hidden="true" className="mt-1 w-px flex-1 bg-bd" />}
                    </div>
                    <div className="grid min-w-0 content-start gap-2">
                      <h3 className="text-md font-semibold"><IsoNode>{s.title}</IsoNode></h3>
                      <p className="max-w-prose text-sm text-t1"><IsoNode>{s.body}</IsoNode></p>
                      {(s.tables?.length || s.adrs?.length) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {s.tables?.map((k) => <TableChipLink key={k} k={k} byKey={byKey} />)}
                          {s.adrs?.map((a) => (
                            <AppLink key={a} to={`/hub/adrs#adr-${a}`} className="inline-flex items-center gap-1 rounded-full border border-bd bg-s2 px-2.5 py-0.5 text-sm text-t1 no-underline">
                              החלטה <Ltr>{a}</Ltr>
                              <span className="sr-only">: {adrById.get(a)?.title}</span>
                            </AppLink>
                          ))}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </Section>

            <Callout kind="interview">
              שאלה נפוצה: "מה קורה כשפוליסה מתבטלת אחרי שהעמלה שולמה?". התשובה כאן: אם זה בתוך חלון של 90 יום, העמלה חוזרת כסכום שלילי (chargeback) ומתקזזת בחישוב של החודש. ואם עמלה מגיעה באיחור, היא לא משכתבת את העבר אלא משולמת כהתאמה בתקופה הפתוחה הבאה.
            </Callout>
          </>
        );
      }}
    </HubPage>
  );
}
