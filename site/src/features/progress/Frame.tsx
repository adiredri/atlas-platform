import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { AppLink, IsoNode, cn } from '@/ui';

export interface NavLinkDef {
  to: string;
  label: string;
}

/** The row of links between the pages of one area. On a phone it scrolls sideways, like the project hub's. */
export function SubNav({ items, label }: { items: NavLinkDef[]; label: string }) {
  const { pathname } = useLocation();
  const here = (to: string, i: number) => (i === 0 ? pathname === to : pathname === to || pathname.startsWith(`${to}/`));
  return (
    <nav aria-label={label} className="-mx-4 min-w-0 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
      <ul className="m-0 flex w-max list-none gap-1.5 p-0 lg:w-auto lg:flex-wrap">
        {items.map((n, i) => (
          <li key={n.to}>
            <AppLink
              to={n.to}
              aria-current={here(n.to, i) ? 'page' : undefined}
              className={cn(
                'motion-state inline-flex min-h-touch items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-semibold no-underline transition-colors lg:min-h-ctl-sm',
                here(n.to, i) ? 'border-transparent bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t2 hover:text-t1',
              )}
            >
              <IsoNode>{n.label}</IsoNode>
            </AppLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export const PROGRESS_NAV: NavLinkDef[] = [
  { to: '/progress', label: 'סקירה' },
  { to: '/progress/review', label: 'חזרות' },
  { to: '/progress/weak', label: 'נקודות חולשה' },
  { to: '/progress/journal', label: 'יומן טעויות' },
  { to: '/progress/notes', label: 'סימניות והערות' },
];
export const INTERVIEW_NAV: NavLinkDef[] = [
  { to: '/interview', label: 'סקירה' },
  { to: '/interview/bank', label: 'בנק שאלות' },
  { to: '/interview/mock', label: 'ראיון מדומה' },
  { to: '/interview/stories', label: 'הפרויקט כסיפור' },
];

export function AreaPage({ title, lead, nav, navLabel, children }: { title: string; lead?: string; nav: NavLinkDef[]; navLabel: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold leading-tight lg:text-3xl [text-wrap:balance]">
          <IsoNode>{title}</IsoNode>
        </h1>
        {lead && (
          <p className="max-w-prose text-md text-t2">
            <IsoNode>{lead}</IsoNode>
          </p>
        )}
      </header>
      <SubNav items={nav} label={navLabel} />
      <div className="grid min-w-0 max-w-page grid-cols-[minmax(0,1fr)] gap-6">{children}</div>
    </div>
  );
}

export function Section({ id, title, hint, children, className }: { id: string; title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3', className)}>
      <div className="grid gap-0.5">
        <h2 id={id} className="text-lg font-semibold">
          <IsoNode>{title}</IsoNode>
        </h2>
        {hint && (
          <p className="max-w-prose text-sm text-t2">
            <IsoNode>{hint}</IsoNode>
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

/** A plain bordered panel. */
export function Panel({ children, className, role }: { children: ReactNode; className?: string; role?: 'status' | 'note' }) {
  return <div role={role} className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border border-bd bg-s1 p-3.5 lg:p-4', className)}>{children}</div>;
}
