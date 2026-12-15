import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';

// The proof that the content contract works end to end: manifest.json -> a lesson chunk -> rendered page.
// WS-E replaces this with the real lesson page; until then it is the reference for how to read content.
const manifest: FeatureManifest = {
  id: 'content-lab',
  routes: [{ path: '/lab/content', area: null, title: 'מעבדה: חוזה התוכן', component: lazy(() => import('./ContentLab')) }],
};
export default manifest;
