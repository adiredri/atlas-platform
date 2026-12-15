import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { openPrefs, openShortcutsEvent } from './events';
import { pageKind } from './prefs';
import { ShortcutsSheet } from './ShortcutsSheet';
import { initPrefs } from './store';

/**
 * Mounted once on every page (manifest `overlay`):
 *  - keeps `html[data-page]` current so reading mode only applies on lesson pages,
 *  - opens the keyboard-shortcut sheet on "?" and the appearance panel on Alt+Shift+A.
 */
export default function PrefsHost() {
  const { pathname } = useLocation();
  const [shortcuts, setShortcuts] = useState(false);

  useEffect(() => {
    initPrefs();
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-page', pageKind(pathname));
  }, [pathname]);

  useEffect(() => {
    const open = () => setShortcuts(true);
    window.addEventListener(openShortcutsEvent, open);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (e.altKey && e.shiftKey && e.code === 'KeyA') {
        e.preventDefault();
        openPrefs();
      } else if (e.key === '?' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setShortcuts(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(openShortcutsEvent, open);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return <ShortcutsSheet open={shortcuts} onOpenChange={setShortcuts} />;
}
