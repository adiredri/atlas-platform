import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { AppLink, Button, Callout, IsoNode, Ltr } from '@/ui';
import { Dag, type DagNode } from './Dag';
import { HubPage, LayerBadge, Section, TableChipLink } from './HubFrame';
import { LAYERS, closure, depths, tableHref, tableIndex } from './lib';
import type { HubData } from './types';

const DEFAULT = 'gold.agent_commission_summary';

function Graph({ d, sel, onPick }: { d: HubData; sel: string; onPick: (k: string) => void }) {
  const { byKey } = tableIndex(d);
  const { nodes, edges, up, down } = useMemo(() => {
    const up = closure(byKey, sel, 'upstream');
    const down = closure(byKey, sel, 'downstream');
    const keep = new Set([sel, ...up, ...down]);
    const edges = [...keep].flatMap((k) => (byKey.get(k)?.lineage.upstream ?? []).filter((u) => keep.has(u)).map((u) => ({ from: u, to: k })));
    const dep = depths([...keep], edges);
    const nodes: DagNode[] = [...keep].map((k) => {
      const t = byKey.get(k);
      return {
        id: k,
        col: dep.get(k) ?? 0,
        label: `${k}${k === sel ? ' (נבחרת)' : ''}`,
        selected: k === sel,
        tone: k === sel ? 'pri' : t?.layer === 'gold' ? 'warn' : 'plain',
        render: (
          <>
            <Ltr mono className="truncate text-xs font-semibold">{k}</Ltr>
            <span className="text-xs text-t2">{t?.layer ? LAYERS.find((l) => l.id === t.layer)?.label : ''}</span>
          </>
        ),
      };
    });
    return { nodes, edges, up, down };
  }, [byKey, sel]);
  return (
    <>
      <Dag nodes={nodes} edges={edges} nodeW={272} nodeH={50} gapX={48} gapY={10} label={`גרף שושלת של ${sel}`} onSelect={onPick} />
      <p className="text-sm text-t2">הגרף זז הצידה כשהוא רחב. לחיצה על טבלה בגרף בוחרת אותה במקום הטבלה הנוכחית. {up.length} טבלאות במעלה הזרם, {down.length} במורד.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section id="upstream" title="במעלה הזרם: ממה היא נבנית">
          <div className="flex flex-wrap gap-1.5">{up.length ? up.map((k) => <TableChipLink key={k} k={k} byKey={byKey} />) : <span className="text-sm text-t2">אין. זה מקור.</span>}</div>
        </Section>
        <Section id="downstream" title="במורד הזרם: מי תלוי בה">
          <div className="flex flex-wrap gap-1.5">{down.length ? down.map((k) => <TableChipLink key={k} k={k} byKey={byKey} />) : <span className="text-sm text-t2">אף אחד. זה קצה השרשרת.</span>}</div>
        </Section>
      </div>
    </>
  );
}

export default function LineagePage() {
  const [params, setParams] = useSearchParams();
  return (
    <HubPage title="שושלת הנתונים" lead="בחר טבלה וראה את כל הדרך שלה: מאיזה מקורות היא נבנית, ומי נשען עליה. שינוי בטבלה כאן משפיע על כל מה שבמורד הזרם.">
      {(d) => {
        const keys = d.tables.filter((t) => t.layer !== 'serving');
        const asked = params.get('t') ?? DEFAULT;
        const sel = keys.some((t) => t.key === asked) ? asked : DEFAULT;
        const t = keys.find((x) => x.key === sel);
        const pick = (k: string) => setParams({ t: k }, { replace: true });
        return (
          <>
            <div className="flex min-w-0 flex-wrap items-end gap-3">
              <label className="grid min-w-0 max-w-full gap-1 text-sm font-semibold">
                טבלה
                <select value={sel} onChange={(e) => pick(e.target.value)} className="min-h-touch w-full max-w-full rounded-md border border-bd bg-s1 px-3 font-mono text-sm text-t1 lg:min-h-ctl" dir="ltr">
                  {LAYERS.filter((l) => l.id !== 'serving').map((l) => (
                    <optgroup key={l.id} label={l.label}>
                      {keys.filter((x) => x.layer === l.id).map((x) => <option key={x.key} value={x.key}>{x.key}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              {t && (
                <AppLink to={tableHref(t.id)} className="no-underline">
                  <Button variant="secondary" size="sm" tabIndex={-1}>לדף הטבלה</Button>
                </AppLink>
              )}
            </div>
            {t && (
              <div className="flex flex-wrap items-center gap-2">
                <LayerBadge layer={t.layer} />
                <p className="text-sm"><IsoNode>{t.summary}</IsoNode></p>
              </div>
            )}
            <Graph d={d} sel={sel} onPick={pick} />
            <Callout kind="tip" title="איך זה נבנה">
              החיצים נובעים מניתוח הקוד (איזה קובץ קורא איזו טבלה ואיזה קובץ כותב אותה), ולא נכתבו ביד, ולכן הם לא יכולים להתיישן.
            </Callout>
          </>
        );
      }}
    </HubPage>
  );
}
