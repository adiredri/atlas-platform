import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/** Interactive "play with it" widgets, by the `widget:` id in a lesson's front matter. */
export const WIDGETS: Record<string, LazyExoticComponent<ComponentType>> = {
  'scd2-time-machine': lazy(() => import('./scd2-time-machine')),
  'watermark-replay': lazy(() => import('./watermark-replay')),
  'dq-tolerance': lazy(() => import('./dq-tolerance')),
};
