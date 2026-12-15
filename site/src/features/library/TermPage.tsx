import { useState } from 'react';
import { ArrowRight, BookOpen, TriangleAlert } from 'lucide-react';
import { AppLink, Badge, Button, Chip, EmptyState, IsoNode, Ltr, SkeletonBlock, ToolLogo } from '@/ui';
import { LessonHtml } from '@/content/LessonHtml';
import '@/features/lesson/prose.css';
import './library.css';
import { loadDomains, loadEntry, loadGlossary, loadLessonTitles, loadTerm } from './data';
import { useIcons } from './icons';
import { entryDomain, hasLogo, KIND_LABEL, TIER_LABEL } from './model';
import { useAsync } from './useAsync';
import type { GlossaryTerm } from './types';

const backToLibrary = (
  <AppLink to="/library" className="inline-flex items-center gap-1 font-semibold">
    <ArrowRight aria-hidden="true" className="size-4" />
    חזרה למילון
  </AppLink>
);

/** One glossary entry: the definition, the extended entry when there is one, related entries and the lessons that teach it. */
export default function TermPage({ params }: { params: Record<string, string | undefined> }) {
  const id = params.id ?? '';
  const [tick, setTick] = useState(0);
  const load = useAsync(`term:${id}:${tick}`, async () => {
    const term = (await loadTerm(id)) ?? null;
    return { term, domains: await loadDomains() };
  });
  const icons = useIcons();

  if (load.status === 'loading') return <SkeletonBlock lines={6} className="py-6" onRetry={() => setTick((n) => n + 1)} />;
  if (load.status === 'failed')
    return <EmptyState icon={<TriangleAlert />} title="לא הצלחנו לטעון את הערך" hint="בדקו את החיבור ונסו שוב." action={<Button onClick={() => setTick((n) => n + 1)}>נסה שוב</Button>} />;
  const { term: t, domains } = load.value;
  if (!t)
    return (
      <EmptyState
        icon={<BookOpen />}
        title="הערך הזה לא נמצא במילון"
        hint="אולי הוא עדיין לא נכתב. אפשר לרשום אותו במחברת הפערים."
        action={backToLibrary}
      />
    );

  const dom = entryDomain(t, domains);
  const doms = t.domains.map((d) => domains.find((x) => x.id === d)).filter((d) => d !== undefined);
  const logo = hasLogo(t);
  return (
    <article className="mx-auto grid min-w-0 max-w-prose grid-cols-[minmax(0,1fr)] gap-5 pb-8">
      <nav aria-label="ניווט">{backToLibrary}</nav>
      <header className="grid gap-3">
        <div className="flex items-center gap-3">
          {logo && <ToolLogo name={t.en} icon={t.icon ? icons[t.icon] : undefined} />}
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold leading-snug lg:text-3xl"><IsoNode>{t.he}</IsoNode></h1>
            <Ltr as="div" className="block font-latin text-md text-t2">{t.en}</Ltr>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {doms.map((d, i) => (
            <AppLink key={d.id} to={`/library?d=${d.id}`} className="no-underline">
              <Chip domain={i === 0 ? dom.ui : undefined}>{d.he}</Chip>
            </AppLink>
          ))}
          <Badge>{KIND_LABEL[t.kind]}</Badge>
          <Badge>{TIER_LABEL[t.tier]}</Badge>
          {t.in_project && <Badge tone="ok">בפרויקט</Badge>}
          {t.used_by_site && <Badge tone="vio">באתר</Badge>}
        </div>
        <p className="text-lg leading-relaxed"><IsoNode>{t.short}</IsoNode></p>
        {t.aliases.length > 0 && (
          <p className="text-sm text-t2">
            נקרא גם: <IsoNode>{t.aliases.join(' · ')}</IsoNode>
          </p>
        )}
      </header>

      {(t.has_long || t.long) && <Extended id={t.id} />}
      <Related term={t} />
      <Lessons term={t} />
    </article>
  );
}

function Extended({ id }: { id: string }) {
  const entry = useAsync(`entry:${id}`, () => loadEntry(id));
  if (entry.status === 'loading') return <SkeletonBlock lines={5} />;
  if (entry.status === 'failed' || !entry.value) return <p className="text-t2">לא הצלחנו לטעון את הערך המורחב.</p>;
  return <LessonHtml html={entry.value.html} className="atlas-prose library-entry" />;
}

function Related({ term }: { term: GlossaryTerm }) {
  const all = useAsync('glossary', loadGlossary);
  const see = term.see ?? [];
  if (see.length === 0 || all.status !== 'ready') return null;
  const byId = new Map(all.value.map((x) => [x.id, x] as const));
  const items = see.map((s) => byId.get(s)).filter((x) => x !== undefined);
  return (
    <section aria-labelledby="see-h" className="grid gap-2">
      <h2 id="see-h" className="text-lg font-semibold">ראו גם</h2>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {items.map((x) => (
          <li key={x.id}>
            <AppLink to={`/term/${x.id}`} className="inline-flex min-h-touch items-center rounded-full border border-bd bg-s1 px-3 text-sm font-semibold no-underline lg:min-h-ctl-sm">
              <IsoNode>{x.he}</IsoNode>
            </AppLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Lessons({ term }: { term: GlossaryTerm }) {
  const titles = useAsync('lesson-titles', loadLessonTitles);
  const ids = term.lessons ?? [];
  if (ids.length === 0) return null;
  return (
    <section aria-labelledby="lessons-h" className="grid gap-2">
      <h2 id="lessons-h" className="text-lg font-semibold">מופיע בשיעורים</h2>
      <ul className="m-0 grid list-none gap-1.5 p-0">
        {ids.map((l) => (
          <li key={l}>
            <AppLink to={`/lesson/${l}`} className="font-semibold">
              <IsoNode>{(titles.status === 'ready' && titles.value.get(l)) || l}</IsoNode>
            </AppLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
