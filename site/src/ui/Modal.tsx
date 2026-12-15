import { useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Dialog as D, VisuallyHidden } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from './cn';
import { IsoNode } from './bidi';
import { useDevice, usePortalContainer } from './device';

export type Detent = 'half' | 'full';

interface BaseProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** required: it names the dialog for screen readers, and is shown as the heading unless hideTitle */
  title: string;
  description?: string;
  hideTitle?: boolean;
  children: ReactNode;
}

/**
 * These dialogs are controlled from outside (there is no Radix Trigger), so we remember what had focus when
 * the dialog opened and give it back on close.
 */
export function useRestoreFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    onCloseAutoFocus: (e: Event) => {
      if (opener.current?.isConnected) {
        e.preventDefault();
        opener.current.focus();
      }
    },
  };
}

function Close({ className }: { className?: string }) {
  return (
    <D.Close
      aria-label="סגור"
      className={cn(
        'grid size-touch place-items-center rounded-md border-0 bg-transparent text-t2 hover:bg-s2 hover:text-t1 lg:size-ctl',
        className,
      )}
    >
      <X className="size-5" aria-hidden="true" />
    </D.Close>
  );
}

function Heading({ title, description, hide }: { title: string; description?: string; hide?: boolean }) {
  const t = <D.Title className="text-lg font-semibold"><IsoNode>{title}</IsoNode></D.Title>;
  const d = description ? <D.Description className="text-sm text-t2"><IsoNode>{description}</IsoNode></D.Description> : null;
  if (hide)
    return (
      <VisuallyHidden.Root>
        {t}
        {d}
      </VisuallyHidden.Root>
    );
  return (
    <div className="grid gap-0.5">
      {t}
      {d}
    </div>
  );
}

/**
 * A modal dialog in the centre of the screen (up to 640px wide, radius 16, dimmed backdrop).
 * Focus is trapped inside, Esc closes, and focus returns to what opened it.
 * On phone it automatically becomes a bottom Sheet.
 */
export function Modal(props: BaseProps & { className?: string }) {
  const device = useDevice();
  const container = usePortalContainer();
  const focus = useRestoreFocus();
  if (device === 'phone') return <Sheet {...props} />;
  const { open, onOpenChange, title, description, hideTitle, children, className } = props;
  const abs = container ? 'absolute' : 'fixed';
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal container={container}>
        <D.Overlay className={cn(abs, 'inset-0 z-40 animate-fade-in bg-scrim data-[state=closed]:animate-fade-out')} />
        <div className={cn(abs, 'inset-0 z-50 grid place-items-center overflow-y-auto p-4')} style={{ pointerEvents: 'none' }}>
          <D.Content
            dir="rtl"
            aria-describedby={description ? undefined : undefined}
            {...focus}
            className={cn(
              'pointer-events-auto relative w-full max-w-dialog rounded-xl border border-bd bg-s1 p-5 shadow-2',
              'animate-dialog-in data-[state=closed]:animate-dialog-out',
              className,
            )}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <Heading title={title} description={description} hide={hideTitle} />
              <Close className="-mt-2 -me-2" />
            </div>
            {children}
          </D.Content>
        </div>
      </D.Portal>
    </D.Root>
  );
}

/**
 * A bottom sheet with two detents (half and full screen). Drag the handle up or down, or tap it.
 * Dragging down from the half detent closes the sheet.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  hideTitle,
  children,
  detents = ['half', 'full'],
  className,
}: BaseProps & { detents?: Detent[]; className?: string }) {
  const container = usePortalContainer();
  const focus = useRestoreFocus();
  const [detent, setDetent] = useState<Detent>(detents[0] ?? 'half');
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const canToggle = detents.length > 1;
  const abs = container ? 'absolute' : 'fixed';

  const onDown = (e: RPointerEvent<HTMLElement>) => {
    start.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent<HTMLElement>) => {
    if (start.current == null) return;
    setDrag(e.clientY - start.current);
  };
  const onUp = (e: RPointerEvent<HTMLElement>) => {
    if (start.current == null) return;
    const dy = e.clientY - start.current;
    start.current = null;
    setDrag(0);
    const threshold = 64;
    if (dy > threshold) {
      if (detent === 'full' && canToggle) setDetent('half');
      else onOpenChange(false);
    } else if (dy < -threshold && canToggle) setDetent('full');
    else if (Math.abs(dy) < 6 && canToggle) setDetent((d) => (d === 'half' ? 'full' : 'half'));
  };

  return (
    <D.Root
      open={open}
      onOpenChange={(o) => {
        if (o) setDetent(detents[0] ?? 'half');
        onOpenChange(o);
      }}
    >
      <D.Portal container={container}>
        <D.Overlay className={cn(abs, 'inset-0 z-40 animate-fade-in bg-scrim data-[state=closed]:animate-fade-out')} />
        <D.Content
          dir="rtl"
          aria-describedby={description ? undefined : undefined}
          {...focus}
          style={drag > 0 ? { transform: `translateY(${drag}px)` } : undefined}
          className={cn(
            abs,
            'inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl border border-b-0 border-bd bg-s1 shadow-2',
            'motion-layer transition-[height]',
            'animate-sheet-in data-[state=closed]:animate-sheet-out',
            detent === 'full' ? 'h-sheet-full' : 'h-sheet-half',
            className,
          )}
        >
          <div
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => {
              start.current = null;
              setDrag(0);
            }}
            className="touch-none px-4 pt-2 pb-1"
          >
            <button
              type="button"
              aria-label={detent === 'half' ? 'הרחב את החלון' : 'הקטן את החלון'}
              className="mx-auto block h-6 w-full cursor-grab border-0 bg-transparent p-0"
              tabIndex={canToggle ? 0 : -1}
              onKeyDown={(e) => {
                if (canToggle && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setDetent((d) => (d === 'half' ? 'full' : 'half'));
                }
              }}
            >
              <span aria-hidden="true" className="mx-auto block h-1.25 w-10 rounded-full bg-bd" />
            </button>
          </div>
          <div className="flex items-start justify-between gap-3 px-4">
            <Heading title={title} description={description} hide={hideTitle} />
            <Close className="-mt-1 -me-2" />
          </div>
          <div className="flex-1 overflow-y-auto px-4 pt-3 pb-4 safe-pb">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
