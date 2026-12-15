import { ArrowRight } from 'lucide-react';
import { AppLink, Chip, IsoNode, Ltr } from '@/ui';
import { NotFound, OrgPage } from './OrgFrame';
import { RoleBody } from './RoleCard';
import { Avatar } from './Avatar';
import { divisionDomain } from './lib';
import type { Params } from '@/app/router';

export default function RolePage({ params }: { params: Params }) {
  return (
    <OrgPage title="כרטיס תפקיד">
      {(org) => {
        const role = params.id ? org.roles.get(params.id) : undefined;
        if (!role) return <NotFound what="את התפקיד" />;
        const division = org.divisionById.get(role.division);
        const holders = org.people.filter((p) => p.role === role.slug);
        return (
          <article className="grid min-w-0 gap-4">
            <div className="grid gap-1.5">
              <h2 className="text-xl font-semibold">
                <IsoNode>{role.he}</IsoNode> · <Ltr>{role.en}</Ltr>
              </h2>
              {division && <Chip domain={divisionDomain(division.slug)}>{division.he}</Chip>}
            </div>
            {holders.length > 0 && (
              <ul className="m-0 flex list-none flex-wrap gap-3 p-0" aria-label="מי בתפקיד הזה">
                {holders.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 text-sm">
                    <Avatar person={p} division={role.division} size="sm" />
                    <IsoNode>{p.name_he}</IsoNode>
                  </li>
                ))}
              </ul>
            )}
            <RoleBody role={role} org={org} />
            <AppLink to="/org" className="inline-flex items-center gap-1 text-sm text-pri-ink">
              <ArrowRight aria-hidden="true" className="size-4" /> חזרה לתרשים הארגון
            </AppLink>
          </article>
        );
      }}
    </OrgPage>
  );
}
