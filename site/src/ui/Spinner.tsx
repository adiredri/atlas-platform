import { cn } from './cn';

/** A small rotating ring. The ring uses currentColor, so it matches the surrounding text. */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-3.5 animate-spin-calm rounded-full border-2 border-current border-e-transparent',
        className,
      )}
    />
  );
}
