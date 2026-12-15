import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Direction } from 'radix-ui';
import { BrowserRouter, Link, useLocation, useNavigate } from 'react-router';
import { Check, LogIn, Monitor, Moon, Sun } from 'lucide-react';
import {
  AppShell,
  Breadcrumbs,
  CommandPalette,
  DeviceProvider,
  IconButton,
  LinkProvider,
  Menu,
  SkeletonBlock,
  ToastProvider,
  isInternalPath,
  useTheme,
  type LinkProps,
  type SearchResult,
  type ThemeChoice,
} from '@/ui';
import { AREA_BY_PATH, RESERVED_PAGES, SIDEBAR_ITEMS, TAB_ITEMS } from './areas';
import { registry } from './features';
import { navProvider } from './navSearch';
import { AreaPlaceholder, NotFound } from './pages/Placeholders';
import { matchRoute, normalizePath, resolveTitle } from './router';

const SITE = 'אטלס הדאטה';

/** Router-aware link for the UI library: client-side navigation, and an external-looking `to` is refused. */
const renderLink = ({ to, ...rest }: LinkProps) => <Link to={isInternalPath(to) ? to : '/'} {...rest} />;

function ThemeMenu() {
  const { choice, set } = useTheme();
  const icon = choice === 'dark' ? <Moon /> : choice === 'light' ? <Sun /> : <Monitor />;
  const entry = (value: ThemeChoice, label: string) => ({
    type: 'item' as const,
    label,
    icon: choice === value ? <Check className="size-4" /> : <span className="size-4" />,
    onSelect: () => set(value),
  });
  return (
    <Menu
      label="ערכת נושא"
      trigger={<IconButton label="ערכת נושא">{icon}</IconButton>}
      entries={[entry('system', 'לפי המכשיר'), entry('light', 'יום'), entry('dark', 'לילה')]}
    />
  );
}

/** Reserved by the shell until the accounts workstream provides the real ones through its manifest. */
function DefaultAccountMenu() {
  const navigate = useNavigate();
  return (
    <IconButton label="התחברות" variant="secondary" onClick={() => navigate('/login')}>
      <LogIn />
    </IconButton>
  );
}

function Shell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const path = normalizePath(pathname);
  const matched = useMemo(() => matchRoute(path, registry.routes), [path]);
  const area = AREA_BY_PATH.get(path);
  const reserved = RESERVED_PAGES[path];
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const first = useRef(true);

  const providers = useMemo(() => [navProvider, ...registry.providers], []);
  const AccountMenu = registry.slots.accountMenu ?? DefaultAccountMenu;
  const Notifications = registry.slots.notifications;
  const Appearance = registry.slots.appearance ?? ThemeMenu;
  const onMiss = useCallback((q: string) => registry.searchMissHandlers.forEach((h) => h(q)), []);

  // global shortcuts: "/" and ⌘K / Ctrl+K open the palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const title = matched ? resolveTitle(matched) : (area?.label ?? reserved?.label ?? 'הדף לא נמצא');
  useEffect(() => {
    document.title = path === '/' ? SITE : `${title} · ${SITE}`;
    // after a route change, start at the top and let keyboard and screen-reader users land on the page
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [path, title]);

  const activeArea = matched ? matched.def.area : (area?.id ?? reserved?.area ?? null);
  const crumbs = matched?.def.crumbs?.(matched.params);
  const onSelect = useCallback((r: SearchResult) => navigate(isInternalPath(r.to) ? r.to : '/'), [navigate]);

  let page;
  if (matched) {
    const Page = matched.def.component;
    page = <Page params={matched.params} />;
  } else if (area) {
    page = <AreaPlaceholder title={area.label} hint={area.blurb} icon={area.icon} />;
  } else if (reserved) {
    page = <AreaPlaceholder title={reserved.label} hint={reserved.blurb} />;
  } else {
    page = <NotFound />;
  }

  return (
    <>
      <AppShell
        sidebarItems={SIDEBAR_ITEMS}
        tabItems={TAB_ITEMS}
        activeId={activeArea ?? undefined}
        onSearch={() => setPaletteOpen(true)}
        topActions={
          <>
            {Notifications ? <Notifications /> : null}
            <Appearance />
            <AccountMenu />
          </>
        }
        scrolled={scrolled}
      >
        {crumbs && <Breadcrumbs items={crumbs} className="mb-3" />}
        <Suspense fallback={<SkeletonBlock lines={4} className="py-6" onRetry={() => window.location.reload()} />}>{page}</Suspense>
      </AppShell>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} providers={providers} onSelect={onSelect} onMiss={onMiss} />
      {registry.overlays.map((Overlay, i) => (
        <Overlay key={i} />
      ))}
    </>
  );
}


export function App() {
  return (
    <BrowserRouter>
      <LinkProvider render={renderLink}>
        <Direction.Provider dir="rtl">
          <DeviceProvider>
            <ToastProvider>
              <Shell />
            </ToastProvider>
          </DeviceProvider>
        </Direction.Provider>
      </LinkProvider>
    </BrowserRouter>
  );
}
