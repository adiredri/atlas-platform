import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';
import { installProgressBridge, startStudyTimer } from './lib/bridge';
import { startResumeSync } from './lib/resume';

/*
  Progress, spaced repetition, weak spots and "continue where I left off".
    /progress            the three meters, role readiness, streak, weak spots, achievements
    /progress/review     Leitner review session
    /progress/weak       the top weak spots and a 10-question practice set
    /progress/journal    wrong answers and failed attempts
    /progress/notes      bookmarks and private notes

  The shell imports every manifest eagerly, so this is also where the three background parts start: the bridge that turns
  lesson activity into progress events, the study timer, and the sync of lesson and problem positions with the account.
*/
installProgressBridge();
startStudyTimer();
startResumeSync();

const crumbs = (label?: string) => () => [{ label: 'ההתקדמות שלי', to: '/progress' }, ...(label ? [{ label }] : [])];

const manifest: FeatureManifest = {
  id: 'progress',
  routes: [
    { path: '/progress', area: 'progress', title: 'ההתקדמות שלי', component: lazy(() => import('./ProgressPage')) },
    { path: '/progress/review', area: 'progress', title: 'חזרות מרווחות', crumbs: crumbs('חזרות'), component: lazy(() => import('./ReviewPage')) },
    { path: '/progress/weak', area: 'progress', title: 'נקודות חולשה', crumbs: crumbs('נקודות חולשה'), component: lazy(() => import('./WeakPage')) },
    { path: '/progress/journal', area: 'progress', title: 'יומן טעויות', crumbs: crumbs('יומן טעויות'), component: lazy(() => import('./JournalPage')) },
    { path: '/progress/notes', area: 'progress', title: 'סימניות והערות', crumbs: crumbs('סימניות והערות'), component: lazy(() => import('./NotesPage')) },
  ],
};
export default manifest;
