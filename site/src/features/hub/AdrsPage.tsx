import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { Badge, Chip, IsoNode, Ltr, SegmentedControl } from '@/ui';
import { CodeLink, HubPage, TableChipLink } from './HubFrame';
import { tableIndex } from './lib';
import type { HubData } from './types';

const SCOPES = [
  { value: 'all', label: 'הכול' },
  { value: 'project', label: 'הצינור' },
  { value: 'course', label: 'האתר' },
];

function List({ d }: { d: HubData }) {
  const [scope, setScope] = useState('all');
  const { hash } = useLocation();
  const { byKey } = tableIndex(d);
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'center' });
  }, [hash]);
  const shown = d.adrs.filter((a) => scope === 'all' || a.scope === scope);
  return (
    <>
      <SegmentedControl label="סינון החלטות" items={SCOPES} value={scope} onValueChange={setScope} />
      <ol className="m-0 grid grid-cols-[minmax(0,1fr)] list-none gap-3 p-0">
        {shown.map((a) => (
          <li key={a.key} id={`adr-${a.key}`} className="grid scroll-mt-24 gap-2 rounded-lg border border-bd bg-s1 p-3.5 target:border-pri target:ring-2 target:ring-pri lg:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="level"><Ltr mono>{a.id}</Ltr></Badge>
              <Chip tone={a.status === 'Accepted' ? 'ok' : 'neutral'} dot>{a.status === 'Accepted' ? 'התקבלה' : a.status}</Chip>
              {a.scope === 'course' && <Chip>אתר הלימוד</Chip>}
              {a.date && <span className="text-xs text-t2" dir="ltr">{a.date}</span>}
            </div>
            <h2 className="text-md font-semibold"><IsoNode>{a.title}</IsoNode></h2>
            <p className="max-w-prose text-sm"><IsoNode>{a.summary}</IsoNode></p>
            {a.tables.length > 0 && (
              <div className="flex flex-wrap gap-1.5">{a.tables.map((k) => <TableChipLink key={k} k={k} byKey={byKey} />)}</div>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-t2">
              <span dir="ltr" className="min-w-0 max-w-full [overflow-wrap:anywhere]">{a.title_en}</span>
              <CodeLink to={{ path: a.path }} label="המסמך המלא (באנגלית)" />
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

export default function AdrsPage() {
  return (
    <HubPage title="החלטות ארכיטקטוניות" lead="כל החלטה גדולה נרשמת ב־ADR: מה הוחלט, אילו חלופות נשקלו ולמה נבחרה זו. כאן התקציר בעברית, והמסמך המלא באנגלית.">
      {(d) => <List d={d} />}
    </HubPage>
  );
}
