import type { SearchProvider } from '@/ui';
import { rank } from '@/ui';
import { AREAS } from './areas';

/** The built-in palette group: the areas of the site. Content providers come from the feature manifests. */
export const navProvider: SearchProvider = {
  id: 'nav',
  group: 'אזורים',
  order: 0,
  search(query) {
    const items = AREAS.map((a) => ({
      id: `area-${a.id}`,
      title: a.label,
      subtitle: a.blurb,
      to: a.path,
      keywords: [a.id],
      icon: a.icon,
    }));
    return query.trim() ? rank(items, query, (i) => [i.title, i.subtitle, ...(i.keywords ?? [])]) : items;
  },
};
