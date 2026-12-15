import { Fragment, type ReactNode } from 'react';
import { SearchX } from 'lucide-react';
import { AppLink, Badge, Button, Callout, Chip, EmptyState, IsoNode, Ltr } from '@/ui';
import { CodeLink, HubPage, LayerBadge, Section, TableChipLink } from './HubFrame';
import { tableIndex } from './lib';
import type { Column, HubData, TableCard } from './types';

const MODE: Record<string, string> = {
  append: 'append: כל הרצה מוסיפה שורות ולא נוגעת בקיימות',
  overwrite: 'overwrite: כל הרצה בונה את הטבלה מחדש מההתחלה',
  merge: 'merge: שורות חדשות נכנסות, ושורות קיימות מתעדכנות לפי המפתח',
};

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1 rounded-lg border border-bd bg-s1 p-3">
      <dt className="text-xs font-semibold text-t2">{label}</dt>
      <dd className="m-0 min-w-0 text-sm">{children}</dd>
    </div>
  );
}

function ColumnRow({ c, t, masked }: { c: Column; t: TableCard; masked: boolean }) {
  const isKey = t.keys.primary.includes(c.name);
  return (
    <li className="grid gap-1 py-2.5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,6fr)] lg:gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <Ltr mono className="break-all text-sm font-semibold">{c.name}</Ltr>
        {isKey && <Badge tone="level">מפתח</Badge>}
        {c.pii && <Badge tone="warn">מידע אישי</Badge>}
        {masked && <Badge tone="ok">מוסתר בהגשה</Badge>}
        {c.nullable === false && <Badge>NOT NULL</Badge>}
      </div>
      <Ltr mono className="text-xs text-t2">{c.type}</Ltr>
      <p className="text-sm text-t1">{c.description ? <IsoNode>{c.description}</IsoNode> : <span className="text-t2">עמודת שושלת שהצינור מוסיף</span>}</p>
    </li>
  );
}

function Body({ t, d }: { t: TableCard; d: HubData }) {
  const { byKey, byId } = tableIndex(d);
  const jobs = new Map(d.jobs.map((j) => [j.id, j]));
  const own = t.columns.filter((c) => !c.lineage);
  const lineage = t.columns.filter((c) => c.lineage);
  const masked = new Set(t.masked_columns ?? []);
  const base = t.of ? byId.get(t.of) : undefined;
  const pk = t.keys.primary;
  const rows = t.sample.length ? Object.keys(t.sample[0] ?? {}) : [];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <LayerBadge layer={t.layer} />
        <Ltr mono className="text-md font-semibold">{t.key}</Ltr>
        <Chip>{own.length} עמודות</Chip>
      </div>
      <p className="max-w-prose text-md"><IsoNode>{t.summary}</IsoNode></p>

      <dl className="m-0 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <Fact label="גרעין (grain)"><IsoNode>{t.grain}</IsoNode></Fact>
        <Fact label="מפתח ראשי">{pk.length ? pk.map((k, i) => <Fragment key={k}>{i > 0 && ', '}<Ltr mono>{k}</Ltr></Fragment>) : '—'}</Fact>
        {t.mode && (
          <Fact label="איך נכתבת">
            <IsoNode>{MODE[t.mode] ?? t.mode}</IsoNode>
            {t.partition_by.length > 0 && <div className="mt-1 text-t2">מחולקת לפי <Ltr mono>{t.partition_by.join(', ')}</Ltr></div>}
          </Fact>
        )}
        {t.writer && <Fact label="הקוד שכותב אותה"><CodeLink to={t.writer} /></Fact>}
        {t.built_by.length > 0 && (
          <Fact label="נבנית ב־job">
            <ul className="m-0 grid list-none gap-0.5 p-0">
              {t.built_by.map((b) => (
                <li key={`${b.job}${b.task}`}>
                  <AppLink to={`/hub/job/${b.job}`} className="text-pri-ink"><Ltr mono>{b.job}</Ltr> › <Ltr mono>{b.task}</Ltr></AppLink>
                  {jobs.get(b.job)?.schedule?.time && <span className="text-t2"> · {jobs.get(b.job)?.schedule?.time}</span>}
                </li>
              ))}
            </ul>
          </Fact>
        )}
        {t.source && <Fact label="מערכת מקור"><Ltr mono>{t.source}</Ltr></Fact>}
        {base && <Fact label="חושפת את"><TableChipLink k={base.key} byKey={byKey} /></Fact>}
      </dl>

      {t.layer === 'serving' && (
        <Callout kind="repo" title="תצוגה מוגנת">
          זו view לאנליסטים ולא טבלה. {masked.size > 0 ? `${masked.size} עמודות של מידע אישי מוסתרות בה` : 'אין בה עמודות של מידע אישי'}
          {t.row_filtered ? ', והשורות מסוננות לפי ההרשאה של מי שמסתכל.' : '.'}
        </Callout>
      )}
      {t.layer === 'bronze' && pk.includes('_raw') && (
        <Callout kind="trap" title="אין כאן מפתח אמיתי">
          הטבלה שומרת את הטקסט הגולמי של כל שורה כמו שהגיע, לכן אין עמודות להסתמך עליהן. המפתח האמיתי נקבע רק ב־Silver, אחרי שהטקסט מפוענח.
        </Callout>
      )}

      <Section id="columns" title="עמודות" hint="מידע אישי מסומן, ומוסתר בתצוגת ההגשה.">
        <ul className="m-0 list-none divide-y divide-bd rounded-lg border border-bd bg-s1 px-3.5 p-0">
          {own.map((c) => <ColumnRow key={c.name} c={c} t={t} masked={masked.has(c.name)} />)}
        </ul>
        {lineage.length > 0 && (
          <details className="rounded-lg border border-bd bg-s1 px-3.5 py-2.5 text-sm">
            <summary className="cursor-pointer font-semibold">{lineage.length} עמודות שושלת שהצינור מוסיף</summary>
            <p className="mt-1 text-t2">הן אומרות מאיזה קובץ ובאיזו הרצה כל שורה הגיעה, כך שאפשר תמיד לחזור למקור.</p>
            <ul className="m-0 mt-1.5 flex list-none flex-wrap gap-1.5 p-0">
              {lineage.map((c) => <li key={c.name}><Chip><Ltr mono>{c.name}</Ltr></Chip></li>)}
            </ul>
          </details>
        )}
      </Section>

      {t.keys.foreign && t.keys.foreign.length > 0 && (
        <Section id="fk" title="קשרים לטבלאות אחרות">
          <ul className="m-0 grid list-none gap-1 p-0 text-sm">
            {t.keys.foreign.map((f) => (
              <li key={f.columns.join()}><Ltr mono>{f.columns.join(', ')}</Ltr> ← <Ltr mono>{f.references}</Ltr></li>
            ))}
          </ul>
        </Section>
      )}

      {t.dq_rules.length > 0 && (
        <Section id="dq" title="בדיקות איכות" hint="error עוצר את הריצה כשעוברים את הסף. warn רק נרשם בדוח.">
          <ul className="m-0 grid list-none gap-2 p-0">
            {t.dq_rules.map((r) => (
              <li key={r.name} className="grid gap-1 rounded-lg border border-bd bg-s1 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={r.severity === 'error' ? 'bad' : 'warn'} dot>{r.severity === 'error' ? 'שגיאה' : 'אזהרה'}</Chip>
                  <Ltr mono className="text-sm font-semibold">{r.name}</Ltr>
                </div>
                <p className="text-sm text-t2" dir="ltr">{r.description}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section id="lineage" title="מאיפה היא באה ולאן היא הולכת">
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="grid content-start gap-1.5">
            <b className="text-sm">נבנית מ</b>
            <div className="flex flex-wrap gap-1.5">
              {t.lineage.upstream.length ? t.lineage.upstream.map((k) => <TableChipLink key={k} k={k} byKey={byKey} />) : <span className="text-sm text-t2">מקור חיצוני: קבצים שמגיעים לאזור הנחיתה</span>}
            </div>
          </div>
          <div className="grid content-start gap-1.5">
            <b className="text-sm">משמשת את</b>
            <div className="flex flex-wrap gap-1.5">
              {t.lineage.downstream.length ? t.lineage.downstream.map((k) => <TableChipLink key={k} k={k} byKey={byKey} />) : <span className="text-sm text-t2">אף טבלה אחרת. זה קצה השרשרת.</span>}
            </div>
          </div>
        </div>
        <AppLink to={`/hub/lineage?t=${t.key}`} className="w-fit text-sm text-pri-ink">הצג בגרף השושלת</AppLink>
        {t.readers.length > 0 && (
          <div className="grid gap-1.5">
            <b className="text-sm">קוד שקורא אותה</b>
            <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
              {t.readers.map((r) => <li key={`${r.path}${r.symbol}`}><CodeLink to={r} /></li>)}
            </ul>
          </div>
        )}
      </Section>

      {rows.length > 0 && (
        <Section id="sample" title="שורות לדוגמה" hint="מהרצה של הצינור על נתונים סינתטיים קטנים. מידע אישי מוחלף בערך מומצא.">
          <div role="region" aria-label={`שורות לדוגמה מ־${t.key}`} tabIndex={0} dir="ltr" className="max-w-full overflow-x-auto rounded-lg border border-bd bg-s1">
            <table className="w-full border-collapse font-mono text-xs">
              <thead>
                <tr>{rows.map((c) => <th key={c} scope="col" className="whitespace-nowrap border-b border-bd px-2.5 py-1.5 text-start font-semibold text-t2">{c}</th>)}</tr>
              </thead>
              <tbody>
                {t.sample.map((r, i) => (
                  <tr key={i}>{rows.map((c) => <td key={c} className="whitespace-nowrap border-b border-bd px-2.5 py-1.5 text-start last:border-b-0">{String(r[c] ?? '∅')}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </>
  );
}

export default function TablePage({ params }: { params: { id?: string } }) {
  return (
    <HubPage title={<>טבלה <Ltr mono className="text-xl [overflow-wrap:anywhere] lg:text-3xl">{params.id ?? ''}</Ltr></>}>
      {(d) => {
        const t = d.tables.find((x) => x.id === params.id);
        if (!t) {
          return (
            <EmptyState
              icon={<SearchX />}
              title="אין טבלה כזאת"
              hint="ייתכן שהקישור ישן. בקטלוג כל הטבלאות הקיימות."
              action={<AppLink to="/hub/tables" className="no-underline"><Button variant="secondary" size="sm" tabIndex={-1}>לקטלוג הטבלאות</Button></AppLink>}
            />
          );
        }
        return <Body t={t} d={d} />;
      }}
    </HubPage>
  );
}
