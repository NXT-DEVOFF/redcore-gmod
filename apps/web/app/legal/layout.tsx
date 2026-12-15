import type * as React from 'react';
import { PublicFooter, PublicHeader } from '@/components/public-chrome';

export default function LegalLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <div className="min-h-screen bg-void">
      <PublicHeader />
      <main className="mx-auto max-w-3xl px-4 pb-4 pt-10 sm:px-6 sm:pt-14">{children}</main>
      <PublicFooter />
    </div>
  );
}
