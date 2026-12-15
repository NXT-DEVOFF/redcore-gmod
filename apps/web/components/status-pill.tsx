'use client';

import { STATUS_LABELS } from '@/lib/format';
import { cn } from './ui';

const TONES: Record<string, string> = {
  ONLINE: 'border-success/30 bg-success-soft text-success',
  OFFLINE: 'border-line-strong/60 bg-raised text-faint',
  STARTING: 'border-warning/30 bg-warning-soft text-warning',
  STOPPING: 'border-warning/30 bg-warning-soft text-warning',
  MAINTENANCE: 'border-warning/30 bg-warning-soft text-warning',
  UNKNOWN: 'border-line bg-raised text-faint',
};

export function StatusPill({ status }: { status: string }): React.ReactElement {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
        TONES[status] ?? TONES.UNKNOWN,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}
