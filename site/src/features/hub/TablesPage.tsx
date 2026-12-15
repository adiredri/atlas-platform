import { useSearchParams } from 'react-router';
import { Search, SearchX } from 'lucide-react';
import { EmptyState, SegmentedControl, TableCard as Card } from '@/ui';
import { HubPage } from './HubFrame';
import { LAYERS, searchTables, tableHref } from './lib';
import type { Layer } from './types';

const IDS = ['all', ...LAYERS.map((l) => l.id)];

export default function TablesPage() {
  const [params, setParams] = useSearchParams();
  const layer = (IDS.includes(params.get('layer') ?? '') ? params.get('layer') : 'all') as Layer | 'all';
  const q = params.get('q') ?? '';
  const set = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v && v !== 'all') p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };
  return (
    <HubPage title="קטלוג הטבלאות" lead="כל הטבלאות בצינור ובשכבת ההגשה. חפש לפי שם טבלה, עמודה או תיאור.">
      {(d) => {
        const shown = searchTables(d.tables, q, layer);
        return (
          <>
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
              <label className="relative block">
                <span className="sr-only">חיפוש טבלה או עמודה</span>
                <Search aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-t2" />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => set({ q: e.target.value })}
                  placeholder="למשל agent_id או chargeback"
                  className="min-h-touch w-full rounded-md border border-bd bg-s1 ps-9 pe-3 text-md text-t1 lg:min-h-ctl"
                />
              </label>
              <div className="max-w-full overflow-x-auto">
                <SegmentedControl
                  label="סינון לפי שכבה"
                  value={layer}
                  onValueChange={(v) => set({ layer: v })}
                  items={[{ value: 'all', label: 'הכול' }, ...LAYERS.map((l) => ({ value: l.id, label: <span dir="ltr">{l.label}</span> }))]}
                />
              </div>
            </div>
            <p role="status" className="text-sm text-t2">{shown.length} מתוך {d.tables.length} טבלאות</p>
            {shown.length === 0 ? (
              <EmptyState icon={<SearchX />} title="לא נמצאה טבלה" hint="נסה שם עמודה אחר, או הסר את סינון השכבה." />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {shown.map((t) => (
                  <Card
                    key={t.id}
                    name={t.key}
                    layer={t.layer}
                    columns={t.columns.filter((c) => !c.lineage).length}
                    keyCols={t.keys.primary.join(', ') || '—'}
                    writer={t.writer ? (t.writer.path.split('/').pop() ?? '') : t.layer === 'serving' ? 'view' : '—'}
                    to={tableHref(t.id)}
                    className="[&_dl]:grid-cols-[max-content_minmax(0,1fr)] [&_dd]:min-w-0 [&_dd_bdi]:break-all"
                  />
                ))}
              </div>
            )}
          </>
        );
      }}
    </HubPage>
  );
}
