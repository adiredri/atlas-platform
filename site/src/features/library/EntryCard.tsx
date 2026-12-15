import { Badge, CardShell, Chip, IsoNode, Ltr, ToolLogo, type ToolIcon } from '@/ui';
import { cn } from '@/ui/cn';
import { entryDomain, hasLogo, KIND_LABEL, TIER_LABEL } from './model';
import type { GlossaryDomain, GlossaryTerm } from './types';

export const termHref = (id: string) => `/term/${id}`;

/** "Same name in both languages" entries (Apache Spark) show the name once. */
const sameName = (t: GlossaryTerm) => t.he.trim().toLowerCase() === t.en.trim().toLowerCase();

function Marks({ t }: { t: GlossaryTerm }) {
  return (
    <>
      {t.in_project && <Badge tone="ok">בפרויקט</Badge>}
      {t.used_by_site && <Badge tone="vio">באתר</Badge>}
      {(t.has_long || t.long) && <Badge tone="brand">ערך מורחב</Badge>}
    </>
  );
}

/** A card in the grid view. Tools, languages and formats get a logo tile (or a monogram); terms and roles are text cards. */
export function EntryCard({ term: t, domains, icons }: { term: GlossaryTerm; domains: GlossaryDomain[]; icons: Record<string, ToolIcon> }) {
  const dom = entryDomain(t, domains);
  const logo = hasLogo(t);
  const icon = t.icon ? icons[t.icon] : undefined;
  return (
    <CardShell to={termHref(t.id)} strip={dom.ui} className="h-full">
      <div className="flex items-start gap-3">
        {logo && <ToolLogo name={t.en} icon={icon} />}
        <div className="min-w-0 flex-1">
          <h3 className="text-md font-semibold leading-snug">
            {logo ? <Ltr className="font-latin">{t.en}</Ltr> : <IsoNode>{t.he}</IsoNode>}
          </h3>
          {!sameName(t) && (logo ? <div className="truncate text-sm text-t2"><IsoNode>{t.he}</IsoNode></div> : <Ltr as="div" className="block font-latin text-sm text-t2">{t.en}</Ltr>)}
        </div>
      </div>
      <p className="line-clamp-2 text-sm text-t2">
        <IsoNode>{t.short}</IsoNode>
      </p>
      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
        {dom.label && <Chip domain={dom.ui}>{dom.label}</Chip>}
        {t.kind !== 'term' && <Badge>{KIND_LABEL[t.kind]}</Badge>}
        <Marks t={t} />
      </div>
    </CardShell>
  );
}

/** A row in the compact list view. */
export function EntryRow({ term: t, domains, icons }: { term: GlossaryTerm; domains: GlossaryDomain[]; icons: Record<string, ToolIcon> }) {
  const dom = entryDomain(t, domains);
  const icon = t.icon ? icons[t.icon] : undefined;
  return (
    <CardShell to={termHref(t.id)} className={cn('flex-row items-center gap-3 rounded-md p-2.5 lg:p-3')}>
      <ToolLogo name={t.en} icon={icon} className="size-9" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {hasLogo(t) ? <Ltr className="font-latin font-semibold">{t.en}</Ltr> : <span className="font-semibold"><IsoNode>{t.he}</IsoNode></span>}
          {!sameName(t) &&
            (hasLogo(t) ? <span className="text-sm text-t2"><IsoNode>{t.he}</IsoNode></span> : <Ltr className="font-latin text-sm text-t2">{t.en}</Ltr>)}
        </div>
        <p className="line-clamp-1 text-sm text-t2"><IsoNode>{t.short}</IsoNode></p>
      </div>
      <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
        {dom.label && <Chip domain={dom.ui}>{dom.label}</Chip>}
        <Badge>{TIER_LABEL[t.tier]}</Badge>
        {t.in_project && <Badge tone="ok">בפרויקט</Badge>}
      </div>
    </CardShell>
  );
}
