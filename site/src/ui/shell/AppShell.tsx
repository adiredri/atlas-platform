import type { ReactNode } from 'react';
import { cn } from '../cn';
import { useDevice } from '../device';
import { Sidebar, SkipLink, TabBar, TopBar, type NavItem } from './Nav';

/**
 * The frame of every page.
 *  - Desktop (1024px and up): a 240px sidebar, a glass top bar with search, and the page.
 *  - Phone: a top bar and a 5-tab bottom bar that respects the safe area.
 * `embedded` is for the #ui gallery, which previews the shell inside a frame instead of the full window.
 */
export function AppShell({
  sidebarItems,
  tabItems,
  activeId,
  onSearch,
  topActions,
  scrolled,
  embedded,
  children,
  className,
}: {
  sidebarItems: NavItem[];
  tabItems: NavItem[];
  activeId?: string;
  onSearch: () => void;
  topActions?: ReactNode;
  scrolled?: boolean;
  embedded?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const device = useDevice();
  const desktop = device === 'desktop';
  return (
    <div
      data-shell={desktop ? 'desktop' : 'phone'}
      className={cn(
        'bg-bg text-t1',
        desktop ? 'grid grid-cols-[var(--spacing-sidebar)_minmax(0,1fr)]' : 'flex flex-col',
        embedded ? 'relative h-full min-h-0 overflow-hidden' : 'min-h-dvh',
        className,
      )}
    >
      {!embedded && <SkipLink />}
      {desktop && <Sidebar items={sidebarItems} activeId={activeId} className={cn(embedded ? 'h-full overflow-y-auto' : 'sticky top-0 h-dvh')} />}
      <div className={cn('flex min-w-0 flex-col', embedded && 'h-full min-h-0 overflow-y-auto')}>
        <TopBar onSearch={onSearch} showShortcut={desktop} actions={topActions} scrolled={scrolled} brandOnPhone={!desktop} />
        {/* the embedded preview is not a page: no landmark and no skip target, so a page never has two */}
        {embedded ? (
          <div className={cn('mx-auto w-full max-w-page flex-1 px-4 py-4 lg:px-8 lg:py-6', !desktop && 'pb-24')}>{children}</div>
        ) : (
          <main
            id="main-content"
            tabIndex={-1}
            className={cn('mx-auto w-full max-w-page flex-1 px-4 py-4 outline-none lg:px-8 lg:py-6 safe-ps safe-pe', !desktop && 'pb-24')}
          >
            {children}
          </main>
        )}
      </div>
      {!desktop && (
        <TabBar
          items={tabItems}
          activeId={activeId}
          className={cn(embedded ? 'absolute inset-x-0 bottom-0 z-30' : 'fixed inset-x-0 bottom-0 z-30')}
        />
      )}
    </div>
  );
}
