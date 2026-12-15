import type { ReactNode } from 'react';
import { BookOpen, Boxes, ChartNoAxesColumn, Database, FileCode2, House, Map as MapIcon, Mic, Network, Sparkles, Target, UserRound } from 'lucide-react';
import type { Domain, NavItem } from '@/ui';

/** The 11 areas of the site. 9 are in the desktop sidebar, 5 in the phone tab bar. */
export interface Area {
  id: string;
  /** the site path of the area's landing page */
  path: string;
  label: string;
  icon: ReactNode;
  blurb: string;
  domain: Domain;
  sidebar: boolean;
  /** a different, shorter label in the phone tab bar */
  tab?: { label: string; order: number };
}

export const AREAS: Area[] = [
  { id: 'home', path: '/', label: 'בית', icon: <House />, blurb: 'ממשיכים מאיפה שעצרת', domain: 'foundations', sidebar: true, tab: { label: 'בית', order: 1 } },
  { id: 'path', path: '/path', label: 'מסלול', icon: <MapIcon />, blurb: 'מודול יסודות ועוד 18 מודולים, מ-BI אל הנדסת נתונים', domain: 'foundations', sidebar: true, tab: { label: 'מסלול', order: 2 } },
  { id: 'sql', path: '/sql', label: 'SQL', icon: <Database />, blurb: 'שש רמות, מ-SELECT ועד חלונות ו-MERGE', domain: 'serving', sidebar: true },
  { id: 'python', path: '/python', label: 'Python', icon: <FileCode2 />, blurb: 'שפה, ספריות נתונים ותרגול הנדסי', domain: 'processing', sidebar: true },
  { id: 'arena', path: '/arena', label: 'זירה', icon: <Target />, blurb: 'מאות בעיות עם הרצה בדפדפן', domain: 'ingestion', sidebar: true, tab: { label: 'זירה', order: 3 } },
  { id: 'hub', path: '/hub', label: 'הפרויקט', icon: <Boxes />, blurb: 'הטבלאות, המשימות וההחלטות של פרויקט העמלות', domain: 'storage', sidebar: true },
  { id: 'org', path: '/org', label: 'ארגון ועסקים', icon: <Network />, blurb: 'מי עושה מה בחברה, פגישות, מסמכים ואנגלית עסקית', domain: 'cross', sidebar: true },
  { id: 'library', path: '/library', label: 'מילון וספרייה', icon: <BookOpen />, blurb: 'כ-600 מונחים וכ-150 כלים, בעברית ובאנגלית', domain: 'cross', sidebar: true, tab: { label: 'מילון', order: 4 } },
  { id: 'interview', path: '/interview', label: 'ראיונות', icon: <Mic />, blurb: 'שאלות, תשובות לדוגמה וראיון מדומה', domain: 'generation', sidebar: true },
  { id: 'progress', path: '/progress', label: 'ההתקדמות שלי', icon: <ChartNoAxesColumn />, blurb: 'קריאוּת הפרויקט, שליטה במיומנויות ומוכנות לתפקיד', domain: 'serving', sidebar: false, tab: { label: 'אני', order: 5 } },
  { id: 'tutor', path: '/tutor', label: 'המורה', icon: <Sparkles />, blurb: 'Claude שמסביר ומרמז, בלי לתת את הפתרון', domain: 'cross', sidebar: false },
];

export const AREA_BY_ID = new Map(AREAS.map((a) => [a.id, a]));
export const AREA_BY_PATH = new Map(AREAS.map((a) => [a.path, a]));

export const SIDEBAR_ITEMS: NavItem[] = AREAS.filter((a) => a.sidebar).map((a) => ({ id: a.id, label: a.label, icon: a.icon, to: a.path }));

/**
 * The phone tab bar. The last tab, "אני", opens the account page (/me), which the accounts workstream builds;
 * "progress" stays a sidebar-less area reachable from there and from the home page.
 */
export const TAB_ITEMS: NavItem[] = [
  ...AREAS.filter((a) => a.tab && a.id !== 'progress')
    .sort((a, b) => (a.tab?.order ?? 0) - (b.tab?.order ?? 0))
    .map((a) => ({ id: a.id, label: a.tab?.label ?? a.label, icon: a.icon, to: a.path })),
  { id: 'me', label: 'אני', icon: <UserRound />, to: '/me' },
];

/** Pages reserved for the accounts workstream. Until it ships them, they show an "under construction" page. */
export const RESERVED_PAGES: Record<string, { label: string; area: string; blurb: string }> = {
  '/login': { label: 'התחברות', area: 'me', blurb: 'כניסה עם שם משתמש וסיסמה.' },
  '/signup': { label: 'הרשמה', area: 'me', blurb: 'פתיחת חשבון עם קוד הזמנה.' },
  '/me': { label: 'אני', area: 'me', blurb: 'הפרופיל, ההתקדמות והחברים שלך.' },
};
