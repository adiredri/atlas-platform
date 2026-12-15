import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';

const manifest: FeatureManifest = {
  id: 'sql',
  routes: [{ path: '/sql', area: 'sql', title: 'אקדמיית SQL', component: lazy(() => import('./SqlAcademyPage')) }],
};
export default manifest;
