import { lazy, createElement } from 'react';
import type { FeatureManifest } from '@/app/features';
import { Network } from 'lucide-react';
import { rank } from '@/ui';
import { peekOrg } from './data';

const orgCrumb = { label: 'עולם הארגון', to: '/org' };
const sub = (label: string, to?: string) => ({ label, ...(to ? { to } : {}) });

const manifest: FeatureManifest = {
  id: 'org',
  routes: [
    { path: '/org', area: 'org', title: 'תרשים הארגון', component: lazy(() => import('./OrgChartPage')) },
    {
      path: '/org/role/:id',
      area: 'org',
      title: (p) => `תפקיד ${p.id ?? ''}`,
      crumbs: (p) => [orgCrumb, sub('תפקידים'), sub(p.id ?? '')],
      component: lazy(() => import('./RolePage')),
    },
    { path: '/org/journey', area: 'org', title: 'מסע של בקשה', crumbs: () => [orgCrumb, sub('מסע של בקשה')], component: lazy(() => import('./JourneyPage')) },
    {
      path: '/org/meetings',
      area: 'org',
      title: 'סוגי פגישות',
      crumbs: () => [orgCrumb, sub('פגישות')],
      component: lazy(() => import('./MeetingsPage').then((m) => ({ default: m.MeetingsPage }))),
    },
    {
      path: '/org/meeting/:id',
      area: 'org',
      title: (p) => `פגישה ${p.id ?? ''}`,
      crumbs: (p) => [orgCrumb, sub('פגישות', '/org/meetings'), sub(p.id ?? '')],
      component: lazy(() => import('./MeetingsPage').then((m) => ({ default: m.MeetingPage }))),
    },
    {
      path: '/org/documents',
      area: 'org',
      title: 'סוגי מסמכים',
      crumbs: () => [orgCrumb, sub('מסמכים')],
      component: lazy(() => import('./DocumentsPage').then((m) => ({ default: m.DocumentsPage }))),
    },
    {
      path: '/org/document/:id',
      area: 'org',
      title: (p) => `מסמך ${p.id ?? ''}`,
      crumbs: (p) => [orgCrumb, sub('מסמכים', '/org/documents'), sub(p.id ?? '')],
      component: lazy(() => import('./DocumentsPage').then((m) => ({ default: m.DocumentPage }))),
    },
    { path: '/org/templates', area: 'org', title: 'תבניות למסמכים', crumbs: () => [orgCrumb, sub('תבניות')], component: lazy(() => import('./TemplatesPage')) },
    { path: '/org/english', area: 'org', title: 'אנגלית עסקית', crumbs: () => [orgCrumb, sub('אנגלית עסקית')], component: lazy(() => import('./EnglishPage')) },
  ],
  search: [
    {
      id: 'org',
      group: 'עולם הארגון',
      order: 25,
      search: async (q) => {
        const org = peekOrg();
        if (!org) return [];
        const icon = createElement(Network);
        const people = rank(org.people, q, (p) => [p.name_he, org.roles.get(p.role)?.he, org.roles.get(p.role)?.en]).map((p) => ({
          id: `person-${p.id}`,
          title: p.name_he,
          subtitle: org.roles.get(p.role)?.he,
          to: `/org/role/${p.role}`,
          icon,
        }));
        const roles = rank([...org.roles.values()], q, (r) => [r.he, r.en, r.summary]).map((r) => ({ id: `role-${r.slug}`, title: r.he, subtitle: r.summary, to: `/org/role/${r.slug}`, icon }));
        const meetings = rank(org.meetings, q, (m) => [m.he, m.en, m.purpose]).map((m) => ({ id: `meeting-${m.slug}`, title: m.he, subtitle: m.purpose, to: `/org/meeting/${m.slug}`, icon }));
        const docs = rank(org.documents, q, (d) => [d.he, d.en, d.what]).map((d) => ({ id: `doc-${d.slug}`, title: d.he, subtitle: d.what, to: `/org/document/${d.slug}`, icon }));
        return [...roles, ...people, ...meetings, ...docs].slice(0, 8);
      },
    },
  ],
};
export default manifest;
