'use client';

import type { ReactNode } from 'react';
import { BrandingProvider } from '@/lib/branding';
import { SessionProvider } from '@/lib/session';
import { ToastProvider } from './toast';

export function Providers({ children }: { children: ReactNode }): React.ReactElement {
  return (
    <BrandingProvider>
      <SessionProvider>
        <ToastProvider>{children}</ToastProvider>
      </SessionProvider>
    </BrandingProvider>
  );
}
