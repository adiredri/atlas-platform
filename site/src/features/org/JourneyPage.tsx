import { AppLink, Callout, CardShell, IsoNode } from '@/ui';
import { OrgPage } from './OrgFrame';

export default function JourneyPage() {
  return (
    <OrgPage title="המסע של בקשה לדאטה" lead="בקשה פשוטה כמו למה העמלות ירדו ברבעון עוברת בארגון דרך שישה שלבים. בכל שלב יש תפקיד אחר שמחזיק את הכדור, ובכל שלב אפשר להיתקע.">
      {(org) => {
        const j = org.journey;
        if (!j) return null;
        return (
          <>
            <p className="max-w-prose text-md"><IsoNode>{j.intro}</IsoNode></p>
            <ol className="m-0 grid list-none gap-3 p-0">
              {j.steps.map((s, i) => {
                const meeting = s.meeting ? org.meetings.find((m) => m.slug === s.meeting) : undefined;
                const doc = s.document ? org.documents.find((d) => d.slug === s.document) : undefined;
                return (
                  <li key={s.title}>
                    <CardShell className="gap-3">
                      <h2 className="flex items-center gap-2 text-md font-semibold">
                        <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-pri-s text-sm text-pri-ink">{i + 1}</span>
                        <IsoNode>{s.title}</IsoNode>
                      </h2>
                      <p className="text-sm"><IsoNode>{s.text}</IsoNode></p>
                      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="תפקידים בשלב">
                        {s.roles.map((r) => (
                          <li key={r}>
                            <AppLink to={`/org/role/${r}`} className="inline-flex min-h-ctl-sm items-center rounded-full border border-bd bg-s1 px-3 text-sm text-t1 no-underline hover:bg-s2">
                              <IsoNode>{org.roles.get(r)?.he ?? r}</IsoNode>
                            </AppLink>
                          </li>
                        ))}
                      </ul>
                      {(meeting || doc) && (
                        <p className="flex flex-wrap gap-3 text-sm">
                          {meeting && <AppLink to={`/org/meeting/${meeting.slug}`} className="text-pri-ink">פגישה: <IsoNode>{meeting.he}</IsoNode></AppLink>}
                          {doc && <AppLink to={`/org/document/${doc.slug}`} className="text-pri-ink">מסמך: <IsoNode>{doc.he}</IsoNode></AppLink>}
                        </p>
                      )}
                      {s.stuck && <Callout kind="trap" title="איפה נתקעים"><IsoNode>{s.stuck}</IsoNode></Callout>}
                    </CardShell>
                  </li>
                );
              })}
            </ol>
          </>
        );
      }}
    </OrgPage>
  );
}
