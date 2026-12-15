import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';
import { matchScore } from '@/ui';
import AppearanceMenu from './AppearanceMenu';
import PrefsHost from './PrefsHost';
import { initPrefs, startPrefsSync } from './store';
import './prefs.css';

// The shell imports every manifest eagerly, so this is where saved preferences are applied and synced.
initPrefs();
startPrefsSync();

const ENTRIES = [
  { id: 'prefs-appearance', title: 'נראות ונגישות', subtitle: 'ערכת נושא, גודל טקסט, ניגודיות ועוד', to: '/me/appearance', keywords: ['נגישות', 'ערכת נושא', 'כהה', 'בהיר', 'גודל טקסט', 'ניגודיות', 'accessibility', 'dark mode', 'theme'] },
  { id: 'prefs-statement', title: 'הצהרת נגישות', subtitle: 'מה קיים, איך בודקים ואיך מדווחים על מחסום', to: '/accessibility', keywords: ['נגישות', 'הצהרה', 'WCAG', 'accessibility statement'] },
];

const manifest: FeatureManifest = {
  id: 'prefs',
  routes: [
    { path: '/me/appearance', area: 'me', title: 'נראות ונגישות', component: lazy(() => import('./AppearancePage')) },
    { path: '/accessibility', area: null, title: 'הצהרת נגישות', component: lazy(() => import('./AccessibilityStatement')) },
  ],
  search: [
    {
      id: 'prefs',
      group: 'הגדרות',
      order: 90,
      search: (q) => ENTRIES.filter((e) => matchScore(q, e.title, e.subtitle, ...e.keywords) > 0).slice(0, 3),
    },
  ],
  slots: { appearance: AppearanceMenu },
  overlay: PrefsHost,
};
export default manifest;
