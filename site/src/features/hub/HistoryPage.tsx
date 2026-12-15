import { AppLink, Chip, IsoNode, Ltr } from '@/ui';
import { HubPage, TableChipLink } from './HubFrame';
import { GITHUB, tableIndex } from './lib';

export default function HistoryPage() {
  return (
    <HubPage title="היסטוריית הפרויקט" lead="איך הצינור גדל, שלב אחרי שלב. כל שלב נסגר ב־PR שאפשר לפתוח ב־GitHub ולקרוא את השינוי עצמו.">
      {(d) => {
        const { byKey } = tableIndex(d);
        return (
          <ol className="m-0 grid grid-cols-[minmax(0,1fr)] list-none gap-0 p-0">
            {d.phases.map((p, i) => {
              const prs = d.history.filter((h) => h.phase === p.id);
              return (
                <li key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 pb-6 last:pb-0">
                  <div className="flex flex-col items-center" aria-hidden="true">
                    <span className={`grid size-8 place-items-center rounded-full text-sm font-semibold ${p.status === 'done' ? 'bg-ok-s text-ok-ink' : 'bg-s2 text-t2'}`}>{i}</span>
                    {i < d.phases.length - 1 && <span className="mt-1 w-px flex-1 bg-bd" />}
                  </div>
                  <div className="grid min-w-0 content-start gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-md font-semibold"><IsoNode>{p.title}</IsoNode></h2>
                      <Chip tone={p.status === 'done' ? 'ok' : 'neutral'} dot>{p.status === 'done' ? 'הושלם' : 'עוד לא'}</Chip>
                    </div>
                    <p className="max-w-prose text-sm"><IsoNode>{p.summary}</IsoNode></p>
                    {prs.map((h) => (
                      <div key={h.pr} className="grid gap-1.5 rounded-lg border border-bd bg-s1 p-3">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <a href={`${GITHUB}/pull/${h.pr}`} target="_blank" rel="noreferrer" className="font-semibold text-pri-ink">
                            <Ltr>PR #{h.pr}</Ltr><span className="sr-only"> (נפתח ב־GitHub)</span>
                          </a>
                          <span className="text-xs text-t2" dir="ltr">{h.date}</span>
                        </div>
                        <b className="text-sm"><IsoNode>{h.title}</IsoNode></b>
                        <p className="max-w-prose text-sm text-t2"><IsoNode>{h.summary}</IsoNode></p>
                        <div className="flex flex-wrap gap-1.5">
                          {h.adrs?.map((a) => (
                            <AppLink key={a} to={`/hub/adrs#adr-${a}`} className="inline-flex items-center rounded-full border border-bd bg-s2 px-2.5 py-0.5 text-sm text-t1 no-underline">
                              החלטה <Ltr>{a}</Ltr>
                            </AppLink>
                          ))}
                          {h.tables?.map((k) => <TableChipLink key={k} k={k} byKey={byKey} />)}
                        </div>
                      </div>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
        );
      }}
    </HubPage>
  );
}
