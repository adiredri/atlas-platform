import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown, Search, X } from 'lucide-react';
import { Button, Chip, IsoNode, SegmentedControl, Sheet, cn, useDevice } from '@/ui';
import { Avatar } from './Avatar';
import { OrgPage, Section } from './OrgFrame';
import { OrgTree } from './OrgTree';
import { PersonDetails } from './RoleCard';
import { childMap, defaultExpanded, divisionDomain, expandToShow, filterPeople, visibleOrder } from './lib';
import type { OrgData } from './types';

type View = 'chart' | 'list' | 'table';

export default function OrgChartPage() {
  return (
    <OrgPage
      wide
      title="תרשים הארגון"
      lead="חברת ביטוח מדומה עם 54 דמויות. לחצו על אדם כדי לראות מה התפקיד שלו עושה, איך נראה יום שלו ואיפה הדאטה פוגש אותו. אתם המנכ״ל, רק לחוויה."
    >
      {(org) => <Chart org={org} />}
    </OrgPage>
  );
}

function Chart({ org }: { org: OrgData }) {
  const device = useDevice();
  const [view, setView] = useState<View>(device === 'phone' ? 'list' : 'chart');
  const [divisions, setDivisions] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const kids = useMemo(() => childMap(org.people), [org.people]);
  const [open, setOpen] = useState<Set<string>>(() => defaultExpanded(kids));
  const [selected, setSelected] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string>(() => kids.get(null)?.[0]?.id ?? '');

  const roleDivision = (role: string) => org.roles.get(role)?.division;
  const roleText = (role: string) => {
    const r = org.roles.get(role);
    return r ? `${r.he} ${r.en} ${org.divisionById.get(r.division)?.he ?? ''}` : role;
  };
  const filter = useMemo(
    () => filterPeople(org.people, org.personById, (r) => org.roles.get(r)?.division, roleText, divisions, query),
    // roleText only reads org
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [org, divisions, query],
  );
  const expanded = useMemo(() => {
    if (!filter) return open;
    return new Set([...open, ...expandToShow(org.personById, filter.match)]);
  }, [open, filter, org.personById]);
  const order = useMemo(() => visibleOrder(kids, expanded, filter?.show ?? null), [kids, expanded, filter]);
  const person = selected ? org.personById.get(selected) : undefined;
  const scroller = useRef<HTMLDivElement>(null);
  // the chart is wider than the screen: bring the chosen card (or the top person) to the middle
  useEffect(() => {
    if (view !== 'chart') return;
    const box = scroller.current;
    const card = box?.querySelector<HTMLElement>(`[data-org-id="${selected ?? order[0] ?? ''}"] > .org-card`);
    if (!box || !card) return;
    const b = box.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    box.scrollBy({ left: c.left + c.width / 2 - (b.left + b.width / 2), behavior: 'auto' });
    // only when the chosen person changes or the view opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, selected]);

  const toggleDivision = (id: string) =>
    setDivisions((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const toggleOpen = (id: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const hasKids = new Set(org.people.filter((p) => p.reports_to).map((p) => p.reports_to as string));
  const shown = filter ? filter.match.size : org.people.length;
  const anyFilter = divisions.size > 0 || query.trim() !== '';
  const clear = () => {
    setDivisions(new Set());
    setQuery('');
  };

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <Section id="org-filters" title="סינון" hint="בחרו אגפים או חפשו לפי שם ותפקיד. מי שמעל התוצאות נשאר בתרשים כדי שיהיה ברור לאן הן שייכות.">
        <div className="grid gap-3">
          <label className="relative block max-w-dialog">
            <span className="sr-only">חיפוש לפי שם או תפקיד</span>
            <Search aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-t2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="חיפוש לפי שם או תפקיד"
              className="min-h-ctl w-full rounded-md border border-bd bg-s1 ps-9 pe-3 text-sm text-t1 placeholder:text-t2"
            />
          </label>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="אגפים">
            {org.divisions.map((d) => {
              const on = divisions.has(d.slug);
              const count = org.people.filter((p) => roleDivision(p.role) === d.slug).length;
              return (
                <li key={d.slug}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDivision(d.slug)}
                    className={cn(
                      'motion-state inline-flex min-h-touch items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors lg:min-h-ctl-sm',
                      on ? 'border-transparent bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t2 hover:text-t1',
                    )}
                  >
                    <Chip domain={divisionDomain(d.slug)} className="border-0 bg-transparent px-0 py-0">{d.he}</Chip>
                    <span className="text-xs text-t2">{count}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              label="תצוגה"
              value={view}
              onValueChange={(v) => setView(v as View)}
              items={[
                { value: 'chart', label: 'תרשים' },
                { value: 'list', label: 'רשימה' },
                { value: 'table', label: 'טבלה' },
              ]}
            />
            {view !== 'table' && (
              <>
                <Button variant="quiet" size="sm" onClick={() => setOpen(new Set(hasKids))} icon={<ChevronsUpDown />}>פתח הכול</Button>
                <Button variant="quiet" size="sm" onClick={() => setOpen(defaultExpanded(kids))} icon={<ChevronsDownUp />}>סגור</Button>
              </>
            )}
            {anyFilter && <Button variant="quiet" size="sm" onClick={clear} icon={<X />}>נקה סינון</Button>}
            <p role="status" className="ms-auto text-sm text-t2">{shown} מתוך {org.people.length} אנשים</p>
          </div>
        </div>
      </Section>

      <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4', device === 'desktop' && 'lg:grid-cols-[minmax(0,1fr)_auto]')} data-org-layout>
        <div ref={scroller} className="min-w-0 overflow-x-auto rounded-lg border border-bd bg-s2 p-3">
          {view === 'table' ? (
            <PeopleTable org={org} ids={filter ? filter.match : null} onSelect={setSelected} selected={selected} />
          ) : order.length === 0 ? (
            <p className="p-4 text-sm text-t2">אף אחד לא מתאים לסינון. נסו להסיר אגף או לשנות את החיפוש.</p>
          ) : (
            <div className={cn(view === 'chart' ? 'w-max min-w-full' : 'min-w-0')}>
              <OrgTree
                layout={view === 'chart' ? 'chart' : 'list'}
                kidsOf={kids}
                order={order}
                roles={org.roles}
                divisions={org.divisionById}
                expanded={expanded}
                onToggle={toggleOpen}
                selectedId={selected}
                onSelect={(id) => {
                  setSelected(id);
                  setFocusId(id);
                }}
                focusId={order.includes(focusId) ? focusId : (order[0] ?? '')}
                setFocusId={setFocusId}
                match={filter?.match ?? null}
                show={filter?.show ?? null}
              />
            </div>
          )}
        </div>
        {device === 'desktop' && (
          <aside aria-label="פרטי האדם" className="sticky top-4 hidden w-96 max-h-sheet-full overflow-y-auto rounded-lg border border-bd bg-s1 p-4 lg:block">
            {person ? <PersonDetails person={person} org={org} onSelect={setSelected} /> : <p className="text-sm text-t2">בחרו אדם בתרשים כדי לראות מה התפקיד שלו עושה.</p>}
          </aside>
        )}
      </div>

      {device === 'phone' && (
        <Sheet open={Boolean(person)} onOpenChange={(o) => !o && setSelected(null)} title={person?.name_he ?? 'פרטי האדם'} hideTitle detents={['half', 'full']}>
          {person && <PersonDetails person={person} org={org} onSelect={setSelected} />}
        </Sheet>
      )}
    </div>
  );
}

function PeopleTable({ org, ids, selected, onSelect }: { org: OrgData; ids: ReadonlySet<string> | null; selected: string | null; onSelect: (id: string) => void }) {
  const rows = org.people.filter((p) => !ids || ids.has(p.id));
  return (
    <table className="w-full min-w-0 border-collapse text-sm">
      <caption className="sr-only">כל האנשים בארגון, עם תפקיד, אגף ומי הממונה</caption>
      <thead>
        <tr className="text-start text-t2">
          <th scope="col" className="p-2 text-start font-semibold">שם</th>
          <th scope="col" className="p-2 text-start font-semibold">תפקיד</th>
          <th scope="col" className="p-2 text-start font-semibold">אגף</th>
          <th scope="col" className="p-2 text-start font-semibold">מדווח ל</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const role = org.roles.get(p.role);
          const boss = p.reports_to ? org.personById.get(p.reports_to) : undefined;
          return (
            <tr key={p.id} className={cn('border-t border-bd', selected === p.id && 'bg-pri-s')}>
              <th scope="row" className="p-2 text-start font-semibold">
                <button type="button" onClick={() => onSelect(p.id)} className="inline-flex items-center gap-2 text-start text-pri-ink">
                  <Avatar person={p} division={role?.division ?? 'exec'} size="sm" />
                  <IsoNode>{p.name_he}</IsoNode>
                </button>
              </th>
              <td className="p-2"><IsoNode>{role?.he ?? p.role}</IsoNode></td>
              <td className="p-2"><IsoNode>{role ? (org.divisionById.get(role.division)?.he ?? '') : ''}</IsoNode></td>
              <td className="p-2"><IsoNode>{boss?.name_he ?? 'ללא'}</IsoNode></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
