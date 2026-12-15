import { matchPath } from 'react-router';
import type { ComponentType, LazyExoticComponent } from 'react';
import type { Crumb } from '@/ui';

/*
  Path routes (`/lesson/m05-l3`, `/term/orchestration`, `/ui`). Vercel rewrites every path to
  index.html (see vercel.json) and React Router takes over in the browser.
  Each feature folder declares its routes in its manifest; there is no central routes file.
*/

export type Params = Record<string, string | undefined>;

export interface RouteDef {
  /** a React Router path pattern, e.g. `/ui` or `/lesson/:id` */
  path: string;
  /** the nav area that should look active on this page (null for none) */
  area: string | null;
  title: string | ((params: Params) => string);
  crumbs?: (params: Params) => Crumb[];
  component: LazyExoticComponent<ComponentType<{ params: Params }>>;
}

export interface Matched {
  def: RouteDef;
  params: Params;
}

/** Strips a trailing slash (except for "/") so `/ui/` and `/ui` are the same page. */
export function normalizePath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/** Static routes win over parameterised ones, so `/lesson/new` beats `/lesson/:id`. */
export function matchRoute(pathname: string, defs: RouteDef[]): Matched | null {
  const p = normalizePath(pathname);
  const sorted = [...defs].sort((a, b) => Number(a.path.includes(':') || a.path.includes('*')) - Number(b.path.includes(':') || b.path.includes('*')));
  for (const def of sorted) {
    const m = matchPath({ path: def.path, end: true }, p);
    if (m) return { def, params: m.params as Params };
  }
  return null;
}

export function resolveTitle(m: Matched): string {
  return typeof m.def.title === 'function' ? m.def.title(m.params) : m.def.title;
}
