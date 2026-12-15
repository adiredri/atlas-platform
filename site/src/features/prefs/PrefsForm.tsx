import { BookOpenText, Contrast, Eye, Link2, Move, RotateCcw, Rows3, Type } from 'lucide-react';
import { AppLink, Button } from '@/ui';
import { Choice } from './Choice';
import { TEXT_SCALES, isDefaultPrefs, type TextScale, type ThemeChoice } from './prefs';
import { resetPrefs, setPref, usePrefs } from './store';
import { Toggle } from './Toggle';

const THEMES: Array<{ value: ThemeChoice; label: string }> = [
  { value: 'system', label: 'לפי המכשיר' },
  { value: 'light', label: 'יום' },
  { value: 'dark', label: 'לילה' },
];

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-1.5">
      <h3 className="m-0 text-sm font-semibold text-t2">{title}</h3>
      {children}
    </section>
  );
}

/** All appearance and accessibility choices. Every change applies immediately and is saved on the device and the account. */
export function PrefsForm({ onNavigate }: { onNavigate?: () => void }) {
  const p = usePrefs();
  return (
    <div className="grid gap-5">
      <Group title="ערכת נושא">
        <Choice label="ערכת נושא" items={THEMES} value={p.theme} onValueChange={(v) => setPref('theme', v)} />
      </Group>

      <Group title="גודל טקסט">
        <Choice
          label="גודל טקסט"
          items={TEXT_SCALES.map((s) => ({ value: String(s), label: `${s}%` }))}
          value={String(p.textScale)}
          onValueChange={(v) => setPref('textScale', Number(v) as TextScale)}
        />
      </Group>

      <Group title="קריאות">
        <div className="grid divide-y divide-bd">
          <Toggle icon={<Rows3 />} label="ריווח שורות ואותיות" hint="רווחים גדולים יותר בין שורות, מילים ואותיות" checked={p.spacing === 'wide'} onCheckedChange={(v) => setPref('spacing', v ? 'wide' : 'normal')} />
          <Toggle icon={<Type />} label="גופן קריא" hint="גופן המערכת של המכשיר במקום הגופן של האתר" checked={p.font === 'system'} onCheckedChange={(v) => setPref('font', v ? 'system' : 'site')} />
          <Toggle icon={<BookOpenText />} label="מצב קריאה לשיעור" hint="עמודה צרה, בלי סרגלי ניווט, בעמודי שיעור" checked={p.reading} onCheckedChange={(v) => setPref('reading', v)} />
        </div>
      </Group>

      <Group title="ראייה ותנועה">
        <div className="grid divide-y divide-bd">
          <Toggle icon={<Contrast />} label="ניגודיות גבוהה" hint="צבעים חדים וקווי מסגרת ברורים" checked={p.contrast === 'high'} onCheckedChange={(v) => setPref('contrast', v ? 'high' : 'normal')} />
          <Toggle icon={<Eye />} label="מצב לעיוורי צבעים" hint="סטטוסים גם עם סמל וצורה, ולא רק בצבע" checked={p.colorblind} onCheckedChange={(v) => setPref('colorblind', v)} />
          <Toggle icon={<Move />} label="הפחתת תנועה" hint="בלי אנימציות, גם אם המכשיר לא מבקש זאת" checked={p.motion === 'reduce'} onCheckedChange={(v) => setPref('motion', v ? 'reduce' : 'system')} />
          <Toggle icon={<Link2 />} label="הדגשת קישורים וטבעת פוקוס עבה" hint="קישורים עם קו תחתון, והמקום בו אתה נמצא במקלדת בולט" checked={p.links === 'strong'} onCheckedChange={(v) => setPref('links', v ? 'strong' : 'normal')} />
        </div>
      </Group>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={resetPrefs} disabled={isDefaultPrefs(p)}>
          איפוס הגדרות
        </Button>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <AppLink to="/accessibility" className="underline" onClick={onNavigate}>הצהרת נגישות</AppLink>
          <AppLink to="/me/appearance" className="underline" onClick={onNavigate}>עמוד הגדרות</AppLink>
        </div>
      </div>
      <p className="m-0 text-xs text-t2">ההגדרות נשמרות במכשיר, ואם אתה מחובר גם בחשבון, כדי שיופיעו בכל מכשיר.</p>
    </div>
  );
}
