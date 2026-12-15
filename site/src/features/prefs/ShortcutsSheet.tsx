import { Dialog } from './Dialog';
import { useShortcutGroups } from './shortcuts';
import { Ltr } from '@/ui';

export function ShortcutsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const groups = useShortcutGroups();
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="קיצורי מקלדת" description="הכול בלי עכבר">
      <div className="grid gap-5">
        {groups.map((g) => (
          <section key={g.id} className="grid gap-1.5">
            <h3 className="m-0 text-sm font-semibold text-t2">{g.title}</h3>
            <dl className="m-0 grid divide-y divide-bd">
              {g.items.map((s) => (
                <div key={s.keys + s.label} className="flex min-h-touch items-center justify-between gap-3 py-1.5">
                  <dt className="text-base text-t1">{s.label}</dt>
                  <dd className="m-0 shrink-0">
                    <Ltr mono>
                      <kbd className="rounded-sm border border-bd bg-s2 px-2 py-1 text-xs">{s.keys}</kbd>
                    </Ltr>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
