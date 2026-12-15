import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';

const manifest: FeatureManifest = {
  id: 'python',
  routes: [{ path: '/python', area: 'python', title: 'אקדמיית Python', component: lazy(() => import('./PythonAcademyPage')) }],
};
export default manifest;
