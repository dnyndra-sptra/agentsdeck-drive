import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { clsx } from 'clsx';
import { Loader2 } from 'lucide-react';

export function Tip({
  label,
  children,
  side = 'bottom',
}: {
  label: ReactNode;
  children: React.ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
}) {
  if (!label) return children;
  return (
    <Tooltip.Root delayDuration={600}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={6}
          className="anim-fade z-[300] select-none rounded-[6px] bg-ink px-2 py-[3px] text-[11.5px] font-medium leading-[1.5] text-canvas shadow-[0_4px_16px_rgba(0,0,0,0.18)]"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  active?: boolean;
  tone?: 'default' | 'danger';
  touch?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, active, tone = 'default', className, children, touch, ...rest },
  ref
) {
  const btn = (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center rounded-[6px] transition-colors duration-75 disabled:pointer-events-none disabled:opacity-35',
        touch ? 'h-8 w-8' : 'h-7 w-7',
        tone === 'danger'
          ? 'text-muted hover:bg-danger-soft hover:text-danger'
          : 'text-muted hover:bg-hover hover:text-ink',
        active && 'bg-hover text-ink',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
  return rest.disabled ? btn : <Tip label={label}>{btn}</Tip>;
});

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: ReactNode;
  active?: boolean;
  tone?: 'default' | 'primary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}

export function Btn({ icon, children, active, tone = 'default', size = 'md', className, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      className={clsx(
        'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] font-medium transition-colors duration-75 disabled:pointer-events-none disabled:opacity-40',
        size === 'md' ? 'h-7 px-2.5 text-[12.5px]' : 'h-6 px-2 text-[12px]',
        tone === 'primary' && 'bg-accent text-accent-ink hover:brightness-105',
        tone === 'danger' && 'bg-danger text-white hover:brightness-105',
        tone === 'default' && 'text-ink hover:bg-hover',
        tone === 'ghost' && 'text-muted hover:bg-hover hover:text-ink',
        active && 'bg-hover text-ink',
        className
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function Spinner({ className, size = 14 }: { className?: string; size?: number }) {
  return <Loader2 size={size} className={clsx('animate-spin', className)} aria-hidden="true" />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] border border-line bg-panel px-1 font-sans text-[10.5px] font-medium text-muted">
      {children}
    </kbd>
  );
}

/* ---------------- shared menu / dialog styling ---------------- */

export const menuContentCls =
  'z-[200] min-w-[212px] origin-[var(--radix-context-menu-content-transform-origin)] rounded-[8px] border border-line bg-elevated p-1 text-[13px] text-ink shadow-[0_12px_36px_-10px_rgba(0,0,0,0.3),0_2px_6px_rgba(0,0,0,0.06)] anim-pop focus:outline-none';

export const menuItemCls =
  'relative flex h-[28px] cursor-default select-none items-center gap-2.5 rounded-[5px] px-2 text-[13px] outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-hover';

export const menuDangerCls = 'text-danger data-[highlighted]:bg-danger-soft';

export const menuSeparatorCls = 'my-1 h-px bg-line';

export const dialogOverlayCls = 'fixed inset-0 z-[100] bg-[var(--c-scrim)] anim-fade';

export const dialogContentCls =
  'fixed left-1/2 top-1/2 z-[110] max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[460px] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-[10px] border border-line bg-elevated text-ink shadow-[0_28px_70px_-16px_rgba(0,0,0,0.45)] anim-pop focus:outline-none';

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11.5px] text-faint">{hint}</span> : null}
    </label>
  );
}

export const inputCls =
  'h-8 w-full rounded-[6px] border border-line-strong bg-canvas px-2.5 text-[13px] text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--c-accent)_25%,transparent)] disabled:opacity-50';
