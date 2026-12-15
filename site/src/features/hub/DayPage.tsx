import { AppLink, Callout, Chip, IsoNode, Ltr } from '@/ui';
import { HubPage, Section } from './HubFrame';

export default function DayPage() {
  return (
    <HubPage title="יום בחיי הצינור" lead="ערב אחד, בסדר שבו הדברים קורים. כל שלב מקושר ל־job ולמשימה שמריצים אותו.">
      {(d) => (
        <>
          <Section id="timeline" title="ציר הזמן">
            <ol className="m-0 grid grid-cols-[minmax(0,1fr)] list-none gap-0 p-0">
              {d.day.map((s, i) => (
                <li key={`${s.job}-${s.task}-${i}`} className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-3 pb-5 last:pb-0">
                  <b className="w-18 pt-1 text-sm text-t2 [direction:ltr] [text-align:start] rtl:text-end"><IsoNode>{s.time}</IsoNode></b>
                  <div className="flex flex-col items-center" aria-hidden="true">
                    <span className="mt-1.5 size-dot rounded-full bg-pri" />
                    {i < d.day.length - 1 && <span className="mt-1 w-px flex-1 bg-bd" />}
                  </div>
                  <div className="grid min-w-0 content-start gap-1.5">
                    <h3 className="text-md font-semibold"><IsoNode>{s.title}</IsoNode></h3>
                    <p className="max-w-prose text-sm"><IsoNode>{s.body}</IsoNode></p>
                    <div>
                      <AppLink to={`/hub/job/${s.job}`} className="inline-flex max-w-full items-center rounded-full border border-bd bg-s2 px-2.5 py-0.5 text-xs font-semibold text-t2 no-underline [overflow-wrap:anywhere]">
                        <Ltr mono>{s.job}</Ltr>&nbsp;·&nbsp;<Ltr mono>{s.task}</Ltr>
                      </AppLink>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </Section>

          <Section id="failures" title="ומה אם משהו נופל?" hint="הצינור בנוי כך שכשל באמצע לא משאיר חצי תוצאה.">
            <div className="grid gap-3 lg:grid-cols-2">
              {d.failures.map((f) => (
                <div key={f.task} className="grid gap-1.5 rounded-lg border border-bd bg-s1 p-3.5">
                  <Chip tone="bad" dot className="w-fit">נכשל: <Ltr mono>{f.task}</Ltr></Chip>
                  <p className="text-sm"><b>מתי: </b><IsoNode>{f.when}</IsoNode></p>
                  <p className="text-sm"><b>למה: </b><IsoNode>{f.why}</IsoNode></p>
                  <p className="text-sm"><b>מה קורה: </b><IsoNode>{f.what}</IsoNode></p>
                </div>
              ))}
            </div>
          </Section>

          <Callout kind="tip" title="Backfill">
            רוצים להריץ יום שפספסנו, או כמה ימים ברצף? ה־job בשם commissions_backfill מריץ את אותה לוגיקה בלולאת for_each, יום אחרי יום.
          </Callout>
        </>
      )}
    </HubPage>
  );
}
