import { useMemo, useState } from 'react';
import { SearchX } from 'lucide-react';
import { AppLink, Callout, Chip, EmptyState, IsoNode, Ltr } from '@/ui';
import { Dag, type DagNode } from './Dag';
import { CodeLink, HubPage, Section, TableChipLink } from './HubFrame';
import { KIND_LABEL, RUN_IF_LABEL, depths, formatDuration, retryText, tableIndex } from './lib';
import type { HubData, Job, Task } from './types';

function TaskPanel({ t, d }: { t: Task; d: HubData }) {
  const { byKey } = tableIndex(d);
  return (
    <section aria-label={`משימה ${t.key}`} className="grid gap-2.5 rounded-lg border border-pri bg-s1 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-md font-semibold"><Ltr mono>{t.key}</Ltr></h3>
        <Chip>{KIND_LABEL[t.kind]}</Chip>
      </div>
      {t.summary && <p className="max-w-prose text-sm"><IsoNode>{t.summary}</IsoNode></p>}
      <dl className="m-0 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
        <dt className="text-t2">תלויה ב</dt>
        <dd className="m-0">
          {t.depends_on.length ? t.depends_on.map((x, i) => (
            <span key={x.task}>{i > 0 && ', '}<Ltr mono>{x.task}</Ltr>{x.outcome ? ` (כשהתנאי יצא ${x.outcome})` : ''}</span>
          )) : 'כלום: רצה ראשונה'}
        </dd>
        <dt className="text-t2">מתי רצה</dt>
        <dd className="m-0"><IsoNode>{RUN_IF_LABEL[t.run_if] ?? t.run_if}</IsoNode></dd>
        <dt className="text-t2">כשל</dt>
        <dd className="m-0">{retryText(t)}</dd>
        <dt className="text-t2">גבול זמן</dt>
        <dd className="m-0">{formatDuration(t.timeout_s)}</dd>
        {t.entry_point && (
          <>
            <dt className="text-t2">נקודת כניסה</dt>
            <dd className="m-0"><Ltr mono>{t.entry_point}</Ltr></dd>
          </>
        )}
        {t.condition && (
          <>
            <dt className="text-t2">התנאי</dt>
            <dd className="m-0"><Ltr mono>{t.condition}</Ltr></dd>
          </>
        )}
        {t.job && (
          <>
            <dt className="text-t2">מפעילה את</dt>
            <dd className="m-0"><AppLink to={`/hub/job/${t.job}`} className="text-pri-ink"><Ltr mono>{t.job}</Ltr></AppLink></dd>
          </>
        )}
        {t.code && (
          <>
            <dt className="text-t2">הקוד</dt>
            <dd className="m-0"><CodeLink to={t.code} /></dd>
          </>
        )}
      </dl>
      {!!t.builds?.length && (
        <div className="grid gap-1.5">
          <b className="text-sm">טבלאות שהיא כותבת</b>
          <div className="flex flex-wrap gap-1.5">{t.builds.map((k) => <TableChipLink key={k} k={k} byKey={byKey} />)}</div>
        </div>
      )}
    </section>
  );
}

function Body({ job, d }: { job: Job; d: HubData }) {
  const [pick, setPick] = useState('');
  const sel = job.tasks.find((t) => t.key === pick) ?? job.tasks[0];
  const { nodes, edges } = useMemo(() => {
    const edges = job.tasks.flatMap((t) => t.depends_on.map((x) => ({ from: x.task, to: t.key, label: x.outcome })));
    const dep = depths(job.tasks.map((t) => t.key), edges);
    const nodes: DagNode[] = job.tasks.map((t) => ({
      id: t.key,
      col: dep.get(t.key) ?? 0,
      label: `משימה ${t.key}`,
      selected: t.key === sel?.key,
      tone: t.kind === 'condition' ? 'warn' : t.kind === 'for_each' || t.kind === 'run_job' ? 'pri' : 'plain',
      render: (
        <>
          <Ltr mono className="truncate text-xs font-semibold">{t.key}</Ltr>
          <span className="truncate text-xs text-t2">{KIND_LABEL[t.kind]}</span>
        </>
      ),
    }));
    return { nodes, edges };
  }, [job, sel?.key]);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={job.kind === 'pipeline' ? 'level' : 'neutral'}>{job.kind === 'pipeline' ? 'pipeline' : 'job'}</Chip>
        {job.schedule?.time ? <Chip tone="ok" dot>כל יום ב־<Ltr>{job.schedule.time}</Ltr> · <Ltr>{job.schedule.timezone}</Ltr></Chip> : <Chip>מופעל ידנית</Chip>}
        {job.max_concurrent_runs ? <Chip>עד {job.max_concurrent_runs} הרצות במקביל</Chip> : null}
      </div>
      <p className="max-w-prose text-md"><IsoNode>{job.summary ?? job.description}</IsoNode></p>
      {job.why && <Callout kind="tip" title="למה זה בנוי כך">{job.why}</Callout>}
      <p className="text-sm text-t2">הגדרה: <CodeLink to={job.code} label={job.code.path} /></p>

      {job.tasks.length > 0 ? (
        <Section id="graph" title="גרף המשימות" hint="כל חץ אומר: המשימה בקצהו מחכה לזו שבתחילתו. לחץ על משימה כדי לראות את הפרטים. בטלפון הגרף נגלל הצידה.">
          <Dag nodes={nodes} edges={edges} nodeW={188} nodeH={48} gapX={44} gapY={10} label={`גרף המשימות של ${job.name}`} onSelect={setPick} />
          {sel && <TaskPanel t={sel} d={d} />}
        </Section>
      ) : (
        <Callout kind="trap" title="pipeline דקלרטיבי">
          ב־Lakeflow Declarative Pipelines לא כותבים משימות ותלויות. מצהירים על הטבלאות, והמערכת מסיקה בעצמה את סדר ההרצה.
        </Callout>
      )}
      {job.parameters && job.parameters.length > 0 && (
        <Section id="params" title="פרמטרים">
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {job.parameters.map((p) => <li key={p.name}><Chip><Ltr mono>{p.name}</Ltr></Chip></li>)}
          </ul>
        </Section>
      )}
    </>
  );
}

export default function JobPage({ params }: { params: { id?: string } }) {
  return (
    <HubPage title={<Ltr mono className="text-xl [overflow-wrap:anywhere] lg:text-3xl">{params.id ?? ''}</Ltr>}>
      {(d) => {
        const job = d.jobs.find((j) => j.id === params.id);
        if (!job) return <EmptyState icon={<SearchX />} title="אין job כזה" hint="ברשימת ה־jobs כל מה שקיים." />;
        return <Body job={job} d={d} />;
      }}
    </HubPage>
  );
}
