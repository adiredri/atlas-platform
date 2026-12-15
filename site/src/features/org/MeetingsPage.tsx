import { ArrowRight, ExternalLink } from 'lucide-react';
import { AppLink, Badge, Callout, CardShell, IsoNode, Ltr } from '@/ui';
import { NotFound, OrgPage, Section } from './OrgFrame';
import { SpeakButton } from './speech';
import type { Params } from '@/app/router';

export function MeetingsPage() {
  return (
    <OrgPage title="סוגי פגישות" lead="כל פגישה: למה היא קיימת, מי משתתף, איך מנהלים אותה, מה מביאים, וביטויים באנגלית שאפשר להשתמש בהם.">
      {(org) => (
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {org.meetings.map((m) => (
            <li key={m.slug} className="flex">
              <CardShell to={`/org/meeting/${m.slug}`} className="w-full">
                <h2 className="text-md font-semibold"><IsoNode>{m.he}</IsoNode></h2>
                <p className="text-sm text-t2"><Ltr>{m.en}</Ltr></p>
                <p className="text-sm"><IsoNode>{m.purpose}</IsoNode></p>
                <p className="mt-auto flex gap-1.5"><Badge><IsoNode>{m.minutes}</IsoNode></Badge></p>
              </CardShell>
            </li>
          ))}
        </ul>
      )}
    </OrgPage>
  );
}

export function MeetingPage({ params }: { params: Params }) {
  return (
    <OrgPage title="פגישה">
      {(org) => {
        const m = org.meetings.find((x) => x.slug === params.id);
        if (!m) return <NotFound what="את הפגישה" />;
        const List = ({ items }: { items: string[] }) => (
          <ul className="m-0 grid list-disc gap-1 ps-5 text-sm">
            {items.map((i) => (
              <li key={i}><IsoNode>{i}</IsoNode></li>
            ))}
          </ul>
        );
        return (
          <article className="grid min-w-0 gap-5">
            <div className="grid gap-1">
              <h2 className="text-xl font-semibold"><IsoNode>{m.he}</IsoNode> · <Ltr>{m.en}</Ltr></h2>
              <p className="text-md"><IsoNode>{m.purpose}</IsoNode></p>
              <p className="flex flex-wrap gap-1.5 text-sm text-t2">
                <Badge><IsoNode>{m.minutes}</IsoNode></Badge>
                <span><IsoNode>{`משתתפים: ${m.participants}`}</IsoNode></span>
              </p>
            </div>
            <Section id="bring" title="מה מביאים"><List items={m.bring} /></Section>
            <Section id="run" title="איך מנהלים">
              <ol className="m-0 grid list-decimal gap-1 ps-5 text-sm">
                {m.how_to_run.map((i) => (
                  <li key={i}><IsoNode>{i}</IsoNode></li>
                ))}
              </ol>
            </Section>
            <Section id="phrases" title="ביטויים באנגלית" hint="אפשר להשמיע כל ביטוי, אם הדפדפן תומך בהקראה.">
              <ul className="m-0 grid list-none gap-2 p-0">
                {m.phrases.map((p) => (
                  <li key={p.phrase} className="flex items-center justify-between gap-2 rounded-md border border-bd bg-s1 p-2.5">
                    <span className="grid gap-0.5 text-sm">
                      <Ltr className="font-semibold">{p.phrase}</Ltr>
                      <span className="text-t2"><IsoNode>{p.he}</IsoNode></span>
                    </span>
                    <SpeakButton text={p.phrase} />
                  </li>
                ))}
              </ul>
            </Section>
            <Section id="pitfalls" title="מלכודות נפוצות"><List items={m.pitfalls} /></Section>
            <Callout kind="tip" title="הזווית של הדאטה"><IsoNode>{m.data_angle}</IsoNode></Callout>
            {m.documents.length > 0 && (
              <Section id="docs" title="מסמכים קשורים">
                <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                  {m.documents.map((d) => (
                    <li key={d}>
                      <AppLink to={`/org/document/${d}`} className="inline-flex min-h-ctl-sm items-center rounded-full border border-bd bg-s1 px-3 text-sm text-t1 no-underline hover:bg-s2">
                        <IsoNode>{org.documents.find((x) => x.slug === d)?.he ?? d}</IsoNode>
                      </AppLink>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            {m.repo && (
              <a href={m.repo.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-pri-ink">
                <Ltr mono className="text-sm">{m.repo.path}</Ltr> <ExternalLink aria-hidden="true" className="size-3.5" />
                <span className="sr-only">(נפתח ב־GitHub)</span>
              </a>
            )}
            <AppLink to="/org/meetings" className="inline-flex items-center gap-1 text-sm text-pri-ink">
              <ArrowRight aria-hidden="true" className="size-4" /> לכל סוגי הפגישות
            </AppLink>
          </article>
        );
      }}
    </OrgPage>
  );
}
