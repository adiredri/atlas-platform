import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Toast as T } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from './cn';
import { IsoNode } from './bidi';

export interface ToastOptions {
  title: string;
  /** a second line */
  description?: string;
  /** milliseconds; the default of 4000 follows the spec */
  duration?: number;
}
interface Item extends ToastOptions {
  id: number;
}

const Ctx = createContext<{ show: (t: ToastOptions) => void } | null>(null);

/** The visual of a toast: dark chip, white text, level-2 depth. Used by the provider and by the #ui gallery. */
export function ToastView({ title, description, onClose, className }: ToastOptions & { onClose?: () => void; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5 rounded-lg bg-t1 px-3.5 py-2.5 text-sm font-semibold text-bg shadow-2', className)}>
      <div className="min-w-0">
        <div><IsoNode>{title}</IsoNode></div>
        {description && <div className="font-regular opacity-80"><IsoNode>{description}</IsoNode></div>}
      </div>
      {onClose && (
        <button type="button" aria-label="סגור הודעה" onClick={onClose} className="grid size-8 place-items-center rounded-sm border-0 bg-transparent text-bg">
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * Toasts appear at the bottom centre, disappear after 4 seconds, can be dismissed, and are read aloud.
 * Not for errors that need action: those use a box inside the page.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const show = useCallback((t: ToastOptions) => setItems((cur) => [...cur.slice(-2), { ...t, id: Date.now() + Math.random() }]), []);
  const api = useMemo(() => ({ show }), [show]);
  return (
    <Ctx.Provider value={api}>
      <T.Provider duration={4000} swipeDirection="down" label="הודעות">
        {children}
        {items.map((it) => (
          <T.Root
            key={it.id}
            duration={it.duration ?? 4000}
            onOpenChange={(open) => {
              if (!open) setItems((cur) => cur.filter((x) => x.id !== it.id));
            }}
            className="animate-toast data-[state=closed]:animate-toast-out"
          >
            <T.Title asChild>
              <div>
                <ToastView title={it.title} description={it.description} onClose={() => setItems((cur) => cur.filter((x) => x.id !== it.id))} />
              </div>
            </T.Title>
          </T.Root>
        ))}
        <T.Viewport className="fixed inset-x-0 bottom-0 z-60 mx-auto flex w-full max-w-toast flex-col items-center gap-2 p-4 pb-[calc(var(--safe-bottom)+var(--spacing-tabbar)+var(--spacing)*3)] outline-none lg:pb-6" />
      </T.Provider>
    </Ctx.Provider>
  );
}

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToast must be used inside <ToastProvider>');
  return c;
}
