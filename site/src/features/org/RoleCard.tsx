import { ArrowUpLeft, BookOpen, Users } from 'lucide-react';
import { AppLink, Badge, Callout, Chip, IsoNode, Ltr, cn } from '@/ui';
import { Avatar } from './Avatar';
import { divisionDomain } from './lib';
import type { Division, OrgData, Person, RoleCard } from './types';

const H = ({ children }: { children: string }) => <h3 className="text-md font-semibold"><IsoNode>{children}</IsoNode></h3>;

/** What a role does: the card that is the same on the org chart panel and on the role page. */
export function RoleBody({ role, org, className }: { role: RoleCard; org: OrgData; className?: string }) {
  return (
    <div className={cn('grid min-w-0 gap-4', className)}>
      <p className="text-md"><IsoNode>{role.summary}</IsoNode></p>

      <section className="grid gap-1.5" aria-label="יום בחיי התפקיד">
        <H>יום בחיי התפקיד</H>
        <ul className="m-0 grid list-disc gap-1 ps-5 text-sm">
          {role.day.map((d) => (
            <li key={d}><IsoNode>{d}</IsoNode></li>
          ))}
        </ul>
      </section>

      <section className="grid gap-1.5" aria-label="כלים">
        <H>כלים</H>
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {role.tools.map((t) => (
            <li key={t}><Badge><IsoNode>{t}</IsoNode></Badge></li>
          ))}
        </ul>
      </section>

      <section className="grid gap-1.5" aria-label="עובד עם">
        <H>עובד עם</H>
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {role.works_with.map((w) => {
            const other = org.roles.get(w);
            return (
              <li key={w}>
                <AppLink to={`/org/role/${w}`} className="inline-flex min-h-ctl-sm items-center rounded-full border border-bd bg-s1 px-3 text-sm text-t1 no-underline hover:bg-s2">
                  <IsoNode>{other?.he ?? w}</IsoNode>
                </AppLink>
              </li>
            );
          })}
        </ul>
      </section>

      <Callout kind="tip" title="איפה הדאטה פוגש אותם">
        <IsoNode>{role.data_meets}</IsoNode>
      </Callout>

      <section className="grid gap-1.5" aria-label="נקודות חיכוך">
        <H>נקודות חיכוך נפוצות</H>
        <ul className="m-0 grid list-disc gap-1 ps-5 text-sm">
          {role.conflicts.map((c) => (
            <li key={c}><IsoNode>{c}</IsoNode></li>
          ))}
        </ul>
      </section>

      {role.insurance && (
        <section className="grid gap-1.5" aria-label="בחברת ביטוח">
          <H>בחברת ביטוח</H>
          <p className="text-sm"><IsoNode>{role.insurance}</IsoNode></p>
        </section>
      )}

      <section className="grid gap-1.5" aria-label="שאלות ראיון">
        <H>שאלות שאפשר לקבל בראיון</H>
        <ul className="m-0 grid list-none gap-2 p-0">
          {role.questions.map((q) => (
            <li key={q.q}>
              <details className="rounded-md border border-bd bg-s1 p-2.5">
                <summary className="cursor-pointer text-sm font-semibold"><IsoNode>{q.q}</IsoNode></summary>
                <p className="mt-1.5 text-sm text-t2"><IsoNode>{q.hint}</IsoNode></p>
              </details>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap gap-3 text-sm">
        {role.term && (
          <AppLink to={`/term/${role.term}`} className="inline-flex items-center gap-1 text-pri-ink">
            <BookOpen aria-hidden="true" className="size-4" /> המונח במילון
          </AppLink>
        )}
        {role.repo_hint && (
          <span className="text-t2">
            בריפו: <Ltr mono className="text-sm">{role.repo_hint}</Ltr>
          </span>
        )}
      </div>
    </div>
  );
}

/** The side panel (desktop) or sheet (phone) for one person on the chart. */
export function PersonDetails({ person, org, onSelect }: { person: Person; org: OrgData; onSelect: (id: string) => void }) {
  const role = org.roles.get(person.role);
  const division: Division | undefined = role ? org.divisionById.get(role.division) : undefined;
  const boss = person.reports_to ? org.personById.get(person.reports_to) : undefined;
  const reports = org.people.filter((p) => p.reports_to === person.id);
  const dotted = (person.dotted_to ?? []).map((id) => org.personById.get(id)).filter((p): p is Person => Boolean(p));
  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex items-center gap-3">
        <Avatar person={person} division={role?.division ?? 'exec'} size="lg" />
        <div className="grid min-w-0 gap-1">
          <p className="text-lg font-semibold leading-snug"><IsoNode>{person.name_he}</IsoNode></p>
          <p className="text-sm text-t2">
            <IsoNode>{role?.he ?? person.role}</IsoNode>
            {role && <> · <Ltr>{role.en}</Ltr></>}
          </p>
          {division && <Chip domain={divisionDomain(division.slug)}>{division.he}</Chip>}
        </div>
      </div>
      <p className="text-sm"><IsoNode>{person.bio_he}</IsoNode></p>
      {person.learner && <Callout kind="tip" title="זה אתה">בקורס אתה המנכ"ל, רק לחוויה. מכאן אפשר לראות איך כל תפקיד מסתכל על המספרים שאתה מקבל.</Callout>}

      {(boss || reports.length > 0 || dotted.length > 0) && (
        <section className="grid gap-2" aria-label="קשרי דיווח">
          {boss && (
            <p className="flex flex-wrap items-center gap-1.5 text-sm">
              <ArrowUpLeft aria-hidden="true" className="size-4 text-t2" /> מדווח ל:
              <PersonLink person={boss} org={org} onSelect={onSelect} />
            </p>
          )}
          {dotted.length > 0 && (
            <p className="flex flex-wrap items-center gap-1.5 text-sm">
              קו מקווקו אל:
              {dotted.map((d) => (
                <PersonLink key={d.id} person={d} org={org} onSelect={onSelect} />
              ))}
            </p>
          )}
          {reports.length > 0 && (
            <div className="grid gap-1.5 text-sm">
              <p className="flex items-center gap-1.5"><Users aria-hidden="true" className="size-4 text-t2" /> כפיפים ישירים ({reports.length}):</p>
              <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                {reports.map((r) => (
                  <li key={r.id}><PersonLink person={r} org={org} onSelect={onSelect} /></li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {role && <RoleBody role={role} org={org} />}
      {role && (
        <AppLink to={`/org/role/${role.slug}`} className="text-sm text-pri-ink">
          לדף התפקיד המלא
        </AppLink>
      )}
    </div>
  );
}

function PersonLink({ person, org, onSelect }: { person: Person; org: OrgData; onSelect: (id: string) => void }) {
  const role = org.roles.get(person.role);
  return (
    <button type="button" onClick={() => onSelect(person.id)} className="inline-flex min-h-ctl-sm items-center rounded-full border border-bd bg-s1 px-3 text-sm text-t1 hover:bg-s2">
      <IsoNode>{`${person.name_he}${role ? `, ${role.he}` : ''}`}</IsoNode>
    </button>
  );
}
