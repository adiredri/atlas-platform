import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';

const manifest: FeatureManifest = {
  id: 'home',
  routes: [{ path: '/', area: 'home', title: 'בית', component: lazy(() => import('./HomePage')) }],
};
export default manifest;
