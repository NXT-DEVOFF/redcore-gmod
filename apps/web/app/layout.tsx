import type { Metadata, Viewport } from 'next';
import { Providers } from '@/components/providers';
import './globals.css';

const siteOrigin = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://redcore.bl-host.site';
const assetBase = process.env.NEXT_BASE_PATH ?? '';
const assetVersion = '20261113-2';
const siteUrl = `${siteOrigin}${assetBase}`;
const socialImage = `${siteUrl}/redcore-banner-1200x630.png?v=${assetVersion}`;
const favicon = `${assetBase}/favicon.ico?v=${assetVersion}`;
const description =
  "Plateforme de gestion, d'administration, de securite et de developpement d'un reseau Garry's Mod DarkRP.";

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: {
    default: 'REDCORE — Centre de commandement',
    template: '%s · REDCORE',
  },
  description,
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  applicationName: 'REDCORE',
  icons: {
    icon: [{ url: favicon, type: 'image/x-icon' }],
  },
  openGraph: {
    type: 'website',
    locale: 'fr_FR',
    url: siteUrl,
    siteName: 'REDCORE',
    title: 'REDCORE — Centre de commandement',
    description,
    images: [
      {
        url: socialImage,
        width: 1200,
        height: 630,
        alt: 'REDCORE — centre de commandement pour reseaux Garry\'s Mod / DarkRP',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'REDCORE — Centre de commandement',
    description,
    images: [socialImage],
  },
};

export const viewport: Viewport = {
  themeColor: '#06070a',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-void text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
