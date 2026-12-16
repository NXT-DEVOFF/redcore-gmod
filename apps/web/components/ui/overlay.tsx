'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Loader2, X } from 'lucide-react';
import { Button, cn } from './core';

/* ------------------------------------------------------------------- Modal */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  wide,
  closeDisabled = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
  closeDisabled?: boolean;
}): React.ReactElement | null {
  const [mounted, setMounted] = React.useState(false);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);
  const onCloseRef = React.useRef(onClose);
  const closeDisabledRef = React.useRef(closeDisabled);
  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;
  const titleId = React.useId();
  const descriptionId = React.useId();

  React.useEffect(() => setMounted(true), []);

  React.useEffect(() => {
    if (!open || !mounted) return undefined;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const selector =
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      const first = dialog?.querySelector<HTMLElement>(selector);
      (first ?? dialog)?.focus();
    });

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!closeDisabledRef.current) onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(selector)).filter(
        (element) => element.offsetParent !== null,
      );
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (active === dialog || !dialog.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
    };
  }, [open, mounted]);

  if (!mounted || !open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:p-8">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px] rc-animate-fade"
        onClick={() => {
          if (!closeDisabledRef.current) onClose();
        }}
        aria-hidden
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          'relative my-auto w-full rounded-2xl border border-line bg-surface shadow-2xl rc-animate-rise',
          wide ? 'max-w-2xl' : 'max-w-lg',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 id={titleId} className="text-[15px] font-semibold text-ink">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-xs text-faint">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Fermer"
            className="rounded-md p-1 text-faint transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4 rc-scroll-thin">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------- Empty state */

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}): React.ReactElement {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {icon ? (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-raised text-faint">
          {icon}
        </div>
      ) : null}
      <p className="text-[14px] font-medium text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-faint">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/* ---------------------------------------------------------------- Skeletons */

export function Skeleton({ className }: { className?: string }): React.ReactElement {
  return <div className={cn('rc-skeleton rounded-md', className)} />;
}

export function LoadingBlock({ label = 'Chargement…' }: { label?: string }): React.ReactElement {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-xs text-faint">
      <Loader2 className="h-4 w-4 animate-spin text-accent" />
      {label}
    </div>
  );
}

/* -------------------------------------------------------------------- Stats */

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';
  className?: string;
}): React.ReactElement {
  const tones: Record<string, string> = {
    neutral: 'text-muted bg-raised border-line',
    accent: 'text-accent-bright bg-accent-soft border-accent/30',
    success: 'text-success bg-success-soft border-success/25',
    warning: 'text-warning bg-warning-soft border-warning/25',
    danger: 'text-danger bg-danger-soft border-danger/25',
    info: 'text-info bg-info-soft border-info/25',
  };

  return (
    <div className={cn('rounded-xl border border-line bg-surface p-4 rc-hairline', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11.5px] font-medium uppercase tracking-[0.07em] text-faint">{label}</p>
        {icon ? (
          <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg border', tones[tone])}>
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-1 text-[11.5px] text-faint">{hint}</p> : null}
    </div>
  );
}

export function ProgressBar({
  value,
  tone = 'accent',
  className,
}: {
  value: number | null;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info';
  className?: string;
}): React.ReactElement {
  const tones: Record<string, string> = {
    accent: 'bg-accent',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    info: 'bg-info',
  };
  const clamped = value === null ? 0 : Math.min(100, Math.max(0, value));
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-line/80', className)}>
      <div
        className={cn('h-full rounded-full transition-[width] duration-500', tones[tone])}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

/* --------------------------------------------------------------------- Tabs */

export interface TabItem {
  key: string;
  label: string;
  count?: number;
}

export function Tabs({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: TabItem[];
  value: string;
  onChange: (key: string) => void;
  className?: string;
}): React.ReactElement {
  return (
    <div className={cn('flex items-center gap-1 overflow-x-auto border-b border-line', className)}>
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChange(tab.key)}
            className={cn(
              'relative shrink-0 px-3 py-2.5 text-[12.5px] font-medium transition-colors',
              active ? 'text-ink' : 'text-faint hover:text-muted',
            )}
          >
            <span className="flex items-center gap-1.5">
              {tab.label}
              {typeof tab.count === 'number' ? (
                <span className="rounded bg-raised px-1.5 py-0.5 text-[10px] text-muted">{tab.count}</span>
              ) : null}
            </span>
            {active ? <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" /> : null}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------- Tables */

export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto rc-scroll-thin', className)}>
      <table className="w-full border-collapse text-left text-[12.5px]">{children}</table>
    </div>
  );
}

export function Th({ children, className }: { children?: React.ReactNode; className?: string }) {
  return (
    <th
      className={cn(
        'whitespace-nowrap border-b border-line px-3 py-2.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint',
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <td className={cn('border-b border-line/60 px-3 py-2.5 text-muted', className)}>{children}</td>;
}

/* ------------------------------------------------------------------- Status */

export function StatusDot({ status }: { status: string }): React.ReactElement {
  const map: Record<string, string> = {
    ONLINE: 'bg-success',
    OFFLINE: 'bg-faint',
    STARTING: 'bg-warning animate-pulse',
    STOPPING: 'bg-warning animate-pulse',
    MAINTENANCE: 'bg-warning',
    UNKNOWN: 'bg-faint',
  };
  return <span className={cn('inline-block h-2 w-2 rounded-full', map[status] ?? 'bg-faint')} />;
}

/* ----------------------------------------------------------------- Copyable */

export function CopyButton({
  value,
  label = 'Copier',
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}): React.ReactElement {
  const [copied, setCopied] = React.useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Button type="button" size="sm" variant="ghost" onClick={copy} className={className}>
      {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? 'Copie' : label}
    </Button>
  );
}

export function CodeBlock({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <pre className="overflow-x-auto rounded-lg border border-line bg-void/80 p-3 rc-console text-[12px] text-muted rc-scroll-thin">
      {children}
    </pre>
  );
}

export function InlineNotice({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children: React.ReactNode;
}): React.ReactElement {
  const tones = {
    info: 'border-info/25 bg-info-soft/60 text-info',
    warning: 'border-warning/25 bg-warning-soft/60 text-warning',
    danger: 'border-danger/25 bg-danger-soft/60 text-danger',
    success: 'border-success/25 bg-success-soft/60 text-success',
  } as const;
  return (
    <div
      role={tone === 'danger' ? 'alert' : tone === 'success' ? 'status' : undefined}
      className={cn('rounded-lg border px-3.5 py-3 text-[12px] leading-relaxed', tones[tone])}
    >
      {title ? <p className="mb-1 font-semibold">{title}</p> : null}
      <div className="text-muted/90">{children}</div>
    </div>
  );
}

