import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Network } from 'lucide-react';
import { AppLink, EmptyState, IsoNode, SkeletonBlock, cn } from '@/ui';
import { useOrg, type Loaded } from './data';
import type { OrgData } from './types';

const NAV = [
  { to: '/org', label: 'תרשים הארגון' },
  { to: '/org/journey', label: 'מסע של בקשה' },
  { to: '/org/meetings', label: 'פגישות' },
  { to: '/org/documents', label: 'מסמכים' },
  { to: '/org/templates', label: 'תבניות' },
  { to: '/org/english', label: 'אנגלית עסקית' },
];

/** The row of links between the parts of the org world. On a phone it scrolls sideways. */
export function SubNav() {
  const { pathname } = useLocation();
  const here = (to: string) => (to === '/org' ? pathname === '/org' || pathname.startsWith('/org/role/') : pathname === to || pathname.startsWith(`${to}/`) || (to === '/org/meetings' && pathname.startsWith('/org/meeting/')) || (to === '/org/documents' && pathname.startsWith('/org/document/')));
  return (
    <nav aria-label="חלקי עולם הארגון" className="-mx-4 min-w-0 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
      <ul className="m-0 flex w-max list-none gap-1.5 p-0 lg:w-auto lg:flex-wrap">
        {NAV.map((n) => (
          <li key={n.to}>
            <AppLink
              to={n.to}
              aria-current={here(n.to) ? 'page' : undefined}
              className={cn(
                'motion-state inline-flex min-h-touch items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-semibold no-underline transition-colors lg:min-h-ctl-sm',
                here(n.to) ? 'border-transparent bg-pri-s text-pri-ink' : 'border-bd bg-s1 text-t2 hover:text-t1',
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

/** Title, one-line lead and sub-navigation, then the page. `children` runs once the org data has arrived. */
export function OrgPage({ title, lead, children, wide = false }: { title: ReactNode; lead?: string; children: (data: OrgData) => ReactNode; wide?: boolean }) {
  const org = useOrg();
  return (
    <Frame title={title} lead={lead} state={org} wide={wide}>
      {children}
    </Frame>
  );
}

/** The same frame for pages whose data is not the org area (templates, English). */
export function Frame<T>({ title, lead, state, children, wide = false }: { title: ReactNode; lead?: string; state: Loaded<T>; children: (data: T) => ReactNode; wide?: boolean }) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold leading-tight lg:text-3xl [text-wrap:balance]">{typeof title === 'string' ? <IsoNode>{title}</IsoNode> : title}</h1>
        {lead && <p className="max-w-prose text-md text-t2"><IsoNode>{lead}</IsoNode></p>}
      </header>
      <SubNav />
      {state.status === 'loading' && <SkeletonBlock lines={5} className="py-4" onRetry={() => window.location.reload()} />}
      {state.status === 'error' && <EmptyState icon={<Network />} title="לא הצלחנו לטעון את התוכן" hint="רענן את הדף. התוכן נבנה בפקודה python -m tools.course_ci build." />}
      {state.status === 'ready' && <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6', !wide && 'max-w-page')}>{children(state.data)}</div>}
    </div>
  );
}

export function Section({ id, title, hint, children, className }: { id?: string; title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3', className)}>
      <div className="grid gap-0.5">
        <h2 id={id} className="text-lg font-semibold"><IsoNode>{title}</IsoNode></h2>
        {hint && <p className="max-w-prose text-sm text-t2"><IsoNode>{hint}</IsoNode></p>}
      </div>
      {children}
    </section>
  );
}

export function NotFound({ what }: { what: string }) {
  return <EmptyState icon={<Network />} title={`לא מצאנו ${what}`} hint="ייתכן שהקישור ישן. חזרו לתרשים הארגון." />;
}
