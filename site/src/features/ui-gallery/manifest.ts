import { lazy } from 'react';
import type { FeatureManifest } from '@/app/features';
import { Component } from 'lucide-react';
import { createElement } from 'react';

const manifest: FeatureManifest = {
  id: 'ui-gallery',
  routes: [{ path: '/ui', area: null, title: 'גלריית רכיבים', component: lazy(() => import('./UiGallery')) }],
  search: [
    {
      id: 'ui-gallery',
      group: 'כלים למפתחים',
      order: 90,
      search: (q) =>
        !q.trim() || 'ui גלריה רכיבים components design'.includes(q.trim().toLowerCase())
          ? [{ id: 'ui', title: 'גלריית הרכיבים', subtitle: 'כל רכיב בכל מצב, יום ולילה, טלפון ומחשב', to: '/ui', icon: createElement(Component) }]
          : [],
    },
  ],
};
export default manifest;
