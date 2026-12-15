import { useId, type ReactNode } from 'react';
import { Switch } from 'radix-ui';
import { cn } from '@/ui';

/**
 * A labelled on/off switch in a row that is at least 44px tall and fully clickable.
 * The state is never shown by colour alone: the thumb moves, and a screen reader hears "on / off".
 */
export function Toggle({
  label,
  hint,
  checked,
  onCheckedChange,
  icon,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  icon?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-h-touch items-center gap-3 rounded-md py-1.5">
      {icon && <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center text-t2 [&_svg]:size-5">{icon}</span>}
      <label htmlFor={id} className="grid min-w-0 flex-1 cursor-pointer gap-0.5">
        <span className="text-base font-semibold text-t1">{label}</span>
        {hint && <span className="text-sm text-t2">{hint}</span>}
      </label>
      <Switch.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        className={cn(
          'motion-state relative h-7 w-12 shrink-0 cursor-pointer rounded-full border border-bd p-0 transition-colors',
          'bg-s2 data-[state=checked]:border-transparent data-[state=checked]:bg-pri',
        )}
      >
        <Switch.Thumb
          className={cn(
            'motion-state block size-5.5 rounded-full bg-t2 shadow-1 transition-[margin,background-color]',
            // the thumb sits at the start edge when off and the end edge when on (logical, so it flips in RTL)
            'ms-0.5 data-[state=checked]:ms-6 data-[state=checked]:bg-on-pri',
          )}
        />
      </Switch.Root>
    </div>
  );
}
