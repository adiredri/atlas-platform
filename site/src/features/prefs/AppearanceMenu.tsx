import { useEffect, useState } from 'react';
import { Accessibility, Check, Monitor, Moon, Sun } from 'lucide-react';
import { IconButton, Menu, useDevice } from '@/ui';
import { Dialog } from './Dialog';
import type { ThemeChoice } from './prefs';
import { PrefsForm } from './PrefsForm';
import { setPref, usePrefs } from './store';
import { openPrefsEvent } from './events';

function ThemeMenu() {
  const { theme } = usePrefs();
  const icon = theme === 'dark' ? <Moon /> : theme === 'light' ? <Sun /> : <Monitor />;
  const entry = (value: ThemeChoice, label: string) => ({
    type: 'item' as const,
    label,
    icon: theme === value ? <Check className="size-4" /> : <span className="size-4" />,
    onSelect: () => setPref('theme', value),
  });
  return (
    <Menu
      label="ערכת נושא"
      trigger={<IconButton label="ערכת נושא">{icon}</IconButton>}
      entries={[entry('system', 'לפי המכשיר'), entry('light', 'יום'), entry('dark', 'לילה')]}
    />
  );
}

/**
 * The top-bar entry for appearance. On a desktop: the quick theme menu plus a button that opens the accessibility panel.
 * On a phone the bar is tight, so there is one button and the theme is the first choice in the panel.
 */
export default function AppearanceMenu() {
  const device = useDevice();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const h = () => setOpen(true);
    window.addEventListener(openPrefsEvent, h);
    return () => window.removeEventListener(openPrefsEvent, h);
  }, []);
  return (
    <>
      {device === 'desktop' && <ThemeMenu />}
      <IconButton label="נראות ונגישות" aria-haspopup="dialog" aria-keyshortcuts="Alt+Shift+A" onClick={() => setOpen(true)}>
        <Accessibility />
      </IconButton>
      <Dialog open={open} onOpenChange={setOpen} title="נראות ונגישות" description="התאם את האתר לעיניים ולמכשיר שלך">
        <PrefsForm onNavigate={() => setOpen(false)} />
      </Dialog>
    </>
  );
}
