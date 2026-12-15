'use client';

import { useBranding } from '@/lib/branding';
import { cn } from './ui';
import { RedcoreMark } from './redcore-mark';

export function BrandLogo({
  className,
}: {
  className?: string;
}): React.ReactElement {
  const { branding } = useBranding();
  const classes = cn('flex shrink-0 items-center justify-center overflow-hidden rounded-lg', className);

  if (branding.logoDataUrl) {
    return (
      <span className={cn(classes, 'border border-accent/40 bg-accent-soft text-accent-bright')}>
        <img src={branding.logoDataUrl} alt="" className="h-full w-full object-contain" />
      </span>
    );
  }

  if (branding.shortName === 'RC' || branding.name === 'REDCORE') {
    return (
      <span className={cn(classes, 'border border-accent/40 bg-void')}>
        <RedcoreMark className="h-full w-full" />
      </span>
    );
  }

  return (
    <span className={cn(classes, 'border border-accent/40 bg-accent-soft text-accent-bright')}>
      {branding.shortName}
    </span>
  );
}
