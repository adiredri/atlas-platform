import { CardShell, Chip, IsoNode, Ltr } from '@/ui';
import { HubPage } from './HubFrame';

export default function JobsPage() {
  return (
    <HubPage title="משימות ו־jobs" lead="מה רץ, מתי, ובאיזה סדר. כל job הוא גרף של משימות, ולכל משימה יש תלויות, ניסיונות חוזרים וגבול זמן.">
      {(d) => (
        <div className="grid gap-3 lg:grid-cols-2">
          {d.jobs.map((j) => (
            <CardShell key={j.id} to={`/hub/job/${j.id}`} className="gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={j.kind === 'pipeline' ? 'level' : 'neutral'}>{j.kind === 'pipeline' ? 'pipeline' : 'job'}</Chip>
                {j.schedule?.time ? <Chip tone="ok" dot>כל יום ב־{j.schedule.time}</Chip> : <Chip>מופעל ידנית</Chip>}
                <Chip>{j.tasks.length} משימות</Chip>
              </div>
              <h3 className="text-md font-semibold"><Ltr mono>{j.name}</Ltr></h3>
              <p className="text-sm text-t2"><IsoNode>{j.summary ?? j.description}</IsoNode></p>
            </CardShell>
          ))}
        </div>
      )}
    </HubPage>
  );
}
