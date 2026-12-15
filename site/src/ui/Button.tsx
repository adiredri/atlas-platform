import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';
import { useDevice } from './device';
import { Spinner } from './Spinner';
import { IsoNode } from './bidi';

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'brand';
export type ButtonSize = 'md' | 'sm';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-pri text-on-pri hover:bg-pri-ink',
  secondary: 'border-bd bg-s2 text-t1 hover:bg-bd',
  quiet: 'bg-transparent text-pri-ink hover:bg-pri-s',
  danger: 'bg-bad-s text-bad-ink hover:brightness-95',
  brand: 'bg-grad text-on-brand shadow-brand hover:brightness-110',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** md is 36px on desktop and 44px on phone; sm is 32px, for dense desktop lists only (44px on phone) */
  size?: ButtonSize;
  /** shows a spinner and keeps the button's width, so layout never jumps */
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, disabled, icon, className, children, type = 'button', ...rest },
  ref,
) {
  const device = useDevice();
  // md is 36px on desktop and 44px on phone. sm (32px) is for dense desktop lists only, so on phone it is 44px too.
  const height =
    size === 'sm'
      ? device === 'phone'
        ? 'h-touch text-sm px-3 rounded-md'
        : 'h-ctl-sm text-sm px-3 rounded-sm'
      : device === 'phone'
        ? 'h-touch text-base px-4 rounded-md'
        : 'h-ctl text-base px-4 rounded-md';
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'relative inline-flex select-none items-center justify-center gap-2 border border-transparent font-semibold whitespace-nowrap',
        'motion-press transition-[transform,background-color,box-shadow,filter] active:scale-(--press-scale)',
        'disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100',
        height,
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      <span className={cn('inline-flex items-center justify-center gap-2', loading && 'invisible')}>
        {icon}
        <IsoNode>{children}</IsoNode>
      </span>
      {loading && (
        <span className="absolute inset-0 inline-flex items-center justify-center">
          <Spinner />
          <span className="sr-only">טוען</span>
        </span>
      )}
    </button>
  );
});

/** A square icon-only button. `label` is required: it is the accessible name. */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonProps, 'children' | 'icon'> & { label: string; children: ReactNode }>(
  function IconButton({ label, children, className, variant = 'quiet', size = 'md', ...rest }, ref) {
    const device = useDevice();
    const box = device === 'phone' ? 'size-touch' : size === 'sm' ? 'size-ctl-sm' : 'size-ctl';
    return (
      <Button ref={ref} variant={variant} size={size} aria-label={label} title={label} className={cn(box, '!px-0 [&_svg]:size-5', className)} {...rest}>
        {children}
      </Button>
    );
  },
);
