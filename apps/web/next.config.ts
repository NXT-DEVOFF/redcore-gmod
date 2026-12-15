import type { NextConfig } from 'next';

/**
 * Le navigateur ne parle qu'a l'origine Next.js : toutes les requetes /api sont
 * proxifiees vers le backend NestJS. Les cookies httpOnly restent donc de
 * premiere partie et le backend n'est jamais expose directement.
 */
const apiOrigin = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000';

/**
 * Export statique (staging sur hebergeur sans Node, topologie B) : active
 * uniquement avec NEXT_STATIC_EXPORT=1. Les rewrites /api sont desactives
 * (le reverse proxy frontal prend le relais) et les routes dynamiques sont
 * figees via generateStaticParams dans leurs layouts. NEXT_BASE_PATH permet
 * de servir l export depuis un sous-dossier sans toucher au dev local.
 */
const isStaticExport = process.env.NEXT_STATIC_EXPORT === '1';
const isProduction = process.env.NODE_ENV === 'production';

const securityHeaders: { key: string; value: string }[] = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

if (isProduction) {
  securityHeaders.push({
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      // Next injecte des scripts inline dans le HTML statique ; aucune donnee
      // utilisateur n'est rendue comme HTML. Le reste du CSP bloque les
      // ressources et exfiltrations externes.
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self' ws: wss:",
    ].join('; '),
  });
  securityHeaders.push({
    key: 'Strict-Transport-Security',
    value: 'max-age=15552000; includeSubDomains',
  });
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@redcore/shared'],
  experimental: {
    // Evite de charger les exports inutilises de la bibliotheque d'icones.
    optimizePackageImports: ['lucide-react'],
  },
  ...(isStaticExport ? { output: 'export' as const } : {}),
  ...(process.env.NEXT_BASE_PATH ? { basePath: process.env.NEXT_BASE_PATH } : {}),
  // `headers()` n'est pas supporte par output: export. En production statique,
  // le reverse proxy doit appliquer exactement ces en-tetes (voir la doc).
  ...(isStaticExport
    ? {}
    : {
        async headers() {
          return [{ source: '/(.*)', headers: securityHeaders }];
        },
      }),
  async rewrites() {
    if (isStaticExport) return [];
    return [
      {
        source: '/api/:path*',
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
