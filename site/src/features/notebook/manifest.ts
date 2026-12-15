import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';
import { matchScore } from '@/ui';
import GapOverlay from './GapOverlay';
import { logSearchMiss, startNotebookSync } from './store';

// The shell imports every manifest eagerly, so this is where the notebook starts following the session.
startNotebookSync();

const manifest: FeatureManifest = {
  id: 'notebook',
  routes: [
    { path: '/me/notebook', area: 'me', title: 'המחברת שלי', component: lazy(() => import('./NotebookPage')) },
    { path: '/admin/gaps', area: 'me', title: 'תיבת מנהל: מחברת חסרים', component: lazy(() => import('./AdminInbox')) },
  ],
  search: [
    {
      id: 'notebook',
      group: 'המחברת שלי',
      order: 95,
      search: (q) => {
        const out = [];
        if (matchScore(q, 'המחברת שלי', 'מחברת חסרים', 'notebook', 'חסר לי') > 0) {
          out.push({ id: 'nb-open', title: 'המחברת שלי', subtitle: 'מה שחסר לך: מונחים, נושאים והסברים', to: '/me/notebook' });
        }
        return out;
      },
    },
  ],
  onSearchMiss: logSearchMiss,
  overlay: GapOverlay,
};
export default manifest;
