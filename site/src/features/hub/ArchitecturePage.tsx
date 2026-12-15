import { useState } from 'react';
import { AppLink, IsoNode, Ltr, ToolLogo, cn } from '@/ui';
import { CodeLink, HubPage, Section, TableChipLink } from './HubFrame';
import { iconFor } from './icons';
import { tableIndex } from './lib';
import type { ArchNode, HubData } from './types';

function NodeButton({ n, on, onPick }: { n: ArchNode; on: boolean; onPick: (id: string) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onPick(n.id)}
      className={cn(
        'motion-state flex min-h-touch w-full min-w-0 items-center gap-2.5 rounded-lg border bg-s1 p-2.5 text-start text-t1 transition-[box-shadow,border-color] hover:shadow-1',
        on ? 'border-pri shadow-2 ring-2 ring-pri' : 'border-bd',
      )}
    >
      <ToolLogo name={n.title} icon={iconFor(n.icon)} className="size-9" />
      <span className="grid min-w-0 gap-0.5">
        <b className="text-sm font-semibold"><IsoNode>{n.title}</IsoNode></b>
        <span className="text-xs text-t2"><IsoNode>{n.sub}</IsoNode></span>
      </span>
    </button>
  );
}

function Detail({ n, d }: { n: ArchNode; d: HubData }) {
  const { byKey } = tableIndex(d);
  const adrs = new Map(d.adrs.map((a) => [a.id, a]));
  return (
    <section aria-label={`פרטים: ${n.title}`} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border border-pri bg-s1 p-4 lg:p-5">
      <div className="flex items-center gap-3">
        <ToolLogo name={n.title} icon={iconFor(n.icon)} />
        <div className="grid">
          <h3 className="text-lg font-semibold"><IsoNode>{n.title}</IsoNode></h3>
          <span className="text-sm text-t2"><IsoNode>{n.sub}</IsoNode></span>
        </div>
      </div>
      <p className="max-w-prose text-md"><IsoNode>{n.text}</IsoNode></p>
      {!!n.tables?.length && (
        <div className="grid gap-1.5">
          <b className="text-sm">טבלאות</b>
          <div className="flex flex-wrap gap-1.5">{n.tables.map((k) => <TableChipLink key={k} k={k} byKey={byKey} />)}</div>
        </div>
      )}
      {!!n.code?.length && (
        <div className="grid gap-1.5">
          <b className="text-sm">הקוד</b>
          <ul className="m-0 grid list-none gap-1 p-0 text-sm">
            {n.code.map((c) => (
              <li key={c.path} className="flex flex-wrap items-center gap-2">
                <span className="text-t2"><IsoNode>{c.label}</IsoNode></span>
                <CodeLink to={{ path: c.path }} label={c.path} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {!!n.adrs?.length && (
        <div className="grid gap-1.5">
          <b className="text-sm">החלטות</b>
          <ul className="m-0 grid list-none gap-1 p-0 text-sm">
            {n.adrs.map((a) => (
              <li key={a}>
                <AppLink to={`/hub/adrs#adr-${a}`} className="text-pri-ink">
                  <Ltr>{a}</Ltr> · <IsoNode>{adrs.get(a)?.title ?? ''}</IsoNode>
                </AppLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function ArchitecturePage() {
  const [pick, setPick] = useState<string>('');
  return (
    <HubPage title="ארכיטקטורה" lead="כל החלקים בצינור, מימין למקורות ועד ההגשה משמאל. לחץ על חלק כדי לראות מה הוא עושה ובאיזה קוד.">
      {(d) => {
        const all = [...d.architecture.nodes, ...d.architecture.rails];
        const sel = all.find((n) => n.id === pick) ?? d.architecture.nodes[0];
        return (
          <>
            <Section id="flow" title="הדרך של הנתונים">
              <div className="grid gap-4 lg:grid-cols-5">
                {d.architecture.columns.map((c) => (
                  <div key={c.id} className="grid content-start gap-2 rounded-lg bg-s2 p-2.5">
                    <div className="grid gap-0.5 px-1">
                      <h3 className="text-sm font-semibold"><IsoNode>{c.title}</IsoNode></h3>
                      <p className="text-xs text-t2"><IsoNode>{c.note}</IsoNode></p>
                    </div>
                    {d.architecture.nodes.filter((n) => n.column === c.id).map((n) => (
                      <NodeButton key={n.id} n={n} on={sel?.id === n.id} onPick={setPick} />
                    ))}
                  </div>
                ))}
              </div>
            </Section>
            <Section id="rails" title="מה מלווה את כל הדרך" hint="תזמון, פריסה ותשתית: הם לא מעבדים נתונים, אבל בלעדיהם שום דבר לא רץ.">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {d.architecture.rails.map((n) => <NodeButton key={n.id} n={n} on={sel?.id === n.id} onPick={setPick} />)}
              </div>
            </Section>
            {sel && <Detail n={sel} d={d} />}
          </>
        );
      }}
    </HubPage>
  );
}
