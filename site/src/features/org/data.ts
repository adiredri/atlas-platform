import { useEffect, useState } from 'react';
import { content } from '@/content/client';
import type { Division, DocumentType, Journey, Meeting, OrgData, OrgItem, Person, RoleCard, Template } from './types';

/** Groups the flat `org` area by kind and builds the lookups the pages need. */
export function indexOrg(items: OrgItem[]): OrgData {
  const divisions = items.filter((i): i is Division => i.kind === 'division').sort((a, b) => a.order - b.order);
  // the build prefixes every item id with its kind (`person:adir`); the pages and `reports_to` use the plain slug
  const people = items
    .filter((i): i is Person => i.kind === 'person')
    .map((p) => ({ ...p, id: p.slug }))
    .sort((a, b) => a.order - b.order);
  return {
    divisions,
    divisionById: new Map(divisions.map((d) => [d.slug, d])),
    roles: new Map(items.filter((i): i is RoleCard => i.kind === 'role').map((r) => [r.slug, r])),
    people,
    personById: new Map(people.map((p) => [p.slug, p])),
    // `documents` and `repo` are optional in the content schema, so a meeting file may lack them
    meetings: items.filter((i): i is Meeting => i.kind === 'meeting').map((m) => ({ ...m, documents: m.documents ?? [], repo: m.repo ?? null })),
    documents: items.filter((i): i is DocumentType => i.kind === 'document'),
    journey: items.find((i): i is Journey => i.kind === 'journey'),
  };
}

let orgCache: Promise<OrgData> | undefined;
let orgLoaded: OrgData | undefined;
/** The org data when it is already in memory, otherwise undefined and a background load starts. Used by the palette so a slow fetch never blocks the other groups. */
export function peekOrg(): OrgData | undefined {
  if (!orgLoaded) void loadOrg().then((o) => (orgLoaded = o)).catch(() => undefined);
  return orgLoaded;
}
/** Loads the org area once per session. */
export function loadOrg(): Promise<OrgData> {
  orgCache ??= content.all<OrgItem>('org').then(indexOrg);
  orgCache.catch(() => (orgCache = undefined));
  return orgCache;
}

export type Loaded<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T };

function useLoaded<T>(load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ status: 'ready', data }),
      () => live && setState({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [load]);
  return state;
}

export const useOrg = (): Loaded<OrgData> => useLoaded(loadOrg);

const loadTemplates = () => content.all<Template>('templates');
export const useTemplates = (): Loaded<Template[]> => useLoaded(loadTemplates);

export function useEnglish<T extends { id: string }>(id: string): Loaded<T> {
  const [load] = useState(() => () => content.item<T>('english', id).then((x) => (x ? x : Promise.reject(new Error(`english/${id}`)))));
  return useLoaded(load);
}
