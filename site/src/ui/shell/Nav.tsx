import type { ReactNode } from 'react';
import { ChevronLeft, Search } from 'lucide-react';
import { cn } from '../cn';
import { AppLink } from '../link';
import { IsoNode } from '../bidi';

export interface NavItem {
  /** the area id */
  id: string;
  label: string;
  icon: ReactNode;
  /** the site path the link goes to, e.g. `/path` */
  to: string;
}

/** The mark: a rounded square in the brand gradient (one of the four places the gradient is allowed). */
export function BrandMark({ className }: { className?: string }) {
  return <i aria-hidden="true" className={cn('inline-block size-6 shrink-0 rounded-sm bg-grad', className)} />;
}

/** Desktop sidebar: 240px wide, 8 areas, the active one in soft blue. */
export function Sidebar({ items, activeId, brand = 'אטלס הדאטה', className }: { items: NavItem[]; activeId?: string; brand?: string; className?: string }) {
  return (
    <aside data-chrome="sidebar" className={cn('flex flex-col gap-0.5 border-e border-bd bg-s1 px-2.5 py-3', className)}>
      <AppLink to="/" className="flex items-center gap-2 rounded-md px-2 pt-1 pb-3 text-t1 no-underline">
        <BrandMark />
        <span className="text-md font-display">{brand}</span>
      </AppLink>
      <nav aria-label="אזורי האתר" className="flex flex-col gap-0.5">
        {items.map((it) => {
          const current = it.id === activeId;
          return (
            <AppLink
              key={it.id}
              to={it.to}
              aria-current={current ? 'page' : undefined}
              className={cn(
                'motion-press flex items-center gap-2.5 rounded-md px-2.5 py-2 text-base font-semibold no-underline transition-colors [&_svg]:size-4.5 [&_svg]:shrink-0',
                current ? 'bg-pri-s text-pri-ink' : 'text-t2 hover:bg-s2 hover:text-t1',
              )}
            >
              {it.icon}
              {it.label}
            </AppLink>
          );
        })}
      </nav>
    </aside>
  );
}

/** Phone bottom bar with five areas. Respects the iPhone safe area. */
export function TabBar({ items, activeId, className }: { items: NavItem[]; activeId?: string; className?: string }) {
  return (
    <nav
      aria-label="ניווט ראשי"
      data-chrome="tabbar"
      className={cn(
        'grid grid-cols-5 border-t border-bd bg-glass px-1 pt-1.5 backdrop-blur-glass safe-pb',
        className,
      )}
    >
      {items.map((it) => {
        const current = it.id === activeId;
        return (
          <AppLink
            key={it.id}
            to={it.to}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'flex min-h-touch flex-col items-center justify-center gap-0.5 rounded-md text-xs font-semibold no-underline [&_svg]:size-5.5',
              current ? 'text-pri-ink' : 'text-t2',
            )}
          >
            {it.icon}
            {it.label}
          </AppLink>
        );
      })}
    </nav>
  );
}

/** The top bar: matte glass, a search field that opens the command palette, and slots for actions. */
export function TopBar({
  onSearch,
  showShortcut,
  actions,
  scrolled,
  brandOnPhone,
  className,
}: {
  onSearch: () => void;
  showShortcut?: boolean;
  actions?: ReactNode;
  /** adds the hairline under the bar once the page has scrolled */
  scrolled?: boolean;
  brandOnPhone?: boolean;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'sticky top-0 z-30 flex items-center gap-2.5 border-b px-3.5 py-2.5 backdrop-blur-glass backdrop-saturate-150 safe-pt safe-ps safe-pe',
        ' bg-glass motion-state transition-[border-color]',
        scrolled ? 'border-bd' : 'border-transparent',
        className,
      )}
    >
      {brandOnPhone && (
        <AppLink to="/" aria-label="אטלס הדאטה, לדף הבית" className="shrink-0 no-underline">
          <BrandMark />
        </AppLink>
      )}
      <button
        type="button"
        onClick={onSearch}
        aria-keyshortcuts="Meta+K Control+K /"
        className="flex min-h-touch w-full min-w-0 max-w-search flex-1 items-center gap-2 rounded-md border border-bd bg-s2 px-2.5 text-start text-sm text-t2 lg:min-h-ctl"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate">חיפוש מונח, כלי או שיעור</span>
        {showShortcut && <kbd className="ms-auto rounded-sm border border-bd px-1.5 text-xs [direction:ltr]">⌘K</kbd>}
      </button>
      <div className="ms-auto flex items-center gap-1.5">{actions}</div>
    </header>
  );
}

export interface Crumb {
  label: string;
  to?: string;
}

/** "מסלול › אחסון › מודול 5": the last item is the current page and is not a link. */
export function Breadcrumbs({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="פירורי לחם" className={className}>
      <ol className="m-0 flex list-none flex-wrap items-center gap-1 p-0 text-xs text-t2">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="inline-flex items-center gap-1">
              {c.to && !last ? (
                <AppLink to={c.to} className="text-t2 no-underline hover:text-t1 hover:underline">
                  <IsoNode>{c.label}</IsoNode>
                </AppLink>
              ) : (
                <span aria-current={last ? 'page' : undefined} className={last ? 'text-t1' : undefined}>
                  <IsoNode>{c.label}</IsoNode>
                </span>
              )}
              {!last && <ChevronLeft className="size-3.5" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * The lesson progress strip: 10 segments, one per part of the fixed lesson anatomy.
 * Finished parts are blue, the current part carries the brand gradient, the rest are quiet.
 */
export function Stepper({ total = 10, current, labels, className }: { total?: number; current: number; labels?: string[]; className?: string }) {
  return (
    <ol aria-label={`שלב ${current} מתוך ${total} בשיעור`} className={cn('m-0 flex list-none gap-1 p-0', className)}>
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const state = n < current ? 'done' : n === current ? 'now' : 'todo';
        return (
          <li
            key={n}
            aria-current={state === 'now' ? 'step' : undefined}
            title={labels?.[i]}
            className={cn('h-stepper flex-1 rounded-full', state === 'done' ? 'bg-pri' : state === 'now' ? 'bg-grad' : 'bg-s2')}
          >
            <span className="sr-only">
              {labels?.[i] ?? `חלק ${n}`}: {state === 'done' ? 'הושלם' : state === 'now' ? 'כאן עכשיו' : 'עוד לא'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** First link in the page. Moves focus to the main content instead of changing the route. */
export function SkipLink({ targetId = 'main-content' }: { targetId?: string }) {
  return (
    <a
      href={`#${targetId}`}
      onClick={(e) => {
        e.preventDefault();
        const el = document.getElementById(targetId);
        el?.focus();
        el?.scrollIntoView?.({ block: 'start' });
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-60 focus:rounded-md focus:bg-pri focus:px-4 focus:py-2 focus:font-semibold focus:text-on-pri focus:shadow-2"
    >
      דלג לתוכן
    </a>
  );
}
