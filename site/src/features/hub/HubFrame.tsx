import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { ExternalLink } from 'lucide-react';
import { AppLink, Badge, EmptyState, IsoNode, Ltr, SkeletonBlock, cn } from '@/ui';
import { useHub } from './data';
import { LAYER_BY_ID, codeLabel, codeUrl, tableHref } from './lib';
import type { CodeRef, HubData, Layer, TableCard } from './types';

const NAV = [
  { to: '/hub', label: 'סקירה' },
  { to: '/hub/story', label: 'מסלול של שקל עמלה' },
  { to: '/hub/architecture', label: 'ארכיטקטורה' },
  { to: '/hub/day', label: 'יום בחיי הצינור' },
  { to: '/hub/tables', label: 'טבלאות' },
  { to: '/hub/lineage', label: 'שושלת' },
  { to: '/hub/jobs', label: 'משימות' },
  { to: '/hub/adrs', label: 'החלטות' },
  { to: '/hub/history', label: 'היסטוריה' },
];

/** The row of links between the parts of the hub. On a phone it scrolls sideways. */
export function SubNav() {
  const { pathname } = useLocation();
  const here = (to: string) => (to === '/hub' ? pathname === '/hub' : pathname === to || pathname.startsWith(`${to}/`) || (to === '/hub/tables' && pathname.startsWith('/hub/table/')) || (to === '/hub/jobs' && pathname.startsWith('/hub/job/')));
  return (
    <nav aria-label="חלקי הפרויקט" className="-mx-4 min-w-0 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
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

/** Title, one-line lead and sub-navigation, then the page once the data has arrived. */
export function HubPage({ title, lead, children, wide = false }: { title: ReactNode; lead?: string; children: (data: HubData) => ReactNode; wide?: boolean }) {
  const hub = useHub();
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold leading-tight lg:text-3xl [text-wrap:balance]">{typeof title === 'string' ? <IsoNode>{title}</IsoNode> : title}</h1>
        {lead && <p className="max-w-prose text-md text-t2"><IsoNode>{lead}</IsoNode></p>}
      </header>
      <SubNav />
      {hub.status === 'loading' && <SkeletonBlock lines={5} className="py-4" onRetry={() => window.location.reload()} />}
      {hub.status === 'error' && <EmptyState icon={<ExternalLink />} title="לא הצלחנו לטעון את נתוני הפרויקט" hint="רענן את הדף. אם זה חוזר, הנתונים נוצרים ב־python -m tools.course_ci.hub." />}
      {hub.status === 'ready' && <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6', !wide && 'max-w-page')}>{children(hub.data)}</div>}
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

/** A link to a file in the repository, opened on GitHub. */
export function CodeLink({ to, label }: { to: Pick<CodeRef, 'path'> & { line?: number; symbol?: string }; label?: string }) {
  const text = label ?? ('symbol' in to && to.symbol ? codeLabel(to as CodeRef) : to.path.split('/').slice(-1)[0] ?? to.path);
  return (
    <a href={codeUrl(to)} target="_blank" rel="noreferrer" className="inline-flex min-w-0 max-w-full items-center gap-1 text-pri-ink">
      <Ltr mono className="break-all text-sm">{text}</Ltr>
      <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="sr-only">(נפתח ב־GitHub)</span>
    </a>
  );
}

const LAYER_TONE: Record<Layer, 'neutral' | 'warn' | 'ok'> = { bronze: 'neutral', silver: 'neutral', gold: 'warn', serving: 'ok' };

export function LayerBadge({ layer }: { layer: Layer }) {
  return <Badge tone={LAYER_TONE[layer]}><Ltr>{LAYER_BY_ID.get(layer)?.label ?? layer}</Ltr></Badge>;
}

/** "silver.dim_agent" as a link to its page; an unknown key is shown as plain text. */
export function TableChipLink({ k, byKey, className }: { k: string; byKey: Map<string, TableCard>; className?: string }) {
  const t = byKey.get(k);
  const body = <Ltr mono className="break-all text-sm">{k}</Ltr>;
  if (!t) return <span className={className}>{body}</span>;
  return (
    <AppLink to={tableHref(t.id)} className={cn('inline-flex max-w-full items-center rounded-full border border-bd bg-s1 px-2.5 py-0.5 text-t1 no-underline hover:bg-s2', className)}>
      {body}
    </AppLink>
  );
}
